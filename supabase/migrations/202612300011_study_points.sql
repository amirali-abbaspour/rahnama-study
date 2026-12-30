-- Rahnama fixes: study points formula + Abel prize removal.
-- Study points per log = floor((study+practice minutes)/15) + floor(questions/3),
-- each part floored separately (5 questions = 1 point, 14 minutes = 0).
-- Existing study_log ledger rows are recalculated from study_logs and each
-- user's total is adjusted by the exact delta (not recomputed from the whole
-- ledger), so rerunning this migration is a no-op: the second run finds no
-- rows whose points differ from the formula and every delta is zero.
-- Achievements backend logic is kept as-is (only its UI section was removed).

-- ---------------------------------------------------------------------------
-- A. Recalculate existing study-log points and adjust totals by delta
-- ---------------------------------------------------------------------------
create temporary table tmp_study_point_deltas on commit drop as
select e.user_id,
       sum((((l.study_minutes + l.practice_minutes) / 15) + (l.question_count / 3)) - e.points)::int as delta
from public.point_events e
join public.study_logs l on l.id = e.ref_id
where e.source = 'study_log'
group by e.user_id
having sum((((l.study_minutes + l.practice_minutes) / 15) + (l.question_count / 3)) - e.points) <> 0;

update public.point_events e
set points = ((l.study_minutes + l.practice_minutes) / 15) + (l.question_count / 3)
from public.study_logs l
where e.source = 'study_log'
  and l.id = e.ref_id
  and e.points <> ((l.study_minutes + l.practice_minutes) / 15) + (l.question_count / 3);

-- Study logs that never got a ledger row (or earned 0 under the new formula
-- and were skipped) get one only when the formula gives points.
insert into public.point_events (user_id, points, source, subject_id, topic_id, ref_id, created_at)
select l.user_id,
       ((l.study_minutes + l.practice_minutes) / 15) + (l.question_count / 3),
       'study_log', c.subject_id, l.topic_id, l.id, l.created_at
from public.study_logs l
join public.topics t on t.id = l.topic_id
join public.chapters c on c.id = t.chapter_id
where ((l.study_minutes + l.practice_minutes) / 15) + (l.question_count / 3) > 0
on conflict (ref_id) where source = 'study_log' and ref_id is not null do nothing;

update public.user_points up
set total_points = greatest(up.total_points + d.delta, 0)
from tmp_study_point_deltas d
where up.user_id = d.user_id;

-- ---------------------------------------------------------------------------
-- B. log_study with the new points formula (otherwise Ebbinghaus behaviour:
--    streaks, achievements and the topic-review hook are unchanged)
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
  v_points_added integer := ((p_study_minutes + p_practice_minutes) / 15) + (p_question_count / 3);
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

  if v_points_added > 0 then
    insert into public.point_events (user_id, points, source, subject_id, topic_id, ref_id)
    values (v_user_id, v_points_added, 'study_log', v_subject_id, p_topic_id, v_log_id);
  end if;

  insert into public.topic_progress (user_id, topic_id, status, completed_at)
  values (v_user_id, p_topic_id, 'in_progress', null)
  on conflict (user_id, topic_id) do nothing;

  -- Ebbinghaus: actual study/practice time starts or advances the topic's
  -- review schedule. Question-count-only logs do not move it.
  if p_study_minutes + p_practice_minutes > 0 then
    perform public.schedule_topic_review(v_user_id, p_topic_id);
  end if;

  insert into public.user_points (user_id, total_points, current_streak, longest_streak, last_log_date)
  values (v_user_id, v_points_added, 1, 1, v_today)
  on conflict (user_id) do update set
    total_points = public.user_points.total_points + v_points_added,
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
-- C. Abel prize removed: delete existing awards, finalize without it
-- ---------------------------------------------------------------------------
delete from public.medal_awards where medal = 'abel';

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


  return jsonb_build_object('awarded', v_total_inserted);
end;
$$;

revoke all on function public.finalize_medals() from public, anon;
grant execute on function public.finalize_medals() to authenticated;
