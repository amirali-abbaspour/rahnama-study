-- Rahnama Phase 2: points ledger, exams, one-by-one questions, challenges,
-- recommended tasks, leaderboard periods and medals.
-- Idempotent: safe to run more than once. Existing data is preserved.
-- Admin access is decided by public.is_admin() (migration 202612300002).

-- ---------------------------------------------------------------------------
-- A. Points ledger
-- ---------------------------------------------------------------------------
create table if not exists public.point_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points int not null,
  source text not null,
  subject_id uuid references public.subjects(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  ref_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_point_events_user_created
  on public.point_events(user_id, created_at desc);
create index if not exists idx_point_events_created
  on public.point_events(created_at desc);
create index if not exists idx_point_events_subject_user
  on public.point_events(subject_id, user_id);
-- One ledger row per study log, so the backfill below stays idempotent.
create unique index if not exists uq_point_events_study_log_ref
  on public.point_events(ref_id)
  where source = 'study_log' and ref_id is not null;

alter table public.point_events enable row level security;
drop policy if exists "users read own point events" on public.point_events;
create policy "users read own point events" on public.point_events
  for select to authenticated using (user_id = auth.uid());
grant select on public.point_events to authenticated;

-- Internal helper: add points to the total and record the ledger row.
-- Not callable from the browser; only security-definer RPCs below use it.
create or replace function public.award_points(
  p_user_id uuid,
  p_points int,
  p_source text,
  p_subject_id uuid default null,
  p_topic_id uuid default null,
  p_ref_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_points is null or p_points = 0 then
    return;
  end if;
  insert into public.user_points (user_id, total_points)
  values (p_user_id, greatest(p_points, 0))
  on conflict (user_id) do update
    set total_points = greatest(public.user_points.total_points + p_points, 0);
  insert into public.point_events (user_id, points, source, subject_id, topic_id, ref_id)
  values (p_user_id, p_points, p_source, p_subject_id, p_topic_id, p_ref_id);
end;
$$;

revoke all on function public.award_points(uuid, int, text, uuid, uuid, uuid)
  from public, anon, authenticated;

-- Backfill the ledger from existing study logs (10 points each).
insert into public.point_events (user_id, points, source, subject_id, topic_id, ref_id, created_at)
select l.user_id, 10, 'study_log', c.subject_id, l.topic_id, l.id, l.created_at
from public.study_logs l
join public.topics t on t.id = l.topic_id
join public.chapters c on c.id = t.chapter_id
on conflict (ref_id) where source = 'study_log' and ref_id is not null do nothing;

-- log_study: same behaviour as the init migration, plus ledger rows.
-- The total is still updated here exactly as before; the ledger insert is
-- event-only so points are never double counted.
create or replace function public.log_study(
  p_topic_id uuid,
  p_question_count integer default 0,
  p_study_minutes integer default 0,
  p_practice_minutes integer default 0,
  p_daily_goal text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Tehran')::date;
  v_log_id uuid;
  v_subject_id uuid;
  v_streak integer;
  v_points integer;
  v_points_added integer := 10;
  v_questions bigint;
  v_achievement_id uuid;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if p_question_count is null or p_study_minutes is null or p_practice_minutes is null
     or p_question_count < 0 or p_study_minutes < 0 or p_practice_minutes < 0
     or p_question_count > 10000 or p_study_minutes > 1440 or p_practice_minutes > 1440 then
    raise exception 'مقادیر تعداد سؤال و زمان معتبر نیستند.' using errcode = '22023';
  end if;
  if coalesce(p_question_count, 0) + coalesce(p_study_minutes, 0) + coalesce(p_practice_minutes, 0) = 0 then
    raise exception 'حداقل یکی از تعداد سؤال یا زمان‌ها باید بیشتر از صفر باشد.' using errcode = '22023';
  end if;
  select c.subject_id into v_subject_id
  from public.topics t
  join public.chapters c on c.id = t.chapter_id
  where t.id = p_topic_id;
  if v_subject_id is null then
    raise exception 'مبحث انتخاب‌شده پیدا نشد.' using errcode = '23503';
  end if;

  insert into public.study_logs (user_id, topic_id, log_date, question_count, study_minutes, practice_minutes, daily_goal)
  values (v_user_id, p_topic_id, v_today, p_question_count, p_study_minutes, p_practice_minutes, nullif(trim(p_daily_goal), ''))
  returning id into v_log_id;

  insert into public.point_events (user_id, points, source, subject_id, topic_id, ref_id)
  values (v_user_id, 10, 'study_log', v_subject_id, p_topic_id, v_log_id);

  insert into public.topic_progress (user_id, topic_id, status, completed_at)
  values (v_user_id, p_topic_id, 'in_progress', null)
  on conflict (user_id, topic_id) do nothing;

  insert into public.user_points (user_id, total_points, current_streak, longest_streak, last_log_date)
  values (v_user_id, 10, 1, 1, v_today)
  on conflict (user_id) do update set
    total_points = public.user_points.total_points + 10,
    current_streak = case
      when public.user_points.last_log_date = v_today then public.user_points.current_streak
      when public.user_points.last_log_date >= v_today - 2 then public.user_points.current_streak + 1
      else 1
    end,
    longest_streak = greatest(
      public.user_points.longest_streak,
      case
        when public.user_points.last_log_date = v_today then public.user_points.current_streak
        when public.user_points.last_log_date >= v_today - 2 then public.user_points.current_streak + 1
        else 1
      end
    ),
    last_log_date = greatest(coalesce(public.user_points.last_log_date, v_today), v_today)
  returning current_streak, total_points into v_streak, v_points;

  insert into public.user_achievements (user_id, achievement_id)
  select v_user_id, id from public.achievements where code = 'first_log'
  on conflict do nothing;

  if v_streak >= 7 then
    insert into public.user_achievements (user_id, achievement_id)
    select v_user_id, id from public.achievements where code = 'streak_7'
    on conflict do nothing
    returning achievement_id into v_achievement_id;
    if v_achievement_id is not null then
      update public.user_points
      set total_points = total_points + 50
      where user_id = v_user_id
      returning total_points into v_points;
      insert into public.point_events (user_id, points, source, subject_id, topic_id, ref_id)
      values (v_user_id, 50, 'achievement', null, null, v_achievement_id);
      v_points_added := v_points_added + 50;
    end if;
  end if;

  select coalesce(sum(question_count), 0) into v_questions
  from public.study_logs where user_id = v_user_id;
  if v_questions >= 100 then
    insert into public.user_achievements (user_id, achievement_id)
    select v_user_id, id from public.achievements where code = 'questions_100'
    on conflict do nothing;
  end if;

  return jsonb_build_object('log_id', v_log_id, 'points_added', v_points_added, 'total_points', v_points, 'current_streak', v_streak, 'log_date', v_today);
end;
$$;

revoke all on function public.log_study(uuid, integer, integer, integer, text) from public, anon;
grant execute on function public.log_study(uuid, integer, integer, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- B. Exams (آزمونک)
-- ---------------------------------------------------------------------------
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text,
  html_content text not null,
  max_points int not null check (max_points between 1 and 10000),
  is_active boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  score int not null check (score >= 0),
  points_awarded int not null default 0 check (points_awarded >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, exam_id)
);

alter table public.exams enable row level security;
alter table public.exam_attempts enable row level security;

drop policy if exists "read active exams or admin" on public.exams;
create policy "read active exams or admin" on public.exams
  for select to authenticated using (is_active or public.is_admin());
drop policy if exists "admins insert exams" on public.exams;
create policy "admins insert exams" on public.exams
  for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "admins update exams" on public.exams;
create policy "admins update exams" on public.exams
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete exams" on public.exams;
create policy "admins delete exams" on public.exams
  for delete to authenticated using (public.is_admin());
grant select, insert, update, delete on public.exams to authenticated;

drop policy if exists "users read own exam attempts" on public.exam_attempts;
create policy "users read own exam attempts" on public.exam_attempts
  for select to authenticated using (user_id = auth.uid());
grant select on public.exam_attempts to authenticated;

drop trigger if exists exams_set_updated_at on public.exams;
create trigger exams_set_updated_at before update on public.exams
for each row execute function public.set_updated_at();

create or replace function public.submit_exam_score(p_exam_id uuid, p_score int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_exam public.exams%rowtype;
  v_attempt public.exam_attempts%rowtype;
  v_diff int;
  v_total int;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  select * into v_exam from public.exams where id = p_exam_id;
  if not found or not v_exam.is_active then
    raise exception 'این آزمونک فعال نیست.' using errcode = '22023';
  end if;
  if p_score is null or p_score < 0 or p_score > v_exam.max_points then
    raise exception 'نمرهٔ آزمونک معتبر نیست.' using errcode = '22023';
  end if;

  select * into v_attempt from public.exam_attempts
  where user_id = v_user_id and exam_id = p_exam_id
  for update;

  if not found then
    insert into public.exam_attempts (user_id, exam_id, score, points_awarded)
    values (v_user_id, p_exam_id, p_score, p_score);
    v_diff := p_score;
  else
    v_diff := greatest(p_score - v_attempt.score, 0);
    update public.exam_attempts
    set score = greatest(score, p_score),
        points_awarded = points_awarded + v_diff
    where id = v_attempt.id;
  end if;

  if v_diff > 0 then
    perform public.award_points(v_user_id, v_diff, 'exam', null, null, p_exam_id);
  end if;

  select total_points into v_total from public.user_points where user_id = v_user_id;
  return jsonb_build_object(
    'score', greatest(p_score, coalesce(v_attempt.score, 0)),
    'points_awarded', v_diff,
    'total_points', coalesce(v_total, 0)
  );
end;
$$;

revoke all on function public.submit_exam_score(uuid, int) from public, anon;
grant execute on function public.submit_exam_score(uuid, int) to authenticated;

-- ---------------------------------------------------------------------------
-- C. One-by-one questions (یکی یکی)
-- ---------------------------------------------------------------------------
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  statement text not null check (char_length(trim(statement)) > 0),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  correct_index int not null check (correct_index between 0 and 3),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_questions_topic_active
  on public.questions(topic_id, is_active);

create table if not exists public.question_awards (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

alter table public.questions enable row level security;
alter table public.question_awards enable row level security;

-- Regular users get no direct select on questions: correct_index must not leak.
drop policy if exists "admins manage questions" on public.questions;
create policy "admins manage questions" on public.questions
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
grant select, insert, update, delete on public.questions to authenticated;

drop policy if exists "users read own question awards" on public.question_awards;
create policy "users read own question awards" on public.question_awards
  for select to authenticated using (user_id = auth.uid());
grant select on public.question_awards to authenticated;

create or replace function public.get_random_question(p_topic_id uuid)
returns table (id uuid, statement text, options jsonb)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  return query
  select q.id, q.statement, q.options
  from public.questions q
  where q.topic_id = p_topic_id and q.is_active
  order by exists (
             select 1 from public.question_awards a
             where a.user_id = auth.uid() and a.question_id = q.id
           ) asc,
           random()
  limit 1;
end;
$$;

revoke all on function public.get_random_question(uuid) from public, anon;
grant execute on function public.get_random_question(uuid) to authenticated;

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
  end if;

  return jsonb_build_object(
    'correct', v_correct,
    'correct_index', v_question.correct_index,
    'points_awarded', v_awarded
  );
end;
$$;

revoke all on function public.submit_answer(uuid, int) from public, anon;
grant execute on function public.submit_answer(uuid, int) to authenticated;

-- ---------------------------------------------------------------------------
-- D. Challenges (چالش‌ها)
-- ---------------------------------------------------------------------------
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text,
  points int not null check (points between 1 and 1000),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.challenge_completions (
  user_id uuid not null references auth.users(id) on delete cascade,
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);

alter table public.challenges enable row level security;
alter table public.challenge_completions enable row level security;

drop policy if exists "read active challenges or admin" on public.challenges;
create policy "read active challenges or admin" on public.challenges
  for select to authenticated using (is_active or public.is_admin());
drop policy if exists "admins insert challenges" on public.challenges;
create policy "admins insert challenges" on public.challenges
  for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "admins update challenges" on public.challenges;
create policy "admins update challenges" on public.challenges
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete challenges" on public.challenges;
create policy "admins delete challenges" on public.challenges
  for delete to authenticated using (public.is_admin());
grant select, insert, update, delete on public.challenges to authenticated;

drop policy if exists "users read own challenge completions" on public.challenge_completions;
create policy "users read own challenge completions" on public.challenge_completions
  for select to authenticated using (user_id = auth.uid());
grant select on public.challenge_completions to authenticated;

create or replace function public.complete_challenge(p_challenge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_challenge public.challenges%rowtype;
  v_inserted uuid;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  select * into v_challenge from public.challenges where id = p_challenge_id and is_active;
  if not found then
    raise exception 'این چالش فعال نیست.' using errcode = '22023';
  end if;
  insert into public.challenge_completions (user_id, challenge_id)
  values (v_user_id, p_challenge_id)
  on conflict do nothing
  returning challenge_id into v_inserted;
  if v_inserted is null then
    return jsonb_build_object('completed', true, 'points_awarded', 0);
  end if;
  perform public.award_points(v_user_id, v_challenge.points, 'challenge', null, null, p_challenge_id);
  return jsonb_build_object('completed', true, 'points_awarded', v_challenge.points);
end;
$$;

revoke all on function public.complete_challenge(uuid) from public, anon;
grant execute on function public.complete_challenge(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- E. Recommended tasks (پیشنهادی از بالا!)
-- ---------------------------------------------------------------------------
create table if not exists public.recommended_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.recommended_task_completions (
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.recommended_tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, task_id)
);

alter table public.recommended_tasks enable row level security;
alter table public.recommended_task_completions enable row level security;

drop policy if exists "read active recommended tasks or admin" on public.recommended_tasks;
create policy "read active recommended tasks or admin" on public.recommended_tasks
  for select to authenticated using (is_active or public.is_admin());
drop policy if exists "admins insert recommended tasks" on public.recommended_tasks;
create policy "admins insert recommended tasks" on public.recommended_tasks
  for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "admins update recommended tasks" on public.recommended_tasks;
create policy "admins update recommended tasks" on public.recommended_tasks
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete recommended tasks" on public.recommended_tasks;
create policy "admins delete recommended tasks" on public.recommended_tasks
  for delete to authenticated using (public.is_admin());
grant select, insert, update, delete on public.recommended_tasks to authenticated;

drop policy if exists "users read own recommended completions" on public.recommended_task_completions;
create policy "users read own recommended completions" on public.recommended_task_completions
  for select to authenticated using (user_id = auth.uid());
grant select on public.recommended_task_completions to authenticated;

create or replace function public.complete_recommended_task(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_inserted uuid;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if not exists (select 1 from public.recommended_tasks where id = p_task_id and is_active) then
    raise exception 'این برنامه فعال نیست.' using errcode = '22023';
  end if;
  insert into public.recommended_task_completions (user_id, task_id)
  values (v_user_id, p_task_id)
  on conflict do nothing
  returning task_id into v_inserted;
  if v_inserted is null then
    return jsonb_build_object('completed', true, 'points_awarded', 0);
  end if;
  perform public.award_points(v_user_id, 10, 'recommended_task', null, null, p_task_id);
  return jsonb_build_object('completed', true, 'points_awarded', 10);
end;
$$;

revoke all on function public.complete_recommended_task(uuid) from public, anon;
grant execute on function public.complete_recommended_task(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- G. Medals + leaderboard periods
-- ---------------------------------------------------------------------------
create table if not exists public.medal_awards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  medal text not null check (medal in ('mostafa', 'mirzakhani', 'fields', 'nobel', 'abel')),
  tier text not null check (tier in ('gold', 'silver', 'bronze')),
  period_key text not null,
  rank int,
  points int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, medal, period_key)
);

create index if not exists idx_medal_awards_user on public.medal_awards(user_id);

alter table public.medal_awards enable row level security;
drop policy if exists "users read own medals" on public.medal_awards;
create policy "users read own medals" on public.medal_awards
  for select to authenticated using (user_id = auth.uid());
grant select on public.medal_awards to authenticated;

-- Leaderboard by period. Daily/weekly come from the ledger (Asia/Tehran,
-- week starts Saturday); all-time uses the stored total.
create or replace function public.get_leaderboard_period(p_period text)
returns table (user_id uuid, display_name text, avatar_id text, points int, medal_count int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Tehran')::date;
  v_week_start date;
begin
  if auth.uid() is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if p_period not in ('daily', 'weekly', 'all') then
    raise exception 'بازهٔ رتبه‌بندی معتبر نیست.' using errcode = '22023';
  end if;
  -- dow: 0=Sunday .. 6=Saturday. Offset back to Saturday.
  v_week_start := v_today - ((extract(dow from v_today)::int + 1) % 7);

  if p_period = 'all' then
    return query
    select up.user_id,
           coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما'),
           p.avatar_id,
           coalesce(up.total_points, 0),
           (select count(*)::int from public.medal_awards m where m.user_id = up.user_id)
    from public.user_points up
    left join public.profiles p on p.id = up.user_id
    order by coalesce(up.total_points, 0) desc, up.user_id
    limit 50;
  else
    return query
    select e.user_id,
           coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما'),
           p.avatar_id,
           sum(e.points)::int,
           (select count(*)::int from public.medal_awards m where m.user_id = e.user_id)
    from public.point_events e
    left join public.profiles p on p.id = e.user_id
    where (e.created_at at time zone 'Asia/Tehran')::date
            >= case when p_period = 'daily' then v_today else v_week_start end
    group by e.user_id, p.display_name, p.avatar_id
    having sum(e.points) > 0
    order by sum(e.points) desc, e.user_id
    limit 50;
  end if;
end;
$$;

revoke all on function public.get_leaderboard_period(text) from public, anon;
grant execute on function public.get_leaderboard_period(text) to authenticated;

-- Award medals for completed periods and all-time standings. Idempotent:
-- the unique (user_id, medal, period_key) constraint keeps every award once,
-- and an earned medal is never taken away.
create or replace function public.finalize_medals()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Tehran')::date;
  v_yesterday date;
  v_week_start date;
  v_last_week_start date;
  v_inserted int;
  v_total_inserted int := 0;
begin
  if auth.uid() is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  v_yesterday := v_today - 1;
  v_week_start := v_today - ((extract(dow from v_today)::int + 1) % 7);
  v_last_week_start := v_week_start - 7;

  -- Daily Mostafa prize for yesterday. Minimums by rank: 100 / 60 / 40.
  insert into public.medal_awards (user_id, medal, tier, period_key, rank, points)
  select user_id, 'mostafa',
         case rank when 1 then 'gold' when 2 then 'silver' else 'bronze' end,
         v_yesterday::text, rank, points
  from (
    select e.user_id, sum(e.points)::int as points,
           row_number() over (order by sum(e.points) desc, e.user_id) as rank
    from public.point_events e
    where (e.created_at at time zone 'Asia/Tehran')::date = v_yesterday
    group by e.user_id
    having sum(e.points) > 0
  ) ranked
  where rank <= 3
    and points >= case rank when 1 then 100 when 2 then 60 else 40 end
  on conflict (user_id, medal, period_key) do nothing;
  get diagnostics v_inserted = row_count;
  v_total_inserted := v_total_inserted + v_inserted;

  -- Weekly Mirzakhani prize for last week. Minimums: 500 / 300 / 200.
  insert into public.medal_awards (user_id, medal, tier, period_key, rank, points)
  select user_id, 'mirzakhani',
         case rank when 1 then 'gold' when 2 then 'silver' else 'bronze' end,
         v_last_week_start::text, rank, points
  from (
    select e.user_id, sum(e.points)::int as points,
           row_number() over (order by sum(e.points) desc, e.user_id) as rank
    from public.point_events e
    where (e.created_at at time zone 'Asia/Tehran')::date >= v_last_week_start
      and (e.created_at at time zone 'Asia/Tehran')::date < v_week_start
    group by e.user_id
    having sum(e.points) > 0
  ) ranked
  where rank <= 3
    and points >= case rank when 1 then 500 when 2 then 300 else 200 end
  on conflict (user_id, medal, period_key) do nothing;
  get diagnostics v_inserted = row_count;
  v_total_inserted := v_total_inserted + v_inserted;

  -- Fields medal: all-time mathematics points. Minimums: 1000 / 600 / 400.
  insert into public.medal_awards (user_id, medal, tier, period_key, rank, points)
  select user_id, 'fields',
         case rank when 1 then 'gold' when 2 then 'silver' else 'bronze' end,
         'all', rank, points
  from (
    select e.user_id, sum(e.points)::int as points,
           row_number() over (order by sum(e.points) desc, e.user_id) as rank
    from public.point_events e
    join public.subjects s on s.id = e.subject_id and s.slug = 'math'
    group by e.user_id
    having sum(e.points) > 0
  ) ranked
  where rank <= 3
    and points >= case rank when 1 then 1000 when 2 then 600 else 400 end
  on conflict (user_id, medal, period_key) do nothing;
  get diagnostics v_inserted = row_count;
  v_total_inserted := v_total_inserted + v_inserted;

  -- Nobel prize: all-time physics points. Minimums: 1000 / 600 / 400.
  insert into public.medal_awards (user_id, medal, tier, period_key, rank, points)
  select user_id, 'nobel',
         case rank when 1 then 'gold' when 2 then 'silver' else 'bronze' end,
         'all', rank, points
  from (
    select e.user_id, sum(e.points)::int as points,
           row_number() over (order by sum(e.points) desc, e.user_id) as rank
    from public.point_events e
    join public.subjects s on s.id = e.subject_id and s.slug = 'physics'
    group by e.user_id
    having sum(e.points) > 0
  ) ranked
  where rank <= 3
    and points >= case rank when 1 then 1000 when 2 then 600 else 400 end
  on conflict (user_id, medal, period_key) do nothing;
  get diagnostics v_inserted = row_count;
  v_total_inserted := v_total_inserted + v_inserted;

  -- Abel prize: lifetime total thresholds, every reached tier is kept.
  insert into public.medal_awards (user_id, medal, tier, period_key, rank, points)
  select up.user_id, 'abel', t.tier, 'all-' || t.tier, null, up.total_points
  from public.user_points up
  cross join (values ('bronze', 5000), ('silver', 15000), ('gold', 40000)) as t(tier, threshold)
  where up.total_points >= t.threshold
  on conflict (user_id, medal, period_key) do nothing;
  get diagnostics v_inserted = row_count;
  v_total_inserted := v_total_inserted + v_inserted;

  return jsonb_build_object('awarded', v_total_inserted);
end;
$$;

revoke all on function public.finalize_medals() from public, anon;
grant execute on function public.finalize_medals() to authenticated;
