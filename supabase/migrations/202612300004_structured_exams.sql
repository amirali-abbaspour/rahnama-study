-- Rahnama structured exams: server-graded exams imported from HTML/text files.
-- Questions, correct answers and solutions live only in the database; the
-- browser receives questions without answers and submits choices, never a
-- score. The educational flow of the original HTML exams is preserved:
-- timed main phase (+correct / wrong / blank scoring), a remedial phase that
-- re-asks wrong and blank questions, then a worked-solutions viewer.
-- Idempotent: safe to run more than once. Existing data is preserved.

-- ---------------------------------------------------------------------------
-- Extend exams
-- ---------------------------------------------------------------------------
alter table public.exams
  add column if not exists kind text not null default 'html',
  add column if not exists duration_minutes int not null default 60,
  add column if not exists correct_points int not null default 3,
  add column if not exists wrong_points int not null default -1,
  add column if not exists remedial boolean not null default true,
  add column if not exists remedial_seconds_per_question int not null default 120;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'exams_kind_check') then
    alter table public.exams
      add constraint exams_kind_check check (kind in ('html', 'structured'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'exams_duration_check') then
    alter table public.exams
      add constraint exams_duration_check check (duration_minutes between 1 and 600);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'exams_scoring_check') then
    alter table public.exams
      add constraint exams_scoring_check
      check (correct_points between 0 and 100 and wrong_points between -100 and 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'exams_remedial_seconds_check') then
    alter table public.exams
      add constraint exams_remedial_seconds_check
      check (remedial_seconds_per_question between 10 and 3600);
  end if;
end $$;

-- Structured exams have no HTML body.
alter table public.exams alter column html_content drop not null;

-- Final structured scores can be negative (+3/-1 scoring); points awarded
-- are still clamped at zero.
alter table public.exam_attempts drop constraint if exists exam_attempts_score_check;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'exam_attempts_score_range_check') then
    alter table public.exam_attempts
      add constraint exam_attempts_score_range_check check (score between -10000 and 10000);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Questions and sessions
-- ---------------------------------------------------------------------------
create table if not exists public.exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  position int not null check (position >= 1),
  topic text,
  level text,
  statement text not null check (char_length(trim(statement)) > 0),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  correct_index int not null check (correct_index between 0 and 3),
  solution text,
  unique (exam_id, position)
);

create table if not exists public.exam_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  phase text not null default 'main' check (phase in ('main', 'remedial', 'finished')),
  question_order int[] not null default '{}',
  main_answers jsonb not null default '{}'::jsonb,
  remedial_answers jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  main_deadline timestamptz,
  remedial_deadline timestamptz,
  main_score int,
  final_score int,
  points_awarded int not null default 0 check (points_awarded >= 0),
  finished_at timestamptz,
  unique (user_id, exam_id)
);

create index if not exists idx_exam_questions_exam on public.exam_questions(exam_id, position);
create index if not exists idx_exam_sessions_user on public.exam_sessions(user_id);

alter table public.exam_questions enable row level security;
alter table public.exam_sessions enable row level security;

-- Correct answers are never readable by regular users.
drop policy if exists "admins manage exam questions" on public.exam_questions;
create policy "admins manage exam questions" on public.exam_questions
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.exam_questions to authenticated;

drop policy if exists "users read own exam sessions" on public.exam_sessions;
create policy "users read own exam sessions" on public.exam_sessions
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "admins delete exam sessions" on public.exam_sessions;
create policy "admins delete exam sessions" on public.exam_sessions
  for delete to authenticated using (public.is_admin());
grant select, delete on public.exam_sessions to authenticated;

-- Admins may reset attempts (sessions + attempts) so a user can retake.
drop policy if exists "admins delete exam attempts" on public.exam_attempts;
create policy "admins delete exam attempts" on public.exam_attempts
  for delete to authenticated using (public.is_admin());
