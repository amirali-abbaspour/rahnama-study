-- Rahnama Phase 6: team league + study-chain milestone rewards.
-- Idempotent: safe to run more than once. Existing data is preserved.
-- Teams are only reachable through security-definer RPCs, so invite codes
-- are never readable by other users. Chain rewards are verified server-side
-- from study_logs (Asia/Tehran dates) and paid through award_points().

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 40),
  invite_code text not null unique check (invite_code ~ '^[A-Z0-9]{6}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- One team per user (primary key on user_id); capacity (4) is enforced in RPCs.
create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid primary key references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now()
);

create index if not exists idx_team_members_team on public.team_members(team_id);

create table if not exists public.chain_rewards (
  user_id uuid not null references auth.users(id) on delete cascade,
  milestone int not null check (milestone in (7, 14, 30, 60, 100)),
  claimed_at timestamptz not null default now(),
  primary key (user_id, milestone)
);

-- No direct browser access to teams/members: every read/write goes through
-- the RPCs below, which only ever expose the caller's own invite code.
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
revoke all on public.teams from public, anon, authenticated;
revoke all on public.team_members from public, anon, authenticated;

alter table public.chain_rewards enable row level security;
drop policy if exists "users read own chain rewards" on public.chain_rewards;
create policy "users read own chain rewards" on public.chain_rewards
  for select to authenticated using (user_id = auth.uid());
grant select on public.chain_rewards to authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable from the browser)
-- ---------------------------------------------------------------------------

-- Saturday-start week (Asia/Tehran), same convention as the leaderboard.
create or replace function public.current_week_start()
returns date
language sql
stable
set search_path = public
as $$
  select ((now() at time zone 'Asia/Tehran')::date)
         - ((extract(dow from (now() at time zone 'Asia/Tehran')::date)::int + 1) % 7);
$$;

revoke all on function public.current_week_start() from public, anon, authenticated;

