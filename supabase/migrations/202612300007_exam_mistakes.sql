-- Rahnama: structured-exam mistakes join the mistake notebook (دفتر اشتباه‌ها).
-- Wrong/blank exam answers are recorded for review in a week; questions fixed
-- in the remedial phase resolve immediately. Exam mistakes are reviewed from
-- the notebook with their worked solution. Idempotent; existing data kept.
-- Requires 202612300004 (structured exams) and 202612300005 (mistake notebook).

-- ---------------------------------------------------------------------------
-- A. Extend mistake_notebook to hold exam questions too
-- ---------------------------------------------------------------------------
create table if not exists public.mistake_notebook (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid references public.questions(id) on delete cascade,
  exam_question_id uuid references public.exam_questions(id) on delete cascade,
  source text not null default 'question' check (source in ('question', 'duel', 'exam')),
  wrong_count int not null default 1 check (wrong_count >= 1),
  last_wrong_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '7 days'),
  resolved_at timestamptz,
  check ((question_id is null) <> (exam_question_id is null))
);

alter table public.mistake_notebook
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists exam_question_id uuid
    references public.exam_questions(id) on delete cascade;

update public.mistake_notebook set id = gen_random_uuid() where id is null;
alter table public.mistake_notebook
  alter column id set default gen_random_uuid(),
  alter column id set not null;

-- Swap the old (user_id, question_id) primary key for a surrogate id key so
-- exam-question rows (question_id null) can exist.
do $$
declare
  v_pk text;
begin
  select conname into v_pk
  from pg_constraint
  where conrelid = 'public.mistake_notebook'::regclass and contype = 'p';
  if v_pk is not null and v_pk <> 'mistake_notebook_pkey_id' then
    execute format('alter table public.mistake_notebook drop constraint %I', v_pk);
    v_pk := null;
  end if;
  if v_pk is null then
    alter table public.mistake_notebook
      add constraint mistake_notebook_pkey_id primary key (id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.mistake_notebook'::regclass
      and conname = 'mistake_notebook_one_question_check'
  ) then
    alter table public.mistake_notebook
      add constraint mistake_notebook_one_question_check
      check ((question_id is null) <> (exam_question_id is null));
  end if;
end $$;

alter table public.mistake_notebook alter column question_id drop not null;

create unique index if not exists idx_mistake_notebook_user_question
  on public.mistake_notebook(user_id, question_id)
  where question_id is not null;
create unique index if not exists idx_mistake_notebook_user_exam_question
  on public.mistake_notebook(user_id, exam_question_id)
  where exam_question_id is not null;
create index if not exists idx_mistake_notebook_due
  on public.mistake_notebook(user_id, due_at)
  where resolved_at is null;

alter table public.mistake_notebook enable row level security;
drop policy if exists "users read own mistakes" on public.mistake_notebook;
create policy "users read own mistakes" on public.mistake_notebook
  for select to authenticated using (user_id = auth.uid());
grant select on public.mistake_notebook to authenticated;

