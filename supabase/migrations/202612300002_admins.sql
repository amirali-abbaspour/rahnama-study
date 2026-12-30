-- Administrator allowlist. Admin access is decided server-side by the
-- signed-in user's verified email, never by frontend code.
create table if not exists public.admin_emails (
  email text primary key,
  display_name text,
  created_at timestamptz not null default now()
);

alter table public.admin_emails enable row level security;
-- No policies: the table is not readable or writable from the browser.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_emails a
    join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

insert into public.admin_emails (email, display_name) values
  ('amirali.102985@gmail.com', 'امیرعلی عباسپور'),
  ('hosmaralisey@gmail.com', 'علیرضا ماریانی')
on conflict (email) do nothing;
