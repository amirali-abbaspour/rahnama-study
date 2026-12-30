-- Rahnama: stable five-digit topic codes and exam expiry into the question bank.
-- Topic codes start at 10000. Existing topics are numbered deterministically
-- by subject (physics, then math, then any future subject), chapter order and
-- topic order. New topics receive the next unused code from a sequence, so
-- codes are never reused. Idempotent.

-- ---------------------------------------------------------------------------
-- A. Topic codes
-- ---------------------------------------------------------------------------
alter table public.topics
  add column if not exists code int;

create sequence if not exists public.topic_code_seq
  as integer
  start with 10000
  increment by 1
  no cycle;

-- Assign codes to topics that do not have one yet. On the first run this is
-- every topic (10000, 10001, ... in curriculum order); on later runs only
-- newly added topics are numbered, after the current maximum.
do $$
declare
  v_start int;
begin
  select greatest(coalesce(max(code), 9999), 9999) into v_start
  from public.topics;

  with ordered as (
    select
      t.id,
      row_number() over (
        order by
          case s.slug when 'physics' then 0 when 'math' then 1 else 2 end,
          s.name,
          c.order_index,
          t.order_index,
          t.id
      ) as rn
    from public.topics t
    join public.chapters c on c.id = t.chapter_id
    join public.subjects s on s.id = c.subject_id
    where t.code is null
  )
  update public.topics t
  set code = v_start + ordered.rn
  from ordered
  where ordered.id = t.id;

  -- Keep the sequence ahead of every assigned code.
  perform setval(
    'public.topic_code_seq',
    greatest(coalesce((select max(code) from public.topics), 9999), 9999),
    true
  );
end $$;

create unique index if not exists idx_topics_code_unique
  on public.topics(code);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.topics'::regclass
      and conname = 'topics_code_min_check'
  ) then
    alter table public.topics
      add constraint topics_code_min_check check (code >= 10000);
  end if;
end $$;

alter table public.topics
  alter column code set not null;

create or replace function public.assign_topic_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code int;
begin
  if new.code is null then
    loop
      v_code := nextval('public.topic_code_seq');
      exit when not exists (select 1 from public.topics where code = v_code);
    end loop;
    new.code := v_code;
  end if;
  return new;
end;
$$;

revoke all on function public.assign_topic_code() from public, anon, authenticated;

drop trigger if exists topics_assign_code on public.topics;
create trigger topics_assign_code
  before insert on public.topics
  for each row execute function public.assign_topic_code();

-- Topics are already readable by authenticated users (init migration), so the
-- admin panel can list codes straight from public.topics.

-- ---------------------------------------------------------------------------
-- B. Exam question topic mapping + exam expiry columns
-- ---------------------------------------------------------------------------
alter table public.exam_questions
  add column if not exists topic_code int,
  add column if not exists topic_id uuid references public.topics(id) on delete set null;

create index if not exists idx_exam_questions_topic
  on public.exam_questions(topic_id);

alter table public.exams
  add column if not exists active_days int,
  add column if not exists active_until timestamptz,
  add column if not exists bank_transferred_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.exams'::regclass
      and conname = 'exams_active_days_check'
  ) then
    alter table public.exams
      add constraint exams_active_days_check
      check (active_days is null or active_days > 0);
  end if;
end $$;

-- Resolve any stored codes to topics (also covers re-runs after topics grow).
update public.exam_questions eq
set topic_id = t.id
from public.topics t
where eq.topic_id is null
  and eq.topic_code is not null
  and t.code = eq.topic_code;

-- ---------------------------------------------------------------------------
-- C. Transfer exam questions into the one-by-one question bank
-- ---------------------------------------------------------------------------
create or replace function public.transfer_exam_questions_to_bank(p_exam_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exam public.exams%rowtype;
  v_inserted int := 0;
begin
  select * into v_exam
  from public.exams
  where id = p_exam_id
  for update;

  if not found or v_exam.kind <> 'structured' then
    return 0;
  end if;
  if v_exam.bank_transferred_at is not null then
    return 0;
  end if;

  insert into public.questions (
    subject_id, topic_id, statement, options, correct_index, is_active, created_by
  )
  select
    c.subject_id,
    eq.topic_id,
    eq.statement,
    eq.options,
    eq.correct_index,
    true,
    v_exam.created_by
  from public.exam_questions eq
  join public.topics t on t.id = eq.topic_id
  join public.chapters c on c.id = t.chapter_id
  where eq.exam_id = p_exam_id
    and eq.topic_id is not null;
  get diagnostics v_inserted = row_count;

  update public.exams
  set bank_transferred_at = now(),
      is_active = false,
      updated_at = now()
  where id = p_exam_id;

  return v_inserted;
end;
$$;

revoke all on function public.transfer_exam_questions_to_bank(uuid)
  from public, anon, authenticated;

-- Called opportunistically by the app; transfers every structured exam whose
-- active window has ended and that has not been transferred yet.
create or replace function public.transfer_expired_exams()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exam_id uuid;
  v_exams int := 0;
  v_questions int := 0;
  v_moved int;
begin
  if auth.uid() is null then
    raise exception 'احراز هویت لازم است.' using errcode = '28000';
  end if;

  for v_exam_id in
    select id
    from public.exams
    where kind = 'structured'
      and active_until is not null
      and active_until < now()
      and bank_transferred_at is null
    order by active_until
  loop
    v_moved := public.transfer_exam_questions_to_bank(v_exam_id);
    v_exams := v_exams + 1;
    v_questions := v_questions + coalesce(v_moved, 0);
  end loop;

  return jsonb_build_object(
    'transferred_exams', v_exams,
    'transferred_questions', v_questions
  );
end;
$$;

revoke all on function public.transfer_expired_exams() from public, anon;
grant execute on function public.transfer_expired_exams() to authenticated;

-- Manual transfer from the admin panel, before the active window ends.
create or replace function public.transfer_exam_to_bank(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exam public.exams%rowtype;
  v_moved int;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'فقط مدیران می‌توانند سؤال‌ها را به بانک منتقل کنند.'
      using errcode = '42501';
  end if;

  select * into v_exam from public.exams where id = p_exam_id;
  if not found then
    raise exception 'آزمونک پیدا نشد.' using errcode = 'P0002';
  end if;
  if v_exam.kind <> 'structured' then
    raise exception 'فقط آزمونک‌های واردشده سؤال قابل انتقال دارند.'
      using errcode = '22023';
  end if;
  if v_exam.bank_transferred_at is not null then
    return jsonb_build_object('already_transferred', true, 'transferred_questions', 0);
  end if;

  v_moved := public.transfer_exam_questions_to_bank(p_exam_id);
  return jsonb_build_object(
    'already_transferred', false,
    'transferred_questions', coalesce(v_moved, 0)
  );
end;
$$;

revoke all on function public.transfer_exam_to_bank(uuid) from public, anon;
grant execute on function public.transfer_exam_to_bank(uuid) to authenticated;
