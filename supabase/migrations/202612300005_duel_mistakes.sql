-- Rahnama Phase 3: one-by-one duels (دوئل) and mistake notebook (دفتر اشتباه‌ها).
-- Idempotent: safe to run more than once. Existing data is preserved.
-- Duel/mistake writes happen only through security-definer RPCs below;
-- correct answers never leave the server before a question is answered.

-- ---------------------------------------------------------------------------
-- A. Mistake notebook (دفتر اشتباه‌ها)
-- ---------------------------------------------------------------------------
create table if not exists public.mistake_notebook (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  source text not null default 'question' check (source in ('question', 'duel', 'exam')),
  wrong_count int not null default 1 check (wrong_count >= 1),
  last_wrong_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '7 days'),
  resolved_at timestamptz,
  primary key (user_id, question_id)
);

create index if not exists idx_mistake_notebook_due
  on public.mistake_notebook(user_id, due_at)
  where resolved_at is null;

alter table public.mistake_notebook enable row level security;
drop policy if exists "users read own mistakes" on public.mistake_notebook;
create policy "users read own mistakes" on public.mistake_notebook
  for select to authenticated using (user_id = auth.uid());
grant select on public.mistake_notebook to authenticated;

-- Internal helper: record (or refresh) a mistake. A fresh wrong answer
-- reopens a resolved mistake and pushes the review date a week out.
create or replace function public.record_mistake(
  p_user_id uuid,
  p_question_id uuid,
  p_source text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.mistake_notebook (user_id, question_id, source)
  values (p_user_id, p_question_id, p_source)
  on conflict (user_id, question_id) do update set
    source = excluded.source,
    wrong_count = public.mistake_notebook.wrong_count + 1,
    last_wrong_at = now(),
    due_at = now() + interval '7 days',
    resolved_at = null;
end;
$$;

revoke all on function public.record_mistake(uuid, uuid, text)
  from public, anon, authenticated;

-- Due mistakes for review, without correct answers. Also reports totals so
-- the home card can show due/unresolved counts from one call.
create or replace function public.get_due_mistakes()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_questions jsonb;
  v_due_count int;
  v_total int;
  v_next_due timestamptz;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;

  select coalesce(jsonb_agg(item order by item_due), '[]'::jsonb)
  into v_questions
  from (
    select m.due_at as item_due,
           jsonb_build_object(
             'id', q.id,
             'statement', q.statement,
             'options', q.options,
             'subject_id', q.subject_id,
             'topic_id', q.topic_id,
             'topic_title', t.title,
             'subject_name', s.name,
             'wrong_count', m.wrong_count,
             'source', m.source,
             'last_wrong_at', m.last_wrong_at,
             'due_at', m.due_at
           ) as item
    from public.mistake_notebook m
    join public.questions q on q.id = m.question_id and q.is_active
    join public.topics t on t.id = q.topic_id
    join public.subjects s on s.id = q.subject_id
    where m.user_id = v_user_id
      and m.resolved_at is null
      and m.due_at <= now()
  ) due;

  select count(*)::int into v_due_count
  from public.mistake_notebook m
  join public.questions q on q.id = m.question_id and q.is_active
  where m.user_id = v_user_id and m.resolved_at is null and m.due_at <= now();

  select count(*)::int, min(due_at) into v_total, v_next_due
  from public.mistake_notebook
  where user_id = v_user_id and resolved_at is null;

  return jsonb_build_object(
    'due_count', v_due_count,
    'total_unresolved', v_total,
    'next_due_at', v_next_due,
    'questions', v_questions
  );
end;
$$;

revoke all on function public.get_due_mistakes() from public, anon;
grant execute on function public.get_due_mistakes() to authenticated;

-- submit_answer: same behaviour as Phase 2, plus the mistake notebook.
-- Wrong answers are recorded for review in a week. A correct answer to a
-- due, unresolved mistake resolves it and pays a one-off +2 «جبران» bonus;
-- answering correctly before the due date leaves the review in place.
create or replace function public.submit_answer(p_question_id uuid, p_choice int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_question public.questions%rowtype;
  v_correct boolean;
  v_inserted uuid;
  v_awarded int := 0;
  v_bonus int := 0;
  v_resolved boolean := false;
  v_mistake public.mistake_notebook%rowtype;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if p_choice is null or p_choice < 0 or p_choice > 3 then
    raise exception 'گزینهٔ انتخاب‌شده معتبر نیست.' using errcode = '22023';
  end if;
  select * into v_question from public.questions where id = p_question_id and is_active;
  if not found then
    raise exception 'این سؤال فعال نیست.' using errcode = '22023';
  end if;

  v_correct := p_choice = v_question.correct_index;
  if v_correct then
    insert into public.question_awards (user_id, question_id)
    values (v_user_id, p_question_id)
    on conflict do nothing
    returning question_id into v_inserted;
    if v_inserted is not null then
      perform public.award_points(v_user_id, 1, 'question', v_question.subject_id, v_question.topic_id, p_question_id);
      v_awarded := 1;
    end if;

    select * into v_mistake
    from public.mistake_notebook
    where user_id = v_user_id and question_id = p_question_id
    for update;
    if found and v_mistake.resolved_at is null and v_mistake.due_at <= now() then
      update public.mistake_notebook
      set resolved_at = now()
      where user_id = v_user_id and question_id = p_question_id;
      perform public.award_points(v_user_id, 2, 'mistake_fixed', v_question.subject_id, v_question.topic_id, p_question_id);
      v_bonus := 2;
      v_resolved := true;
    end if;
  else
    perform public.record_mistake(v_user_id, p_question_id, 'question');
  end if;

  return jsonb_build_object(
    'correct', v_correct,
    'correct_index', v_question.correct_index,
    'points_awarded', v_awarded + v_bonus,
    'base_points', v_awarded,
    'mistake_bonus', v_bonus,
    'mistake_resolved', v_resolved,
    'mistake_recorded', not v_correct
  );
end;
$$;

revoke all on function public.submit_answer(uuid, int) from public, anon;
grant execute on function public.submit_answer(uuid, int) to authenticated;

-- ---------------------------------------------------------------------------
-- B. Duels (دوئل یکی‌یکی)
-- ---------------------------------------------------------------------------
create table if not exists public.duels (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references auth.users(id) on delete cascade,
  opponent_id uuid references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  question_ids uuid[] not null check (cardinality(question_ids) = 10),
  status text not null default 'waiting'
    check (status in ('waiting', 'active', 'finished', 'cancelled')),
  winner_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  finished_at timestamptz,
  check (opponent_id is null or opponent_id <> challenger_id)
);

create index if not exists idx_duels_status_created
  on public.duels(status, created_at desc);
create index if not exists idx_duels_challenger on public.duels(challenger_id, created_at desc);
create index if not exists idx_duels_opponent on public.duels(opponent_id, created_at desc);

create table if not exists public.duel_answers (
  duel_id uuid not null references public.duels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  choice int not null check (choice between 0 and 3),
  is_correct boolean not null,
  answered_at timestamptz not null default now(),
  primary key (duel_id, user_id, question_id)
);

alter table public.duels enable row level security;
alter table public.duel_answers enable row level security;

-- Participants may read their own duels/answers; all writes go through RPCs.
drop policy if exists "participants read own duels" on public.duels;
create policy "participants read own duels" on public.duels
  for select to authenticated
  using (challenger_id = auth.uid() or opponent_id = auth.uid());
grant select on public.duels to authenticated;

drop policy if exists "participants read duel answers" on public.duel_answers;
create policy "participants read duel answers" on public.duel_answers
  for select to authenticated
  using (exists (
    select 1 from public.duels d
    where d.id = duel_answers.duel_id
      and (d.challenger_id = auth.uid() or d.opponent_id = auth.uid())
  ));
grant select on public.duel_answers to authenticated;

-- Internal: full duel state for one participant. Opponent choices and both
-- scores stay hidden until the duel is finished.
create or replace function public.duel_state(p_duel_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_duel public.duels%rowtype;
  v_questions jsonb;
  v_my_answers jsonb;
  v_opponent_answers jsonb;
  v_my_count int;
  v_opponent_count int;
  v_my_score int;
  v_opponent_score int;
  v_opponent_id uuid;
begin
  select * into v_duel from public.duels where id = p_duel_id;
  if not found then
    return null;
  end if;
  v_opponent_id := case when v_duel.challenger_id = p_user_id
                        then v_duel.opponent_id else v_duel.challenger_id end;

  select coalesce(jsonb_agg(item order by ord), '[]'::jsonb) into v_questions
  from (
    select u.ord,
           jsonb_build_object(
             'id', q.id, 'statement', q.statement, 'options', q.options,
             'topic_id', q.topic_id, 'topic_title', t.title
           ) as item
    from unnest(v_duel.question_ids) with ordinality as u(qid, ord)
    join public.questions q on q.id = u.qid
    join public.topics t on t.id = q.topic_id
  ) qs;

  select coalesce(jsonb_agg(jsonb_build_object(
           'question_id', a.question_id, 'choice', a.choice,
           'is_correct', a.is_correct, 'correct_index', q.correct_index,
           'answered_at', a.answered_at) order by a.answered_at), '[]'::jsonb),
         count(*)::int,
         count(*) filter (where a.is_correct)::int
  into v_my_answers, v_my_count, v_my_score
  from public.duel_answers a
  join public.questions q on q.id = a.question_id
  where a.duel_id = p_duel_id and a.user_id = p_user_id;

  if v_opponent_id is null then
    v_opponent_answers := '[]'::jsonb;
    v_opponent_count := 0;
    v_opponent_score := 0;
  else
    select count(*)::int,
           count(*) filter (where is_correct)::int
    into v_opponent_count, v_opponent_score
    from public.duel_answers
    where duel_id = p_duel_id and user_id = v_opponent_id;

    if v_duel.status = 'finished' then
      select coalesce(jsonb_agg(jsonb_build_object(
               'question_id', a.question_id, 'choice', a.choice,
               'is_correct', a.is_correct, 'correct_index', q.correct_index,
               'answered_at', a.answered_at) order by a.answered_at), '[]'::jsonb)
      into v_opponent_answers
      from public.duel_answers a
      join public.questions q on q.id = a.question_id
      where a.duel_id = p_duel_id and a.user_id = v_opponent_id;
    else
      v_opponent_answers := '[]'::jsonb;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_duel.id,
    'status', v_duel.status,
    'subject_id', v_duel.subject_id,
    'subject_name', (select name from public.subjects where id = v_duel.subject_id),
    'topic_id', v_duel.topic_id,
    'topic_title', (select title from public.topics where id = v_duel.topic_id),
    'created_at', v_duel.created_at,
    'expires_at', v_duel.expires_at,
    'finished_at', v_duel.finished_at,
    'is_challenger', v_duel.challenger_id = p_user_id,
    'challenger', (select jsonb_build_object(
                     'user_id', v_duel.challenger_id,
                     'display_name', coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما'),
                     'avatar_id', p.avatar_id)
                   from (select 1) x left join public.profiles p on p.id = v_duel.challenger_id),
    'opponent', case when v_duel.opponent_id is null then null else
                  (select jsonb_build_object(
                     'user_id', v_duel.opponent_id,
                     'display_name', coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما'),
                     'avatar_id', p.avatar_id)
                   from (select 1) x left join public.profiles p on p.id = v_duel.opponent_id)
                end,
    'questions', v_questions,
    'my_answers', v_my_answers,
    'opponent_answers', v_opponent_answers,
    'my_answered_count', v_my_count,
    'opponent_answered_count', v_opponent_count,
    'question_count', cardinality(v_duel.question_ids),
    'my_score', case when v_duel.status = 'finished' then v_my_score else null end,
    'opponent_score', case when v_duel.status = 'finished' then v_opponent_score else null end,
    'winner_id', v_duel.winner_id,
    'is_draw', v_duel.status = 'finished' and v_duel.winner_id is null,
    'my_points_awarded', case
      when v_duel.status <> 'finished' then null
      when v_duel.winner_id is null then 10
      when v_duel.winner_id = p_user_id then 20
      else 5 end
  );
end;
$$;

revoke all on function public.duel_state(uuid, uuid) from public, anon, authenticated;

-- Internal: expire a stale duel lazily (no cron needed).
create or replace function public.expire_duel(p_duel_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.duels
  set status = 'cancelled'
  where id = p_duel_id
    and status in ('waiting', 'active')
    and expires_at <= now();
end;
$$;

revoke all on function public.expire_duel(uuid) from public, anon, authenticated;

create or replace function public.create_duel(p_subject_id uuid default null, p_topic_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_question_ids uuid[];
  v_available int;
  v_duel_id uuid;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if p_topic_id is not null and not exists (select 1 from public.topics where id = p_topic_id) then
    raise exception 'مبحث انتخاب‌شده پیدا نشد.' using errcode = '23503';
  end if;
  if p_subject_id is not null and not exists (select 1 from public.subjects where id = p_subject_id) then
    raise exception 'درس انتخاب‌شده پیدا نشد.' using errcode = '23503';
  end if;

  select count(*)::int into v_available
  from public.questions q
  where q.is_active
    and (p_subject_id is null or q.subject_id = p_subject_id)
    and (p_topic_id is null or q.topic_id = p_topic_id);

  if v_available < 10 then
    return jsonb_build_object(
      'error', 'not_enough_questions',
      'available', v_available,
      'needed', 10
    );
  end if;

  select array_agg(id) into v_question_ids
  from (
    select q.id
    from public.questions q
    where q.is_active
      and (p_subject_id is null or q.subject_id = p_subject_id)
      and (p_topic_id is null or q.topic_id = p_topic_id)
    order by random()
    limit 10
  ) picked;

  insert into public.duels (challenger_id, subject_id, topic_id, question_ids)
  values (v_user_id, p_subject_id, p_topic_id, v_question_ids)
  returning id into v_duel_id;

  return public.duel_state(v_duel_id, v_user_id);
end;
$$;

revoke all on function public.create_duel(uuid, uuid) from public, anon;
grant execute on function public.create_duel(uuid, uuid) to authenticated;

create or replace function public.list_open_duels()
returns table (
  id uuid,
  challenger_id uuid,
  challenger_name text,
  challenger_avatar_id text,
  subject_id uuid,
  subject_name text,
  topic_id uuid,
  topic_title text,
  created_at timestamptz,
  expires_at timestamptz,
  challenger_answered_count int
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  update public.duels set status = 'cancelled'
  where status = 'waiting' and expires_at <= now();

  return query
  select d.id,
         d.challenger_id,
         coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما'),
         p.avatar_id,
         d.subject_id,
         s.name,
         d.topic_id,
         t.title,
         d.created_at,
         d.expires_at,
         (select count(*)::int from public.duel_answers a
          where a.duel_id = d.id and a.user_id = d.challenger_id)
  from public.duels d
  left join public.profiles p on p.id = d.challenger_id
  left join public.subjects s on s.id = d.subject_id
  left join public.topics t on t.id = d.topic_id
  where d.status = 'waiting'
    and d.opponent_id is null
    and d.challenger_id <> auth.uid()
  order by d.created_at desc
  limit 50;
end;
$$;

revoke all on function public.list_open_duels() from public, anon;
grant execute on function public.list_open_duels() to authenticated;

create or replace function public.get_my_duels()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  update public.duels set status = 'cancelled'
  where status in ('waiting', 'active') and expires_at <= now()
    and (challenger_id = v_user_id or opponent_id = v_user_id);

  select coalesce(jsonb_agg(public.duel_state(d.id, v_user_id) order by d.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select id, created_at from public.duels
    where challenger_id = v_user_id or opponent_id = v_user_id
    order by created_at desc
    limit 50
  ) d;
  return v_result;
end;
$$;

revoke all on function public.get_my_duels() from public, anon;
grant execute on function public.get_my_duels() to authenticated;

create or replace function public.join_duel(p_duel_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_duel public.duels%rowtype;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  perform public.expire_duel(p_duel_id);
  select * into v_duel from public.duels where id = p_duel_id for update;
  if not found then
    raise exception 'این دوئل پیدا نشد.' using errcode = '23503';
  end if;
  if v_duel.challenger_id = v_user_id then
    raise exception 'نمی‌توانی به دوئل خودت ملحق شوی.' using errcode = '22023';
  end if;
  if v_duel.status <> 'waiting' or v_duel.opponent_id is not null then
    raise exception 'این دوئل دیگر باز نیست.' using errcode = '22023';
  end if;

  update public.duels
  set opponent_id = v_user_id, status = 'active'
  where id = p_duel_id;

  return public.duel_state(p_duel_id, v_user_id);
end;
$$;

revoke all on function public.join_duel(uuid) from public, anon;
grant execute on function public.join_duel(uuid) to authenticated;

create or replace function public.get_duel(p_duel_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_duel public.duels%rowtype;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  perform public.expire_duel(p_duel_id);
  select * into v_duel from public.duels where id = p_duel_id;
  if not found or (v_duel.challenger_id <> v_user_id and v_duel.opponent_id is distinct from v_user_id) then
    raise exception 'این دوئل پیدا نشد.' using errcode = '23503';
  end if;
  return public.duel_state(p_duel_id, v_user_id);
end;
$$;

revoke all on function public.get_duel(uuid) from public, anon;
grant execute on function public.get_duel(uuid) to authenticated;

create or replace function public.cancel_duel(p_duel_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_duel public.duels%rowtype;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  select * into v_duel from public.duels where id = p_duel_id for update;
  if not found or v_duel.challenger_id <> v_user_id then
    raise exception 'این دوئل پیدا نشد.' using errcode = '23503';
  end if;
  if v_duel.status <> 'waiting' or v_duel.opponent_id is not null then
    raise exception 'فقط دوئلِ در انتظارِ حریف را می‌توان لغو کرد.' using errcode = '22023';
  end if;
  update public.duels set status = 'cancelled' where id = p_duel_id;
  return public.duel_state(p_duel_id, v_user_id);
end;
$$;

revoke all on function public.cancel_duel(uuid) from public, anon;
grant execute on function public.cancel_duel(uuid) to authenticated;

create or replace function public.submit_duel_answer(p_duel_id uuid, p_question_id uuid, p_choice int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_duel public.duels%rowtype;
  v_question public.questions%rowtype;
  v_correct boolean;
  v_challenger_count int;
  v_opponent_count int;
  v_challenger_score int;
  v_opponent_score int;
  v_challenger_last timestamptz;
  v_opponent_last timestamptz;
  v_winner uuid;
  v_finished boolean := false;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if p_choice is null or p_choice < 0 or p_choice > 3 then
    raise exception 'گزینهٔ انتخاب‌شده معتبر نیست.' using errcode = '22023';
  end if;

  perform public.expire_duel(p_duel_id);
  select * into v_duel from public.duels where id = p_duel_id for update;
  if not found or (v_duel.challenger_id <> v_user_id and v_duel.opponent_id is distinct from v_user_id) then
    raise exception 'این دوئل پیدا نشد.' using errcode = '23503';
  end if;
  if v_duel.status not in ('waiting', 'active') then
    raise exception 'این دوئل تمام شده است.' using errcode = '22023';
  end if;
  if not (p_question_id = any (v_duel.question_ids)) then
    raise exception 'این سؤال جزو این دوئل نیست.' using errcode = '22023';
  end if;
  if exists (select 1 from public.duel_answers
             where duel_id = p_duel_id and user_id = v_user_id and question_id = p_question_id) then
    raise exception 'به این سؤال قبلاً پاسخ داده‌ای.' using errcode = '23505';
  end if;

  select * into v_question from public.questions where id = p_question_id;
  if not found then
    raise exception 'این سؤال پیدا نشد.' using errcode = '23503';
  end if;
  v_correct := p_choice = v_question.correct_index;

  insert into public.duel_answers (duel_id, user_id, question_id, choice, is_correct)
  values (p_duel_id, v_user_id, p_question_id, p_choice, v_correct);

  if not v_correct then
    perform public.record_mistake(v_user_id, p_question_id, 'duel');
  end if;

  -- Finish once both players answered all 10. The row lock above makes the
  -- status transition (and the one-off point awards) happen exactly once.
  if v_duel.opponent_id is not null then
    select count(*)::int, count(*) filter (where is_correct)::int, max(answered_at)
    into v_challenger_count, v_challenger_score, v_challenger_last
    from public.duel_answers
    where duel_id = p_duel_id and user_id = v_duel.challenger_id;

    select count(*)::int, count(*) filter (where is_correct)::int, max(answered_at)
    into v_opponent_count, v_opponent_score, v_opponent_last
    from public.duel_answers
    where duel_id = p_duel_id and user_id = v_duel.opponent_id;

    if v_challenger_count >= cardinality(v_duel.question_ids)
       and v_opponent_count >= cardinality(v_duel.question_ids) then
      if v_challenger_score > v_opponent_score then
        v_winner := v_duel.challenger_id;
      elsif v_opponent_score > v_challenger_score then
        v_winner := v_duel.opponent_id;
      elsif v_challenger_last < v_opponent_last then
        v_winner := v_duel.challenger_id;
      elsif v_opponent_last < v_challenger_last then
        v_winner := v_duel.opponent_id;
      else
        v_winner := null;
      end if;

      update public.duels
      set status = 'finished', winner_id = v_winner, finished_at = now()
      where id = p_duel_id and status in ('waiting', 'active');
      if found then
        v_finished := true;
        if v_winner is null then
          perform public.award_points(v_duel.challenger_id, 10, 'duel', v_duel.subject_id, v_duel.topic_id, p_duel_id);
          perform public.award_points(v_duel.opponent_id, 10, 'duel', v_duel.subject_id, v_duel.topic_id, p_duel_id);
        else
          perform public.award_points(v_winner, 20, 'duel', v_duel.subject_id, v_duel.topic_id, p_duel_id);
          perform public.award_points(
            case when v_winner = v_duel.challenger_id then v_duel.opponent_id else v_duel.challenger_id end,
            5, 'duel', v_duel.subject_id, v_duel.topic_id, p_duel_id);
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'correct', v_correct,
    'correct_index', v_question.correct_index,
    'finished', v_finished,
    'duel', public.duel_state(p_duel_id, v_user_id)
  );
end;
$$;

revoke all on function public.submit_duel_answer(uuid, uuid, int) from public, anon;
grant execute on function public.submit_duel_answer(uuid, uuid, int) to authenticated;

create or replace function public.get_duel_leaderboard()
returns table (
  user_id uuid,
  display_name text,
  avatar_id text,
  wins int,
  duels_played int,
  duel_points int
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  return query
  with players as (
    select challenger_id as uid from public.duels where status = 'finished'
    union all
    select opponent_id from public.duels where status = 'finished' and opponent_id is not null
  ), stats as (
    select uid,
           count(*)::int as played,
           (select count(*)::int from public.duels d
            where d.status = 'finished' and d.winner_id = players.uid) as won
    from players
    group by uid
  )
  select st.uid,
         coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما'),
         p.avatar_id,
         st.won,
         st.played,
         coalesce((select sum(e.points)::int from public.point_events e
                   where e.user_id = st.uid and e.source = 'duel'), 0)
  from stats st
  left join public.profiles p on p.id = st.uid
  order by st.won desc, st.played desc, st.uid
  limit 20;
end;
$$;

revoke all on function public.get_duel_leaderboard() from public, anon;
grant execute on function public.get_duel_leaderboard() to authenticated;
