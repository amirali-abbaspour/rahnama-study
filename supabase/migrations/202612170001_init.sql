-- Rahnama Study | Supabase schema
-- Run in Supabase SQL Editor or with `supabase db push`.
-- The curriculum is shared read-only; all personal records are private per auth.uid().

create extension if not exists pgcrypto;

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null check (slug in ('physics', 'math'))
);

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  order_index int not null check (order_index > 0),
  unique (subject_id, order_index)
);

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  title text not null,
  order_index int not null check (order_index > 0),
  unique (chapter_id, order_index)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  daily_goal text,
  dorm_group text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  log_date date not null default ((now() at time zone 'Asia/Tehran')::date),
  question_count int not null default 0 check (question_count between 0 and 10000),
  study_minutes int not null default 0 check (study_minutes between 0 and 1440),
  practice_minutes int not null default 0 check (practice_minutes between 0 and 1440),
  daily_goal text,
  created_at timestamptz not null default now(),
  check (question_count + study_minutes + practice_minutes > 0)
);

create table if not exists public.topic_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'done')),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id),
  check ((status = 'done' and completed_at is not null) or (status = 'in_progress' and completed_at is null))
);

create table if not exists public.user_points (
  user_id uuid primary key references auth.users(id) on delete cascade,
  total_points int not null default 0 check (total_points >= 0),
  current_streak int not null default 0 check (current_streak >= 0),
  longest_streak int not null default 0 check (longest_streak >= current_streak),
  last_log_date date
);

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  title text not null,
  description text not null,
  icon text not null default '✦'
);

create table if not exists public.user_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

create index if not exists idx_chapters_subject_order on public.chapters(subject_id, order_index);
create index if not exists idx_topics_chapter_order on public.topics(chapter_id, order_index);
create index if not exists idx_study_logs_user_date on public.study_logs(user_id, log_date desc);
create index if not exists idx_study_logs_user_topic on public.study_logs(user_id, topic_id, log_date desc);
create index if not exists idx_topic_progress_user_status on public.topic_progress(user_id, status);
create index if not exists idx_user_achievements_user on public.user_achievements(user_id);