-- ---------------------------------------------------------------------------
-- B. Internal mistake helpers
-- ---------------------------------------------------------------------------
-- Record (or refresh) a mistake. Exactly one of the question ids is set.
-- A fresh wrong answer reopens a resolved mistake and pushes review a week.
create or replace function public.record_mistake(
  p_user_id uuid,
  p_question_id uuid,
  p_exam_question_id uuid,
  p_source text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_exam_question_id is not null then
    insert into public.mistake_notebook (user_id, exam_question_id, source)
    values (p_user_id, p_exam_question_id, p_source)
    on conflict (user_id, exam_question_id) where exam_question_id is not null
    do update set
      source = excluded.source,
      wrong_count = public.mistake_notebook.wrong_count + 1,
      last_wrong_at = now(),
      due_at = now() + interval '7 days',
      resolved_at = null;
  else
    insert into public.mistake_notebook (user_id, question_id, source)
    values (p_user_id, p_question_id, p_source)
    on conflict (user_id, question_id) where question_id is not null
    do update set
      source = excluded.source,
      wrong_count = public.mistake_notebook.wrong_count + 1,
      last_wrong_at = now(),
      due_at = now() + interval '7 days',
      resolved_at = null;
  end if;
end;
$$;

revoke all on function public.record_mistake(uuid, uuid, uuid, text)
  from public, anon, authenticated;

-- Backwards-compatible 3-arg helper used by duels / one-by-one.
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
  perform public.record_mistake(p_user_id, p_question_id, null, p_source);
end;
$$;

revoke all on function public.record_mistake(uuid, uuid, text)
  from public, anon, authenticated;

-- Insert a mistake only if none exists yet (finalize / backfill paths, so
-- re-running never inflates wrong_count or pushes the due date).
create or replace function public.ensure_mistake(
  p_user_id uuid,
  p_question_id uuid,
  p_exam_question_id uuid,
  p_source text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_exam_question_id is not null then
    insert into public.mistake_notebook (user_id, exam_question_id, source)
    values (p_user_id, p_exam_question_id, p_source)
    on conflict (user_id, exam_question_id) where exam_question_id is not null
    do nothing;
  else
    insert into public.mistake_notebook (user_id, question_id, source)
    values (p_user_id, p_question_id, p_source)
    on conflict (user_id, question_id) where question_id is not null
    do nothing;
  end if;
end;
$$;

revoke all on function public.ensure_mistake(uuid, uuid, uuid, text)
  from public, anon, authenticated;

create or replace function public.resolve_mistake(
  p_user_id uuid,
  p_question_id uuid,
  p_exam_question_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated int;
begin
  update public.mistake_notebook
  set resolved_at = now()
  where user_id = p_user_id
    and resolved_at is null
    and ((p_exam_question_id is not null and exam_question_id = p_exam_question_id)
      or (p_exam_question_id is null and question_id = p_question_id));
  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.resolve_mistake(uuid, uuid, uuid)
  from public, anon, authenticated;

-- Record wrong/blank main-phase exam answers. Returns how many were recorded.
create or replace function public.record_exam_main_mistakes(
  p_user_id uuid,
  p_exam_id uuid,
  p_answers jsonb
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  q record;
  v_choice text;
  v_count int := 0;
begin
  for q in
    select id, position, correct_index
    from public.exam_questions where exam_id = p_exam_id order by position
  loop
    v_choice := coalesce(p_answers, '{}'::jsonb) ->> q.position::text;
    if v_choice is null or v_choice !~ '^[0-3]$' or v_choice::int <> q.correct_index then
      perform public.record_mistake(p_user_id, null, q.id, 'exam');
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.record_exam_main_mistakes(uuid, uuid, jsonb)
  from public, anon, authenticated;

-- Apply remedial outcomes: correct resolves, wrong/blank refreshes.
create or replace function public.apply_remedial_mistakes(
  p_session public.exam_sessions,
  p_remedial_answers jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  q record;
  v_main text;
  v_choice text;
begin
  for q in
    select id, position, correct_index
    from public.exam_questions where exam_id = p_session.exam_id order by position
  loop
    v_main := coalesce(p_session.main_answers, '{}'::jsonb) ->> q.position::text;
    -- Only questions that were wrong/blank in the main phase are remedial.
    if v_main is not null and v_main ~ '^[0-3]$' and v_main::int = q.correct_index then
      continue;
    end if;
    v_choice := coalesce(p_remedial_answers, '{}'::jsonb) ->> q.position::text;
    if v_choice is not null and v_choice ~ '^[0-3]$' and v_choice::int = q.correct_index then
      perform public.resolve_mistake(p_session.user_id, null, q.id);
    else
      perform public.record_mistake(p_session.user_id, null, q.id, 'exam');
    end if;
  end loop;
end;
$$;

revoke all on function public.apply_remedial_mistakes(public.exam_sessions, jsonb)
  from public, anon, authenticated;

-- Finalize-time safety net (expiry / no-remedial / pre-migration sessions):
-- final wrong/blank exist in the notebook, remedial-fixed are resolved.
-- Insert-only, so it never double-counts the explicit hooks above.
create or replace function public.sync_exam_mistakes(
  p_session public.exam_sessions,
  p_final_answers jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  q record;
  v_main text;
  v_final text;
  v_main_ok boolean;
  v_final_ok boolean;
begin
  for q in
    select id, position, correct_index
    from public.exam_questions where exam_id = p_session.exam_id order by position
  loop
    v_main := coalesce(p_session.main_answers, '{}'::jsonb) ->> q.position::text;
    v_final := coalesce(p_final_answers, '{}'::jsonb) ->> q.position::text;
    v_main_ok := v_main is not null and v_main ~ '^[0-3]$' and v_main::int = q.correct_index;
    v_final_ok := v_final is not null and v_final ~ '^[0-3]$' and v_final::int = q.correct_index;
    if not v_final_ok then
      perform public.ensure_mistake(p_session.user_id, null, q.id, 'exam');
    elsif not v_main_ok then
      perform public.resolve_mistake(p_session.user_id, null, q.id);
    end if;
  end loop;
end;
$$;

revoke all on function public.sync_exam_mistakes(public.exam_sessions, jsonb)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- C. Backfill mistakes from already-finished exam sessions
-- ---------------------------------------------------------------------------
insert into public.mistake_notebook (user_id, exam_question_id, source)
select s.user_id, eq.id, 'exam'
from public.exam_sessions s
join public.exam_questions eq on eq.exam_id = s.exam_id
where s.phase = 'finished'
  and (
    ((s.main_answers || s.remedial_answers) ->> eq.position::text) is null
    or ((s.main_answers || s.remedial_answers) ->> eq.position::text) !~ '^[0-3]$'
    or ((s.main_answers || s.remedial_answers) ->> eq.position::text)::int <> eq.correct_index
  )
on conflict (user_id, exam_question_id) where exam_question_id is not null
do nothing;

-- ---------------------------------------------------------------------------
-- D. Exam RPCs with mistake hooks (same signatures/behaviour as 202612300004)
-- ---------------------------------------------------------------------------
create or replace function public.finalize_exam_session(p_session_id uuid, p_final_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.exam_sessions%rowtype;
  v_exam public.exams%rowtype;
  v_grade jsonb;
  v_points int;
  v_diff int;
begin
  select * into v_session from public.exam_sessions where id = p_session_id for update;
  select * into v_exam from public.exams where id = v_session.exam_id;
  v_grade := public.grade_exam_answers(v_session.exam_id, p_final_answers);
  v_points := least(greatest((v_grade ->> 'score')::int, 0), v_exam.max_points);
  v_diff := greatest(v_points - v_session.points_awarded, 0);

  update public.exam_sessions
  set phase = 'finished',
      final_score = (v_grade ->> 'score')::int,
      points_awarded = v_session.points_awarded + v_diff,
      finished_at = now()
  where id = p_session_id;

  insert into public.exam_attempts (user_id, exam_id, score, points_awarded)
  values (v_session.user_id, v_session.exam_id, (v_grade ->> 'score')::int, v_points)
  on conflict (user_id, exam_id) do update
    set score = excluded.score,
        points_awarded = greatest(public.exam_attempts.points_awarded, excluded.points_awarded);

  if v_diff > 0 then
    perform public.award_points(v_session.user_id, v_diff, 'exam', null, null, v_session.exam_id);
  end if;

  -- Mistake notebook: final wrong/blank questions are recorded (once),
  -- questions fixed in the remedial phase are resolved.
  perform public.sync_exam_mistakes(v_session, p_final_answers);

  return v_grade || jsonb_build_object(
    'phase', 'finished',
    'final_score', (v_grade ->> 'score')::int,
    'points_awarded', v_diff,
    'total_points_awarded', v_session.points_awarded + v_diff,
    'mistakes_recorded', jsonb_array_length(v_grade -> 'wrong_positions')
  );
end;
$$;

revoke all on function public.finalize_exam_session(uuid, jsonb)
  from public, anon, authenticated;

create or replace function public.start_exam(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_exam public.exams%rowtype;
  v_session public.exam_sessions%rowtype;
  v_questions jsonb;
  v_grade jsonb;
  v_remedial_positions jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  select * into v_exam from public.exams where id = p_exam_id;
  if not found or v_exam.kind <> 'structured' or not v_exam.is_active then
    raise exception 'این آزمونک فعال نیست.' using errcode = '22023';
  end if;

  insert into public.exam_sessions (user_id, exam_id, question_order, main_deadline)
  select v_user_id, p_exam_id,
         coalesce(array_agg(position order by random()), '{}'),
         now() + make_interval(mins => v_exam.duration_minutes)
  from public.exam_questions where exam_id = p_exam_id
  on conflict (user_id, exam_id) do nothing;

  select * into v_session from public.exam_sessions
  where user_id = v_user_id and exam_id = p_exam_id
  for update;

  if coalesce(array_length(v_session.question_order, 1), 0) = 0 then
    raise exception 'این آزمونک هنوز سؤالی ندارد.' using errcode = '22023';
  end if;

  -- A session abandoned past its deadline is closed out server-side so the
  -- user is never stuck: main expires into remedial (or finish), remedial
  -- expires into finish with the main answers.
  if v_session.phase = 'main' and now() > v_session.main_deadline + interval '30 seconds' then
    v_grade := public.grade_exam_answers(p_exam_id, v_session.main_answers);
    perform public.record_exam_main_mistakes(v_user_id, p_exam_id, v_session.main_answers);
    if v_exam.remedial and jsonb_array_length(v_grade -> 'wrong_positions') > 0 then
      update public.exam_sessions
      set phase = 'remedial',
          main_score = (v_grade ->> 'score')::int,
          remedial_deadline = now() + make_interval(
            secs => jsonb_array_length(v_grade -> 'wrong_positions')
                    * v_exam.remedial_seconds_per_question)
      where id = v_session.id
      returning * into v_session;
    else
      update public.exam_sessions
      set main_score = (v_grade ->> 'score')::int
      where id = v_session.id;
      perform public.finalize_exam_session(v_session.id, v_session.main_answers);
      select * into v_session from public.exam_sessions where id = v_session.id;
    end if;
  elsif v_session.phase = 'remedial'
        and now() > v_session.remedial_deadline + interval '30 seconds' then
    perform public.finalize_exam_session(
      v_session.id, v_session.main_answers || v_session.remedial_answers);
    select * into v_session from public.exam_sessions where id = v_session.id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'position', eq.position,
           'topic', eq.topic,
           'level', eq.level,
           'statement', eq.statement,
           'options', eq.options
         ) order by ord.ord), '[]'::jsonb)
  into v_questions
  from unnest(v_session.question_order) with ordinality as ord(pos, ord)
  join public.exam_questions eq
    on eq.exam_id = p_exam_id and eq.position = ord.pos;

  if v_session.phase = 'remedial' then
    v_remedial_positions :=
      public.grade_exam_answers(p_exam_id, v_session.main_answers) -> 'wrong_positions';
  end if;

  return jsonb_build_object(
    'exam_id', v_exam.id,
    'title', v_exam.title,
    'phase', v_session.phase,
    'finished', v_session.phase = 'finished',
    'question_count', array_length(v_session.question_order, 1),
    'duration_minutes', v_exam.duration_minutes,
    'correct_points', v_exam.correct_points,
    'wrong_points', v_exam.wrong_points,
    'remedial', v_exam.remedial,
    'remedial_seconds_per_question', v_exam.remedial_seconds_per_question,
    'max_points', v_exam.max_points,
    'main_deadline', v_session.main_deadline,
    'remedial_deadline', v_session.remedial_deadline,
    'main_score', v_session.main_score,
    'final_score', v_session.final_score,
    'points_awarded', v_session.points_awarded,
    'remedial_positions', v_remedial_positions,
    'questions', v_questions
  );
end;
$$;

revoke all on function public.start_exam(uuid) from public, anon;
grant execute on function public.start_exam(uuid) to authenticated;

create or replace function public.submit_main_answers(p_exam_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_exam public.exams%rowtype;
  v_session public.exam_sessions%rowtype;
  v_grade jsonb;
  v_mistakes int;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  select * into v_exam from public.exams where id = p_exam_id;
  select * into v_session from public.exam_sessions
  where user_id = v_user_id and exam_id = p_exam_id
  for update;
  if not found or v_session.phase <> 'main' then
    raise exception 'مرحلهٔ اصلی این آزمونک در جریان نیست.' using errcode = '22023';
  end if;
  if now() > v_session.main_deadline + interval '30 seconds' then
    raise exception 'زمان مرحلهٔ اصلی تمام شده است.' using errcode = '22023';
  end if;

  v_grade := public.grade_exam_answers(p_exam_id, coalesce(p_answers, '{}'::jsonb));
  v_mistakes := public.record_exam_main_mistakes(
    v_user_id, p_exam_id, coalesce(p_answers, '{}'::jsonb));

  update public.exam_sessions
  set main_answers = coalesce(p_answers, '{}'::jsonb),
      main_score = (v_grade ->> 'score')::int
  where id = v_session.id;

  if v_exam.remedial and jsonb_array_length(v_grade -> 'wrong_positions') > 0 then
    update public.exam_sessions
    set phase = 'remedial',
        remedial_deadline = now() + make_interval(
          secs => jsonb_array_length(v_grade -> 'wrong_positions')
                  * v_exam.remedial_seconds_per_question)
    where id = v_session.id
    returning * into v_session;
    return v_grade || jsonb_build_object(
      'phase', 'remedial',
      'main_score', (v_grade ->> 'score')::int,
      'remedial_positions', v_grade -> 'wrong_positions',
      'remedial_deadline', v_session.remedial_deadline,
      'mistakes_recorded', v_mistakes
    );
  end if;

  return v_grade || public.finalize_exam_session(v_session.id, coalesce(p_answers, '{}'::jsonb))
         || jsonb_build_object('main_score', (v_grade ->> 'score')::int);
end;
$$;

revoke all on function public.submit_main_answers(uuid, jsonb) from public, anon;
grant execute on function public.submit_main_answers(uuid, jsonb) to authenticated;

create or replace function public.submit_remedial_answers(p_exam_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.exam_sessions%rowtype;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  select * into v_session from public.exam_sessions
  where user_id = v_user_id and exam_id = p_exam_id
  for update;
  if not found or v_session.phase <> 'remedial' then
    raise exception 'مرحلهٔ اصلاحی این آزمونک در جریان نیست.' using errcode = '22023';
  end if;
  if now() > v_session.remedial_deadline + interval '30 seconds' then
    raise exception 'زمان مرحلهٔ اصلاحی تمام شده است.' using errcode = '22023';
  end if;

  update public.exam_sessions
  set remedial_answers = coalesce(p_answers, '{}'::jsonb)
  where id = v_session.id;

  -- Remedial-correct resolves the mistake now (no bonus: the score already
  -- improved); remedial wrong/blank refreshes it for review in a week.
  perform public.apply_remedial_mistakes(v_session, coalesce(p_answers, '{}'::jsonb));

  return public.finalize_exam_session(
           v_session.id,
           v_session.main_answers || coalesce(p_answers, '{}'::jsonb))
         || jsonb_build_object('main_score', v_session.main_score);
end;
$$;

revoke all on function public.submit_remedial_answers(uuid, jsonb) from public, anon;
grant execute on function public.submit_remedial_answers(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- E. Due mistakes: bank + exam questions, unified shape, no solutions
-- ---------------------------------------------------------------------------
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
             'kind', 'question',
             'statement', q.statement,
             'options', q.options,
             'subject_id', q.subject_id,
             'topic_id', q.topic_id,
             'topic_title', t.title,
             'subject_name', s.name,
             'exam_title', null,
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
    union all
    select m.due_at as item_due,
           jsonb_build_object(
             'id', eq.id,
             'kind', 'exam',
             'statement', eq.statement,
             'options', eq.options,
             'subject_id', null,
             'topic_id', null,
             'topic_title', coalesce(eq.topic, 'عمومی'),
             'subject_name', e.title,
             'exam_title', e.title,
             'wrong_count', m.wrong_count,
             'source', m.source,
             'last_wrong_at', m.last_wrong_at,
             'due_at', m.due_at
           ) as item
    from public.mistake_notebook m
    join public.exam_questions eq on eq.id = m.exam_question_id
    join public.exams e on e.id = eq.exam_id
    where m.user_id = v_user_id
      and m.resolved_at is null
      and m.due_at <= now()
  ) due;

  v_due_count := jsonb_array_length(v_questions);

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

-- ---------------------------------------------------------------------------
-- F. Answer a notebook mistake (bank or exam question)
-- ---------------------------------------------------------------------------
-- Bank questions delegate to submit_answer so the +1 first-correct award and
-- +2 due-mistake bonus stay exactly as before. Exam questions grade here:
-- correct + due resolves with the +2 bonus, correct before due keeps the
-- review, wrong refreshes the mistake for another week.
create or replace function public.submit_mistake_answer(
  p_kind text,
  p_id uuid,
  p_choice int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_question public.exam_questions%rowtype;
  v_correct boolean;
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

  if p_kind = 'question' then
    return public.submit_answer(p_id, p_choice)
      || jsonb_build_object('kind', 'question', 'solution', null);
  end if;
  if p_kind <> 'exam' then
    raise exception 'نوع سؤال معتبر نیست.' using errcode = '22023';
  end if;

  select * into v_question from public.exam_questions where id = p_id;
  if not found then
    raise exception 'این سؤال پیدا نشد.' using errcode = '22023';
  end if;

  v_correct := p_choice = v_question.correct_index;
  if v_correct then
    select * into v_mistake
    from public.mistake_notebook
    where user_id = v_user_id and exam_question_id = p_id
    for update;
    if found and v_mistake.resolved_at is null and v_mistake.due_at <= now() then
      perform public.resolve_mistake(v_user_id, null, p_id);
      perform public.award_points(v_user_id, 2, 'mistake_fixed', null, null, p_id);
      v_bonus := 2;
      v_resolved := true;
    end if;
  else
    perform public.record_mistake(v_user_id, null, p_id, 'exam');
  end if;

  return jsonb_build_object(
    'kind', 'exam',
    'correct', v_correct,
    'correct_index', v_question.correct_index,
    'solution', v_question.solution,
    'points_awarded', v_bonus,
    'base_points', 0,
    'mistake_bonus', v_bonus,
    'mistake_resolved', v_resolved,
    'mistake_recorded', not v_correct
  );
end;
$$;

revoke all on function public.submit_mistake_answer(text, uuid, int) from public, anon;
grant execute on function public.submit_mistake_answer(text, uuid, int) to authenticated;