-- Current study chain: consecutive logged days ending today (or yesterday
-- while today is still pending). One single missed day inside the run is
-- forgiven (the "freeze"); it does not count toward the length, and two
-- missed days in a row break the chain. If neither today nor yesterday is
-- logged but the day before is, the freeze covers yesterday.
create or replace function public.current_chain(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Tehran')::date;
  v_cursor date;
  v_streak int := 0;
  v_freeze_used boolean := false;
  v_freeze_date date := null;
  v_today_logged boolean;
begin
  select exists (
    select 1 from public.study_logs
    where user_id = p_user_id and log_date = v_today
  ) into v_today_logged;

  if v_today_logged then
    v_cursor := v_today;
  elsif exists (select 1 from public.study_logs where user_id = p_user_id and log_date = v_today - 1) then
    v_cursor := v_today - 1;
  elsif exists (select 1 from public.study_logs where user_id = p_user_id and log_date = v_today - 2) then
    -- Yesterday is the one forgiven missed day; today is still pending.
    v_cursor := v_today - 2;
    v_freeze_used := true;
    v_freeze_date := v_today - 1;
  else
    return jsonb_build_object(
      'streak', 0, 'freeze_used', false, 'freeze_date', null,
      'today_logged', false
    );
  end if;

  loop
    if exists (select 1 from public.study_logs where user_id = p_user_id and log_date = v_cursor) then
      v_streak := v_streak + 1;
      v_cursor := v_cursor - 1;
    elsif not v_freeze_used
      and exists (select 1 from public.study_logs where user_id = p_user_id and log_date = v_cursor - 1) then
      v_freeze_used := true;
      v_freeze_date := v_cursor;
      v_cursor := v_cursor - 1;
    else
      exit;
    end if;
  end loop;

  return jsonb_build_object(
    'streak', v_streak,
    'freeze_used', v_freeze_used,
    'freeze_date', v_freeze_date,
    'today_logged', v_today_logged
  );
end;
$$;

revoke all on function public.current_chain(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Teams
-- ---------------------------------------------------------------------------
create or replace function public.create_team(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_code text;
  v_team_id uuid;
  v_attempt int := 0;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 40 then
    raise exception 'نام تیم باید بین ۲ تا ۴۰ نویسه باشد.' using errcode = '22023';
  end if;
  if exists (select 1 from public.team_members where user_id = v_user_id) then
    raise exception 'تو همین حالا عضو یک تیم هستی؛ اول از تیم فعلی خارج شو.' using errcode = '23505';
  end if;

  loop
    v_attempt := v_attempt + 1;
    select string_agg(
             substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
                    1 + floor(random() * 32)::int, 1), '')
    into v_code
    from generate_series(1, 6);
    begin
      insert into public.teams (name, invite_code, created_by)
      values (v_name, v_code, v_user_id)
      returning id into v_team_id;
      exit;
    exception when unique_violation then
      if v_attempt >= 20 then
        raise exception 'ساخت کد دعوت انجام نشد؛ دوباره امتحان کن.';
      end if;
    end;
  end loop;

  insert into public.team_members (team_id, user_id) values (v_team_id, v_user_id);
  return public.get_my_team();
end;
$$;

revoke all on function public.create_team(text) from public, anon;
grant execute on function public.create_team(text) to authenticated;

create or replace function public.join_team(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(nullif(trim(coalesce(p_code, '')), ''));
  v_team_id uuid;
  v_count int;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if v_code is null then
    raise exception 'کد دعوت را وارد کن.' using errcode = '22023';
  end if;
  if exists (select 1 from public.team_members where user_id = v_user_id) then
    raise exception 'تو همین حالا عضو یک تیم هستی؛ اول از تیم فعلی خارج شو.' using errcode = '23505';
  end if;

  select id into v_team_id from public.teams where invite_code = v_code for update;
  if v_team_id is null then
    raise exception 'تیمی با این کد دعوت پیدا نشد.' using errcode = 'P0002';
  end if;

  select count(*) into v_count from public.team_members where team_id = v_team_id;
  if v_count >= 4 then
    raise exception 'این تیم پر است؛ هر تیم حداکثر ۴ عضو دارد.' using errcode = '23514';
  end if;

  insert into public.team_members (team_id, user_id) values (v_team_id, v_user_id);
  return public.get_my_team();
end;
$$;

revoke all on function public.join_team(text) from public, anon;
grant execute on function public.join_team(text) to authenticated;

create or replace function public.leave_team()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_remaining int;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;

  delete from public.team_members
  where user_id = v_user_id
  returning team_id into v_team_id;
  if v_team_id is null then
    raise exception 'عضو هیچ تیمی نیستی.' using errcode = 'P0002';
  end if;

  select count(*) into v_remaining from public.team_members where team_id = v_team_id;
  if v_remaining = 0 then
    delete from public.teams where id = v_team_id;
  end if;

  return jsonb_build_object('left', true, 'team_deleted', v_remaining = 0);
end;
$$;

revoke all on function public.leave_team() from public, anon;
grant execute on function public.leave_team() to authenticated;

-- The caller's team with members and their weekly/total points, or null.
create or replace function public.get_my_team()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_week_start date := public.current_week_start();
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;

  select jsonb_build_object(
    'id', t.id,
    'name', t.name,
    'invite_code', t.invite_code,
    'created_by', t.created_by,
    'is_creator', t.created_by = v_user_id,
    'member_count', (select count(*)::int from public.team_members m where m.team_id = t.id),
    'max_members', 4,
    'members', coalesce((
      select jsonb_agg(member order by member_weekly desc, member_name)
      from (
        select jsonb_build_object(
                 'user_id', m.user_id,
                 'display_name', coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما'),
                 'avatar_id', p.avatar_id,
                 'weekly_points', coalesce((
                   select sum(e.points)::int from public.point_events e
                   where e.user_id = m.user_id
                     and (e.created_at at time zone 'Asia/Tehran')::date >= v_week_start
                 ), 0),
                 'total_points', coalesce(up.total_points, 0),
                 'is_me', m.user_id = v_user_id
               ) as member,
               coalesce((
                 select sum(e.points)::int from public.point_events e
                 where e.user_id = m.user_id
                   and (e.created_at at time zone 'Asia/Tehran')::date >= v_week_start
               ), 0) as member_weekly,
               coalesce(nullif(trim(p.display_name), ''), 'کاربر رهنما') as member_name
        from public.team_members m
        left join public.profiles p on p.id = m.user_id
        left join public.user_points up on up.user_id = m.user_id
        where m.team_id = t.id
      ) members
    ), '[]'::jsonb)
  )
  into v_result
  from public.teams t
  join public.team_members mine on mine.team_id = t.id and mine.user_id = v_user_id;

  return v_result; -- null when the caller has no team
end;
$$;

revoke all on function public.get_my_team() from public, anon;
grant execute on function public.get_my_team() to authenticated;

-- Team standings: weekly = sum of members' ledger points since Saturday
-- (Asia/Tehran); all = sum of members' stored totals. Top 20.
create or replace function public.get_team_leaderboard(p_period text)
returns table (team_id uuid, name text, member_count int, points int, is_my_team boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_week_start date := public.current_week_start();
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  if p_period not in ('weekly', 'all') then
    raise exception 'بازهٔ لیگ تیمی معتبر نیست.' using errcode = '22023';
  end if;

  return query
  select t.id,
         t.name,
         count(m.user_id)::int,
         coalesce(sum(case
           when p_period = 'all' then coalesce(up.total_points, 0)
           else coalesce((
             select sum(e.points)::int from public.point_events e
             where e.user_id = m.user_id
               and (e.created_at at time zone 'Asia/Tehran')::date >= v_week_start
           ), 0)
         end), 0)::int,
         bool_or(m.user_id = v_user_id)
  from public.teams t
  join public.team_members m on m.team_id = t.id
  left join public.user_points up on up.user_id = m.user_id
  group by t.id, t.name, t.created_at
  order by 4 desc, t.created_at, t.id
  limit 20;
end;
$$;

revoke all on function public.get_team_leaderboard(text) from public, anon;
grant execute on function public.get_team_leaderboard(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Study chain rewards
-- ---------------------------------------------------------------------------
create or replace function public.get_chain_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_chain jsonb;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  v_chain := public.current_chain(v_user_id);
  return v_chain || jsonb_build_object(
    'claimed', coalesce((
      select jsonb_agg(milestone order by milestone)
      from public.chain_rewards where user_id = v_user_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_chain_status() from public, anon;
grant execute on function public.get_chain_status() to authenticated;

-- Claim a milestone reward once: 7->30, 14->70, 30->150, 60->350, 100->700.
create or replace function public.claim_chain_reward(p_milestone int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_points int;
  v_streak int;
  v_inserted int;
begin
  if v_user_id is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;
  v_points := case p_milestone
    when 7 then 30
    when 14 then 70
    when 30 then 150
    when 60 then 350
    when 100 then 700
    else null
  end;
  if v_points is null then
    raise exception 'این مرحلهٔ زنجیره معتبر نیست.' using errcode = '22023';
  end if;

  v_streak := (public.current_chain(v_user_id)->>'streak')::int;
  if v_streak < p_milestone then
    raise exception 'زنجیره‌ات هنوز به این مرحله نرسیده است.' using errcode = '23514';
  end if;

  insert into public.chain_rewards (user_id, milestone)
  values (v_user_id, p_milestone)
  on conflict (user_id, milestone) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    perform public.award_points(v_user_id, v_points, 'chain', null, null, null);
  end if;

  return jsonb_build_object(
    'milestone', p_milestone,
    'points_awarded', case when v_inserted = 1 then v_points else 0 end,
    'already_claimed', v_inserted = 0,
    'streak', v_streak
  );
end;
$$;

revoke all on function public.claim_chain_reward(int) from public, anon;
grant execute on function public.claim_chain_reward(int) to authenticated;