-- Keep profile / points rows ready as soon as a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;

  insert into public.user_points (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Backfill users that existed before this migration.
insert into public.profiles (id, display_name)
select id, coalesce(raw_user_meta_data->>'display_name', split_part(email, '@', 1))
from auth.users
on conflict (id) do nothing;

insert into public.user_points (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- Touch updated_at whenever profile or topic state changes.
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists topic_progress_set_updated_at on public.topic_progress;
create trigger topic_progress_set_updated_at before update on public.topic_progress
for each row execute function public.set_updated_at();

-- Atomic study logging. A day is counted once in the streak, even with multiple logs.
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
  v_streak integer;
  v_points integer;
  v_points_added integer := 10;
  v_questions bigint;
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
  if not exists (select 1 from public.topics where id = p_topic_id) then
    raise exception 'مبحث انتخاب‌شده پیدا نشد.' using errcode = '23503';
  end if;

  insert into public.study_logs (user_id, topic_id, log_date, question_count, study_minutes, practice_minutes, daily_goal)
  values (v_user_id, p_topic_id, v_today, p_question_count, p_study_minutes, p_practice_minutes, nullif(trim(p_daily_goal), ''))
  returning id into v_log_id;

  -- A first study log moves the topic into 'in progress'; an already completed topic stays completed.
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
    on conflict do nothing;
    if found then
      update public.user_points
      set total_points = total_points + 50
      where user_id = v_user_id
      returning total_points into v_points;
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

-- Update one topic's state and award a subject-completion badge when all its topics are done.
create or replace function public.set_topic_status(p_topic_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_subject_slug text;
  v_total integer;
  v_done integer;
  v_completed_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if p_status is null or p_status not in ('done', 'in_progress') then
    raise exception 'وضعیت مبحث معتبر نیست.' using errcode = '22023';
  end if;

  select s.slug into v_subject_slug
  from public.topics t
  join public.chapters c on c.id = t.chapter_id
  join public.subjects s on s.id = c.subject_id
  where t.id = p_topic_id;
  if v_subject_slug is null then
    raise exception 'مبحث انتخاب‌شده پیدا نشد.' using errcode = '23503';
  end if;

  v_completed_at := case when p_status = 'done' then now() else null end;
  insert into public.topic_progress (user_id, topic_id, status, completed_at)
  values (v_user_id, p_topic_id, p_status, v_completed_at)
  on conflict (user_id, topic_id) do update set
    status = excluded.status,
    completed_at = excluded.completed_at;

  if p_status = 'done' then
    select count(*) into v_total
    from public.topics t
    join public.chapters c on c.id = t.chapter_id
    join public.subjects s on s.id = c.subject_id
    where s.slug = v_subject_slug;

    select count(*) into v_done
    from public.topic_progress tp
    join public.topics t on t.id = tp.topic_id
    join public.chapters c on c.id = t.chapter_id
    join public.subjects s on s.id = c.subject_id
    where tp.user_id = v_user_id and tp.status = 'done' and s.slug = v_subject_slug;

    if v_total > 0 and v_done = v_total then
      insert into public.user_achievements (user_id, achievement_id)
      select v_user_id, id from public.achievements
      where code = case when v_subject_slug = 'physics' then 'physics_done' else 'math_done' end
      on conflict do nothing;
    end if;
  end if;

  return jsonb_build_object('topic_id', p_topic_id, 'status', p_status, 'completed_at', v_completed_at);
end;
$$;

-- RLS: curriculum/achievement definitions are readable by authenticated students only.
alter table public.subjects enable row level security;
alter table public.chapters enable row level security;
alter table public.topics enable row level security;
alter table public.profiles enable row level security;
alter table public.study_logs enable row level security;
alter table public.topic_progress enable row level security;
alter table public.user_points enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;

drop policy if exists "authenticated users read subjects" on public.subjects;
create policy "authenticated users read subjects" on public.subjects for select to authenticated using (true);
drop policy if exists "authenticated users read chapters" on public.chapters;
create policy "authenticated users read chapters" on public.chapters for select to authenticated using (true);
drop policy if exists "authenticated users read topics" on public.topics;
create policy "authenticated users read topics" on public.topics for select to authenticated using (true);
drop policy if exists "authenticated users read achievements" on public.achievements;
create policy "authenticated users read achievements" on public.achievements for select to authenticated using (true);

drop policy if exists "users manage own profile" on public.profiles;
drop policy if exists "users read own profile" on public.profiles;
drop policy if exists "users insert own profile" on public.profiles;
drop policy if exists "users update own profile" on public.profiles;
create policy "users read own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "users insert own profile" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "users update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "users read own logs" on public.study_logs;
create policy "users read own logs" on public.study_logs for select to authenticated using (user_id = auth.uid());
-- Study logs are immutable from the browser; inserts are performed by log_study().
drop policy if exists "users insert own logs" on public.study_logs;
drop policy if exists "users update own logs" on public.study_logs;
drop policy if exists "users delete own logs" on public.study_logs;

drop policy if exists "users read own progress" on public.topic_progress;
create policy "users read own progress" on public.topic_progress for select to authenticated using (user_id = auth.uid());
-- Writes are intentionally performed via set_topic_status() to keep badge logic consistent.
drop policy if exists "users read own points" on public.user_points;
create policy "users read own points" on public.user_points for select to authenticated using (user_id = auth.uid());
drop policy if exists "users read own achievements" on public.user_achievements;
create policy "users read own achievements" on public.user_achievements for select to authenticated using (user_id = auth.uid());

-- Expose only the operations needed by the browser client.
grant usage on schema public to authenticated;
grant select on public.subjects, public.chapters, public.topics, public.achievements to authenticated;
grant select on public.study_logs to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.topic_progress, public.user_points, public.user_achievements to authenticated;
revoke all on function public.log_study(uuid, integer, integer, integer, text) from public, anon;
revoke all on function public.set_topic_status(uuid, text) from public, anon;
grant execute on function public.log_study(uuid, integer, integer, integer, text) to authenticated;
grant execute on function public.set_topic_status(uuid, text) to authenticated;

-- Seed is intentionally separated into supabase/seed.sql.

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