grant delete on public.exam_attempts to authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable from the browser)
-- ---------------------------------------------------------------------------
-- Grade one answer map {position: choice} against the stored answers.
create or replace function public.grade_exam_answers(p_exam_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_exam public.exams%rowtype;
  v_correct int := 0;
  v_wrong int := 0;
  v_blank int := 0;
  v_wrong_positions int[] := '{}';
  v_topic_stats jsonb;
  q record;
  v_choice text;
begin
  select * into v_exam from public.exams where id = p_exam_id;
  for q in
    select position, topic, correct_index
    from public.exam_questions where exam_id = p_exam_id order by position
  loop
    v_choice := coalesce(p_answers, '{}'::jsonb) ->> q.position::text;
    if v_choice is null or v_choice !~ '^[0-3]$' then
      v_blank := v_blank + 1;
      v_wrong_positions := v_wrong_positions || q.position;
    elsif v_choice::int = q.correct_index then
      v_correct := v_correct + 1;
    else
      v_wrong := v_wrong + 1;
      v_wrong_positions := v_wrong_positions || q.position;
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
           'topic', coalesce(t.topic, 'عمومی'),
           'total', t.total,
           'correct', t.correct
         ) order by t.topic), '[]'::jsonb)
  into v_topic_stats
  from (
    select eq.topic,
           count(*)::int as total,
           count(*) filter (
             where (coalesce(p_answers, '{}'::jsonb) ->> eq.position::text) ~ '^[0-3]$'
               and (coalesce(p_answers, '{}'::jsonb) ->> eq.position::text)::int = eq.correct_index
           )::int as correct
    from public.exam_questions eq
    where eq.exam_id = p_exam_id
    group by eq.topic
  ) t;

  return jsonb_build_object(
    'score', v_correct * v_exam.correct_points + v_wrong * v_exam.wrong_points,
    'correct', v_correct,
    'wrong', v_wrong,
    'blank', v_blank,
    'wrong_positions', to_jsonb(v_wrong_positions),
    'topic_stats', v_topic_stats
  );
end;
$$;

revoke all on function public.grade_exam_answers(uuid, jsonb)
  from public, anon, authenticated;

-- Finish a session: clamp points, award only the positive difference,
-- mirror into exam_attempts for the red-dot / best-score logic.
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

  return v_grade || jsonb_build_object(
    'phase', 'finished',
    'final_score', (v_grade ->> 'score')::int,
    'points_awarded', v_diff,
    'total_points_awarded', v_session.points_awarded + v_diff
  );
end;
$$;

revoke all on function public.finalize_exam_session(uuid, jsonb)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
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
      'remedial_deadline', v_session.remedial_deadline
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

  return public.finalize_exam_session(
           v_session.id,
           v_session.main_answers || coalesce(p_answers, '{}'::jsonb))
         || jsonb_build_object('main_score', v_session.main_score);
end;
$$;

revoke all on function public.submit_remedial_answers(uuid, jsonb) from public, anon;
grant execute on function public.submit_remedial_answers(uuid, jsonb) to authenticated;

create or replace function public.get_exam_solutions(p_exam_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.exam_sessions%rowtype;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  select * into v_session from public.exam_sessions
  where user_id = v_user_id and exam_id = p_exam_id;
  if not found or v_session.phase <> 'finished' then
    raise exception 'پاسخ‌نامه پس از پایان آزمونک در دسترس است.' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'position', eq.position,
           'topic', eq.topic,
           'level', eq.level,
           'statement', eq.statement,
           'options', eq.options,
           'correct_index', eq.correct_index,
           'solution', eq.solution,
           'main_answer', case
             when (v_session.main_answers ->> eq.position::text) ~ '^[0-3]$'
             then (v_session.main_answers ->> eq.position::text)::int end,
           'final_answer', case
             when ((v_session.main_answers || v_session.remedial_answers)
                   ->> eq.position::text) ~ '^[0-3]$'
             then ((v_session.main_answers || v_session.remedial_answers)
                   ->> eq.position::text)::int end
         ) order by eq.position), '[]'::jsonb)
  into v_result
  from public.exam_questions eq
  where eq.exam_id = p_exam_id;

  return v_result;
end;
$$;

revoke all on function public.get_exam_solutions(uuid) from public, anon;
grant execute on function public.get_exam_solutions(uuid) to authenticated;
