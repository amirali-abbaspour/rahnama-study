-- Rahnama Phase 1: avatars, weekly goals, excluded topics, leaderboard.
-- Idempotent: safe to run more than once. Does not touch existing data.

-- Avatar selection on the profile.
alter table public.profiles add column if not exists avatar_id text;

-- Small personal goals assigned to weekdays. weekday: 0 = شنبه ... 6 = جمعه.
create table if not exists public.weekly_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  weekday int not null check (weekday between 0 and 6),
  title text not null check (char_length(trim(title)) between 1 and 140),
  is_done boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_weekly_goals_user_weekday
  on public.weekly_goals(user_id, weekday, created_at);

alter table public.weekly_goals enable row level security;

drop policy if exists "users manage own weekly goals" on public.weekly_goals;
create policy "users manage own weekly goals" on public.weekly_goals
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.weekly_goals to authenticated;

-- Topics a user marked as excluded from their exam syllabus (reversible).
create table if not exists public.excluded_topics (
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

alter table public.excluded_topics enable row level security;

drop policy if exists "users manage own excluded topics" on public.excluded_topics;
create policy "users manage own excluded topics" on public.excluded_topics
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, delete on public.excluded_topics to authenticated;

-- Leaderboard: only display name, avatar and points are exposed, to signed-in users.
create or replace function public.get_leaderboard()
returns table (display_name text, avatar_id text, total_points int)
language sql
security definer
set search_path = public
as $$
  select
    coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما') as display_name,
    p.avatar_id,
    coalesce(up.total_points, 0) as total_points
  from public.user_points up
  left join public.profiles p on p.id = up.user_id
  order by coalesce(up.total_points, 0) desc, up.user_id
  limit 50;
$$;

revoke all on function public.get_leaderboard() from public, anon;
grant execute on function public.get_leaderboard() to authenticated;
