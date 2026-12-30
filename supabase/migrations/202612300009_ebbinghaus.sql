-- Rahnama: Ebbinghaus spaced repetition (مرور فاصله‌دار ابینگهاوس).
-- Review intervals are 1, 3, 7, 14 and 30 days (stages 0..4). A successful
-- scheduled review advances one stage; a failure resets to stage 0 and is due
-- again tomorrow. A successful stage-4 mistake review masters the mistake.
-- Topic reviews keep cycling every 30 days at stage 4 for maintenance.
-- Idempotent; existing data is preserved.
-- Requires migrations through 202612300008.

-- ---------------------------------------------------------------------------
-- A. Mistake notebook stages
-- ---------------------------------------------------------------------------
-- Only seed stages the first time the column appears. Re-running this file
-- must not move a fresh stage-0 mistake to stage 1.
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'mistake_notebook'
      and column_name = 'stage'
  ) then
    alter table public.mistake_notebook
      add column stage int not null default 0 check (stage between 0 and 4);
    -- Existing unresolved mistakes were scheduled under the old weekly rule;
    -- place them at the 3-day stage while keeping their current due date.
    update public.mistake_notebook
    set stage = 1
    where resolved_at is null;
    update public.mistake_notebook
    set stage = 4
    where resolved_at is not null;
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'mistake_notebook'
      and column_name = 'mastered_at'
  ) then
    alter table public.mistake_notebook
      add column mastered_at timestamptz;
    update public.mistake_notebook
    set mastered_at = resolved_at
    where resolved_at is not null;
  end if;
end $$;

alter table public.mistake_notebook
  alter column stage set default 0,
  alter column due_at set default (now() + interval '1 day');

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.mistake_notebook'::regclass
      and conname = 'mistake_notebook_stage_check'
  ) then
    alter table public.mistake_notebook
      add constraint mistake_notebook_stage_check check (stage between 0 and 4);
  end if;
end $$;

create index if not exists idx_mistake_notebook_user_stage_due
  on public.mistake_notebook(user_id, stage, due_at)
  where resolved_at is null;

-- Days represented by each stage. Stage 0 is tomorrow's first review; after
-- succeeding it, stage 1 is due in 3 days, and so on.
create or replace function public.ebbinghaus_interval_days(p_stage int)
returns int
language sql
immutable
set search_path = public
as $$
  select case least(greatest(coalesce(p_stage, 0), 0), 4)
    when 0 then 1
    when 1 then 3
    when 2 then 7
    when 3 then 14
    else 30
  end;
$$;

revoke all on function public.ebbinghaus_interval_days(int)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- B. Mistake helpers under the Ebbinghaus schedule
-- ---------------------------------------------------------------------------
-- A new or repeated wrong answer always restarts at stage 0, due tomorrow.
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
    insert into public.mistake_notebook (
      user_id, exam_question_id, source, stage, due_at, resolved_at, mastered_at
    )
    values (
      p_user_id, p_exam_question_id, p_source, 0,
      now() + interval '1 day', null, null
    )
    on conflict (user_id, exam_question_id) where exam_question_id is not null
    do update set
      source = excluded.source,
      wrong_count = public.mistake_notebook.wrong_count + 1,
      last_wrong_at = now(),
      stage = 0,
      due_at = now() + interval '1 day',
      resolved_at = null,
      mastered_at = null;
  else
    insert into public.mistake_notebook (
      user_id, question_id, source, stage, due_at, resolved_at, mastered_at
    )
    values (
      p_user_id, p_question_id, p_source, 0,
      now() + interval '1 day', null, null
    )
    on conflict (user_id, question_id) where question_id is not null
    do update set
      source = excluded.source,
      wrong_count = public.mistake_notebook.wrong_count + 1,
      last_wrong_at = now(),
      stage = 0,
      due_at = now() + interval '1 day',
      resolved_at = null,
      mastered_at = null;
  end if;
end;
$$;

revoke all on function public.record_mistake(uuid, uuid, uuid, text)
  from public, anon, authenticated;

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

-- Insert-only path used by exam finalize/backfill. It must not reset an
-- existing schedule or inflate wrong_count when called again.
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
    insert into public.mistake_notebook (
      user_id, exam_question_id, source, stage, due_at
    )
    values (
      p_user_id, p_exam_question_id, p_source, 0, now() + interval '1 day'
    )
    on conflict (user_id, exam_question_id) where exam_question_id is not null
    do nothing;
  else
    insert into public.mistake_notebook (
      user_id, question_id, source, stage, due_at
    )
    values (
      p_user_id, p_question_id, p_source, 0, now() + interval '1 day'
    )
    on conflict (user_id, question_id) where question_id is not null
    do nothing;
  end if;
end;
$$;

