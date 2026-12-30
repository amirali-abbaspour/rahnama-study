-- Phase 4: treasure-map path + chapter boss.
-- Treasure: +50 once when every non-excluded topic of a chapter is done.
-- Boss: up to 5 random active questions from the chapter topics, need
-- ceil(count*0.8) correct, +100 once. All grading server-side.

create table if not exists public.chapter_treasures (
  user_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key (user_id, chapter_id)
);

alter table public.chapter_treasures enable row level security;
drop policy if exists "users read own treasures" on public.chapter_treasures;
create policy "users read own treasures" on public.chapter_treasures
  for select to authenticated using (user_id = auth.uid());
grant select on public.chapter_treasures to authenticated;

create table if not exists public.boss_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  attempts int not null default 0,
  best_correct int not null default 0,
  defeated_at timestamptz,
  primary key (user_id, chapter_id)
);

alter table public.boss_attempts enable row level security;
drop policy if exists "users read own boss attempts" on public.boss_attempts;
create policy "users read own boss attempts" on public.boss_attempts
  for select to authenticated using (user_id = auth.uid());
grant select on public.boss_attempts to authenticated;

-- Internal: is the chapter complete for this user? Every non-excluded
-- topic must be 'done'; a chapter with no non-excluded topics is not.
create or replace function public.chapter_complete(p_user_id uuid, p_chapter_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
      select 1 from public.topics t
      where t.chapter_id = p_chapter_id
        and not exists (select 1 from public.excluded_topics e
                        where e.user_id = p_user_id and e.topic_id = t.id)
    )
    and not exists (
      select 1 from public.topics t
      where t.chapter_id = p_chapter_id
        and not exists (select 1 from public.excluded_topics e
                        where e.user_id = p_user_id and e.topic_id = t.id)
        and not exists (select 1 from public.topic_progress tp
                        where tp.user_id = p_user_id and tp.topic_id = t.id
                          and tp.status = 'done')
    );
$$;

revoke all on function public.chapter_complete(uuid, uuid) from public, anon, authenticated;

create or replace function public.claim_chapter_treasure(p_chapter_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_subject_id uuid;
  v_inserted int;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  select subject_id into v_subject_id from public.chapters where id = p_chapter_id;
  if v_subject_id is null then raise exception 'chapter_not_found'; end if;
  if not public.chapter_complete(v_user_id, p_chapter_id) then
    return jsonb_build_object('claimed', false, 'error', 'chapter_not_complete', 'points_awarded', 0);
  end if;

  insert into public.chapter_treasures (user_id, chapter_id)
  values (v_user_id, p_chapter_id)
  on conflict (user_id, chapter_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    perform public.award_points(v_user_id, 50, 'treasure', v_subject_id, null, p_chapter_id);
    return jsonb_build_object('claimed', true, 'points_awarded', 50);
  end if;
  return jsonb_build_object('claimed', true, 'already_claimed', true, 'points_awarded', 0);
end;
$$;

revoke all on function public.claim_chapter_treasure(uuid) from public, anon;
grant execute on function public.claim_chapter_treasure(uuid) to authenticated;

create or replace function public.start_boss(p_chapter_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_questions jsonb;
  v_count int;
  v_available int;
  v_defeated boolean;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.chapters where id = p_chapter_id) then
    raise exception 'chapter_not_found';
  end if;
  if not public.chapter_complete(v_user_id, p_chapter_id)
     and not exists (select 1 from public.chapter_treasures
                     where user_id = v_user_id and chapter_id = p_chapter_id) then
    return jsonb_build_object('error', 'chapter_not_complete');
  end if;

  select count(*) into v_available
  from public.questions q
  join public.topics t on t.id = q.topic_id
  where t.chapter_id = p_chapter_id and q.is_active;

  if v_available < 3 then
    return jsonb_build_object('error', 'not_enough_questions', 'available', v_available);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', picked.id,
           'statement', picked.statement,
           'options', picked.options
         )), '[]'::jsonb), count(*)
    into v_questions, v_count
  from (
    select q.id, q.statement, q.options
    from public.questions q
    join public.topics t on t.id = q.topic_id
    where t.chapter_id = p_chapter_id and q.is_active
    order by random()
    limit 5
  ) picked;

  select defeated_at is not null into v_defeated
  from public.boss_attempts
  where user_id = v_user_id and chapter_id = p_chapter_id;

  return jsonb_build_object(
    'questions', v_questions,
    'count', v_count,
    'needed_correct', ceil(v_count * 0.8)::int,
    'already_defeated', coalesce(v_defeated, false)
  );
end;
$$;

revoke all on function public.start_boss(uuid) from public, anon;
grant execute on function public.start_boss(uuid) to authenticated;

create or replace function public.submit_boss(p_chapter_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_subject_id uuid;
  v_total int;
  v_correct int;
  v_needed int;
  v_was_defeated boolean;
  v_defeated boolean;
  v_points int := 0;
  v_attempts int;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  select subject_id into v_subject_id from public.chapters where id = p_chapter_id;
  if v_subject_id is null then raise exception 'chapter_not_found'; end if;
  if not public.chapter_complete(v_user_id, p_chapter_id)
     and not exists (select 1 from public.chapter_treasures
                     where user_id = v_user_id and chapter_id = p_chapter_id) then
    return jsonb_build_object('error', 'chapter_not_complete');
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    return jsonb_build_object('error', 'invalid_answers');
  end if;

  -- Grade only questions that belong to this chapter and are active;
  -- unknown ids in the payload are ignored.
  select count(*),
         count(*) filter (where (p_answers ->> q.id::text) ~ '^[0-3]$'
                            and (p_answers ->> q.id::text)::int = q.correct_index)
    into v_total, v_correct
  from public.questions q
  join public.topics t on t.id = q.topic_id
  where t.chapter_id = p_chapter_id and q.is_active
    and p_answers ? q.id::text;

  if v_total < 3 or v_total > 5 then
    return jsonb_build_object('error', 'invalid_answers', 'total', v_total);
  end if;
  v_needed := ceil(v_total * 0.8)::int;

  select defeated_at is not null into v_was_defeated
  from public.boss_attempts
  where user_id = v_user_id and chapter_id = p_chapter_id;
  v_was_defeated := coalesce(v_was_defeated, false);
  v_defeated := v_was_defeated or v_correct >= v_needed;

  insert into public.boss_attempts (user_id, chapter_id, attempts, best_correct, defeated_at)
  values (v_user_id, p_chapter_id, 1, v_correct,
          case when v_defeated then now() else null end)
  on conflict (user_id, chapter_id) do update
    set attempts = public.boss_attempts.attempts + 1,
        best_correct = greatest(public.boss_attempts.best_correct, excluded.best_correct),
        defeated_at = coalesce(public.boss_attempts.defeated_at, excluded.defeated_at)
  returning attempts into v_attempts;

  if v_defeated and not v_was_defeated then
    perform public.award_points(v_user_id, 100, 'boss', v_subject_id, null, p_chapter_id);
    v_points := 100;
  end if;

  return jsonb_build_object(
    'correct', v_correct,
    'total', v_total,
    'needed_correct', v_needed,
    'defeated', v_defeated,
    'points_awarded', v_points,
    'attempts', v_attempts
  );
end;
$$;

revoke all on function public.submit_boss(uuid, jsonb) from public, anon;
grant execute on function public.submit_boss(uuid, jsonb) to authenticated;