revoke all on function public.ensure_mistake(uuid, uuid, uuid, text)
  from public, anon, authenticated;

-- Immediate resolution is still used when an exam question is fixed in the
-- remedial phase. That counts as mastering it, preserving the old behaviour.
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
  set stage = 4,
      resolved_at = now(),
      mastered_at = now()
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

-- Advance one due mistake after a correct scheduled review. The +2 bonus is
-- paid for every successful scheduled review, including the mastering one.
-- Correct answers before the due time do not move the schedule.
create or replace function public.advance_due_mistake(
  p_user_id uuid,
  p_question_id uuid,
  p_exam_question_id uuid,
  p_subject_id uuid default null,
  p_topic_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mistake public.mistake_notebook%rowtype;
  v_ref_id uuid := coalesce(p_exam_question_id, p_question_id);
  v_next_stage int;
  v_next_due timestamptz;
  v_mastered boolean := false;
begin
  select * into v_mistake
  from public.mistake_notebook
  where user_id = p_user_id
    and ((p_exam_question_id is not null and exam_question_id = p_exam_question_id)
      or (p_exam_question_id is null and question_id = p_question_id))
  for update;

  if not found or v_mistake.resolved_at is not null or v_mistake.due_at > now() then
    return jsonb_build_object(
      'advanced', false,
      'bonus', 0,
      'resolved', false,
      'mastered', false,
      'stage', case when found then v_mistake.stage else null end,
      'next_due_at', case when found then v_mistake.due_at else null end,
      'interval_days', case
        when found then public.ebbinghaus_interval_days(v_mistake.stage)
        else null
      end
    );
  end if;

  if v_mistake.stage >= 4 then
    v_next_stage := 4;
    v_next_due := null;
    v_mastered := true;
    update public.mistake_notebook
    set stage = 4,
        resolved_at = now(),
        mastered_at = now()
    where id = v_mistake.id;
  else
    v_next_stage := v_mistake.stage + 1;
    v_next_due := now() + make_interval(
      days => public.ebbinghaus_interval_days(v_next_stage)
    );
    update public.mistake_notebook
    set stage = v_next_stage,
        due_at = v_next_due,
        resolved_at = null,
        mastered_at = null
    where id = v_mistake.id;
  end if;

  perform public.award_points(
    p_user_id, 2, 'mistake_fixed', p_subject_id, p_topic_id, v_ref_id
  );

  return jsonb_build_object(
    'advanced', true,
    'bonus', 2,
    'resolved', v_mastered,
    'mastered', v_mastered,
    'stage', v_next_stage,
    'next_due_at', v_next_due,
    'interval_days', case
      when v_mastered then null
      else public.ebbinghaus_interval_days(v_next_stage)
    end
  );
end;
$$;

revoke all on function public.advance_due_mistake(uuid, uuid, uuid, uuid, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- C. Topic review schedules
-- ---------------------------------------------------------------------------
create table if not exists public.topic_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  stage int not null default 0 check (stage between 0 and 4),
  due_at timestamptz not null default (now() + interval '1 day'),
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

create index if not exists idx_topic_reviews_user_due
  on public.topic_reviews(user_id, due_at);

alter table public.topic_reviews enable row level security;
drop policy if exists "users read own topic reviews" on public.topic_reviews;
create policy "users read own topic reviews" on public.topic_reviews
  for select to authenticated using (user_id = auth.uid());
grant select on public.topic_reviews to authenticated;

-- Seed schedules for topics already studied. The first review is one day
-- after the latest study date; older topics therefore become due immediately.
insert into public.topic_reviews (
  user_id, topic_id, stage, due_at, last_reviewed_at
)
select
  latest.user_id,
  latest.topic_id,
  0,
  ((latest.last_log_date + 1)::timestamp at time zone 'Asia/Tehran'),
  latest.last_created_at
from (
  select
    user_id,
    topic_id,
    max(log_date) as last_log_date,
    max(created_at) as last_created_at
  from public.study_logs
  where study_minutes + practice_minutes > 0
  group by user_id, topic_id
) latest
on conflict (user_id, topic_id) do nothing;

-- Internal schedule hook used by log_study. Studying before the due time is
-- useful, but does not advance the Ebbinghaus stage; studying on/after due
-- counts as the scheduled review and advances it.
create or replace function public.schedule_topic_review(
  p_user_id uuid,
  p_topic_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_review public.topic_reviews%rowtype;
  v_next_stage int;
begin
  insert into public.topic_reviews (
    user_id, topic_id, stage, due_at, last_reviewed_at
  )
  values (
    p_user_id, p_topic_id, 0, now() + interval '1 day', now()
  )
  on conflict (user_id, topic_id) do nothing;

  select * into v_review
  from public.topic_reviews
  where user_id = p_user_id and topic_id = p_topic_id
  for update;

  -- The row just inserted has last_reviewed_at ~= now and is not due, so it
  -- naturally stops here. Existing due rows advance exactly one stage.
  if v_review.due_at <= now() then
    v_next_stage := least(v_review.stage + 1, 4);
    update public.topic_reviews
    set stage = v_next_stage,
        due_at = now() + make_interval(
          days => public.ebbinghaus_interval_days(v_next_stage)
        ),
        last_reviewed_at = now(),
        updated_at = now()
    where user_id = p_user_id and topic_id = p_topic_id;
  end if;
end;
$$;

revoke all on function public.schedule_topic_review(uuid, uuid)
  from public, anon, authenticated;

create or replace function public.get_due_reviews()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_reviews jsonb;
  v_due_count int;
  v_total int;
  v_next_due timestamptz;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;

  select coalesce(jsonb_agg(item order by item_due), '[]'::jsonb)
  into v_reviews
  from (
    select
      r.due_at as item_due,
      jsonb_build_object(
        'topic_id', r.topic_id,
        'topic_title', t.title,
        'chapter_id', c.id,
        'chapter_title', c.title,
        'subject_id', s.id,
        'subject_name', s.name,
        'stage', r.stage,
        'interval_days', public.ebbinghaus_interval_days(r.stage),
        'due_at', r.due_at,
        'last_reviewed_at', r.last_reviewed_at
      ) as item
    from public.topic_reviews r
    join public.topics t on t.id = r.topic_id
    join public.chapters c on c.id = t.chapter_id
    join public.subjects s on s.id = c.subject_id
    where r.user_id = v_user_id
      and r.due_at <= now()
  ) due;

  v_due_count := jsonb_array_length(v_reviews);

  select count(*)::int, min(due_at) into v_total, v_next_due
  from public.topic_reviews
  where user_id = v_user_id;

  return jsonb_build_object(
    'due_count', v_due_count,
    'total_scheduled', v_total,
    'next_due_at', v_next_due,
    'reviews', v_reviews
  );
end;
$$;

revoke all on function public.get_due_reviews() from public, anon;
grant execute on function public.get_due_reviews() to authenticated;

-- Self-reported recall from smart review. Only a due review can move; an
-- early tap is reported back unchanged instead of shortening the schedule.
create or replace function public.complete_topic_review(
  p_topic_id uuid,
  p_recalled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_review public.topic_reviews%rowtype;
  v_next_stage int;
  v_next_due timestamptz;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if p_recalled is null then
    raise exception 'نتیجهٔ مرور مشخص نیست.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.topics where id = p_topic_id) then
    raise exception 'مبحث انتخاب‌شده پیدا نشد.' using errcode = '23503';
  end if;

  insert into public.topic_reviews (
    user_id, topic_id, stage, due_at, last_reviewed_at
  )
  values (v_user_id, p_topic_id, 0, now(), null)
  on conflict (user_id, topic_id) do nothing;

  select * into v_review
  from public.topic_reviews
  where user_id = v_user_id and topic_id = p_topic_id
  for update;

  if v_review.due_at > now() then
    return jsonb_build_object(
      'advanced', false,
      'reset', false,
      'stage', v_review.stage,
      'interval_days', public.ebbinghaus_interval_days(v_review.stage),
      'due_at', v_review.due_at,
      'next_due_at', v_review.due_at,
      'last_reviewed_at', v_review.last_reviewed_at
    );
  end if;

  if p_recalled then
    v_next_stage := least(v_review.stage + 1, 4);
  else
    v_next_stage := 0;
  end if;
  v_next_due := now() + make_interval(
    days => public.ebbinghaus_interval_days(v_next_stage)
  );

  update public.topic_reviews
  set stage = v_next_stage,
      due_at = v_next_due,
      last_reviewed_at = now(),
      updated_at = now()
  where user_id = v_user_id and topic_id = p_topic_id;

  return jsonb_build_object(
    'advanced', p_recalled,
    'reset', not p_recalled,
    'stage', v_next_stage,
    'interval_days', public.ebbinghaus_interval_days(v_next_stage),
    'due_at', v_next_due,
    'next_due_at', v_next_due,
    'last_reviewed_at', now()
  );
end;
$$;

revoke all on function public.complete_topic_review(uuid, boolean)
  from public, anon;
grant execute on function public.complete_topic_review(uuid, boolean)
  to authenticated;

-- ---------------------------------------------------------------------------
-- D. log_study with the topic-review hook (otherwise Phase 2 behaviour)
-- ---------------------------------------------------------------------------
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

  -- Ebbinghaus: actual study/practice time starts or advances the topic's
  -- review schedule. Question-count-only logs do not move it.
  if p_study_minutes + p_practice_minutes > 0 then
    perform public.schedule_topic_review(v_user_id, p_topic_id);
  end if;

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
-- E. Due mistakes with stage metadata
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
  v_mastered_count int;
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
             'stage', m.stage,
             'interval_days', public.ebbinghaus_interval_days(m.stage),
             'last_wrong_at', m.last_wrong_at,
             'due_at', m.due_at,
             'mastered_at', m.mastered_at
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
             'stage', m.stage,
             'interval_days', public.ebbinghaus_interval_days(m.stage),
             'last_wrong_at', m.last_wrong_at,
             'due_at', m.due_at,
             'mastered_at', m.mastered_at
           ) as item
    from public.mistake_notebook m
    join public.exam_questions eq on eq.id = m.exam_question_id
    join public.exams e on e.id = eq.exam_id
    where m.user_id = v_user_id
      and m.resolved_at is null
      and m.due_at <= now()
  ) due;

  v_due_count := jsonb_array_length(v_questions);

  select
    count(*) filter (where resolved_at is null)::int,
    count(*) filter (where mastered_at is not null)::int,
    min(due_at) filter (where resolved_at is null)
  into v_total, v_mastered_count, v_next_due
  from public.mistake_notebook
  where user_id = v_user_id;

  return jsonb_build_object(
    'due_count', v_due_count,
    'total_unresolved', coalesce(v_total, 0),
    'mastered_count', coalesce(v_mastered_count, 0),
    'next_due_at', v_next_due,
    'questions', v_questions
  );
end;
$$;

revoke all on function public.get_due_mistakes() from public, anon;
grant execute on function public.get_due_mistakes() to authenticated;

-- ---------------------------------------------------------------------------
-- F. Answering questions under the schedule
-- ---------------------------------------------------------------------------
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
  v_review jsonb := jsonb_build_object(
    'advanced', false, 'bonus', 0, 'resolved', false, 'mastered', false
  );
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

    v_review := public.advance_due_mistake(
      v_user_id, p_question_id, null, v_question.subject_id, v_question.topic_id
    );
  else
    perform public.record_mistake(v_user_id, p_question_id, 'question');
  end if;

  return jsonb_build_object(
    'correct', v_correct,
    'correct_index', v_question.correct_index,
    'points_awarded', v_awarded + coalesce((v_review ->> 'bonus')::int, 0),
    'base_points', v_awarded,
    'mistake_bonus', coalesce((v_review ->> 'bonus')::int, 0),
    'mistake_resolved', coalesce((v_review ->> 'resolved')::boolean, false),
    'mistake_mastered', coalesce((v_review ->> 'mastered')::boolean, false),
    'mistake_advanced', coalesce((v_review ->> 'advanced')::boolean, false),
    'mistake_stage', case
      when v_correct then (v_review ->> 'stage')::int
      else 0
    end,
    'mistake_next_due_at', case
      when v_correct then v_review -> 'next_due_at'
      else to_jsonb(now() + interval '1 day')
    end,
    'mistake_interval_days', case
      when v_correct then (v_review ->> 'interval_days')::int
      else 1
    end,
    'mistake_recorded', not v_correct
  );
end;
$$;

revoke all on function public.submit_answer(uuid, int) from public, anon;
grant execute on function public.submit_answer(uuid, int) to authenticated;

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
  v_review jsonb := jsonb_build_object(
    'advanced', false, 'bonus', 0, 'resolved', false, 'mastered', false
  );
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
    v_review := public.advance_due_mistake(v_user_id, null, p_id, null, null);
  else
    perform public.record_mistake(v_user_id, null, p_id, 'exam');
  end if;

  return jsonb_build_object(
    'kind', 'exam',
    'correct', v_correct,
    'correct_index', v_question.correct_index,
    'solution', v_question.solution,
    'points_awarded', coalesce((v_review ->> 'bonus')::int, 0),
    'base_points', 0,
    'mistake_bonus', coalesce((v_review ->> 'bonus')::int, 0),
    'mistake_resolved', coalesce((v_review ->> 'resolved')::boolean, false),
    'mistake_mastered', coalesce((v_review ->> 'mastered')::boolean, false),
    'mistake_advanced', coalesce((v_review ->> 'advanced')::boolean, false),
    'mistake_stage', case
      when v_correct then (v_review ->> 'stage')::int
      else 0
    end,
    'mistake_next_due_at', case
      when v_correct then v_review -> 'next_due_at'
      else to_jsonb(now() + interval '1 day')
    end,
    'mistake_interval_days', case
      when v_correct then (v_review ->> 'interval_days')::int
      else 1
    end,
    'mistake_recorded', not v_correct
  );
end;
$$;

revoke all on function public.submit_mistake_answer(text, uuid, int) from public, anon;
grant execute on function public.submit_mistake_answer(text, uuid, int) to authenticated;
