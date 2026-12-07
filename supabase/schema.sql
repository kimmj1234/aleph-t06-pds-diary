-- Plan-Do-See 다이어리 스키마 (v2). 계약 문서: contracts/pds-schema-v2.json
-- 로그인이 없는 과제이므로 anon이 읽고 쓴다. 대신 물리 삭제는 아무 테이블에도 허용하지 않고,
-- 수정 이력과 완료 기록은 트리거/함수만 쓸 수 있다.

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null,
  improvement text not null check (char_length(btrim(improvement)) between 1 and 300),
  metrics jsonb not null check (pg_column_size(metrics) < 4000),
  created_at timestamptz not null default now()
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  period_start date not null,
  period_end date not null,
  priority smallint not null check (priority between 1 and 3),
  success_criteria text not null check (char_length(btrim(success_criteria)) between 1 and 1000),
  estimated_minutes integer not null check (estimated_minutes between 0 and 100000),
  source_review_id uuid references public.reviews (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start)
);

alter table public.reviews add foreign key (plan_id) references public.plans (id);

create table public.plan_revisions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id),
  revision integer not null,
  snapshot jsonb not null,
  recorded_at timestamptz not null default now(),
  unique (plan_id, revision)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  due_date date,
  priority smallint not null check (priority between 1 and 3),
  tags text[] not null default '{}' check (cardinality(tags) <= 10 and char_length(array_to_string(tags, ',')) <= 300),
  estimated_minutes integer not null check (estimated_minutes between 0 and 100000),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.executions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  actual_minutes integer not null check (actual_minutes between 0 and 100000),
  blocker text check (char_length(blocker) <= 500),
  created_at timestamptz not null default now(),
  check (ended_at >= started_at)
);

create table public.completions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  idempotency_key uuid not null unique,
  completed_at timestamptz not null default now(),
  reverted_at timestamptz
);
-- 할 일 하나에 살아 있는 완료 기록은 한 건
create unique index completions_one_active on public.completions (task_id) where reverted_at is null;

create index on public.tasks (plan_id);
create index on public.executions (task_id);
create index on public.completions (task_id);
create index on public.reviews (plan_id);
create index on public.plans (source_review_id);

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger plans_touch before update on public.plans for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks for each row execute function public.touch_updated_at();

-- 계획을 만들거나 고칠 때마다 그 시점 내용을 누적한다. revision 1 = 최초 계획.
create function public.keep_plan_revision() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.plan_revisions (plan_id, revision, snapshot)
  select new.id, coalesce(max(revision), 0) + 1, to_jsonb(new)
  from public.plan_revisions where plan_id = new.id;
  return null;
end $$;
create trigger plans_revision after insert or update on public.plans for each row execute function public.keep_plan_revision();

create function public.complete_task(p_task_id uuid, p_key uuid) returns setof public.completions
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.tasks where id = p_task_id and deleted_at is null) then
    raise exception 'task not found';
  end if;
  insert into public.completions (task_id, idempotency_key) values (p_task_id, p_key) on conflict do nothing;
  return query select * from public.completions where task_id = p_task_id and reverted_at is null;
end $$;

create function public.reopen_task(p_task_id uuid) returns setof public.completions
language sql security definer set search_path = '' as $$
  update public.completions set reverted_at = now() where task_id = p_task_id and reverted_at is null returning *;
$$;

alter table public.plans enable row level security;
alter table public.plan_revisions enable row level security;
alter table public.tasks enable row level security;
alter table public.executions enable row level security;
alter table public.completions enable row level security;
alter table public.reviews enable row level security;

revoke all on public.plans, public.plan_revisions, public.tasks, public.executions, public.completions, public.reviews
  from anon, authenticated;
grant select on public.plans, public.plan_revisions, public.tasks, public.executions, public.completions, public.reviews to anon;
grant insert (title, period_start, period_end, priority, success_criteria, estimated_minutes, source_review_id) on public.plans to anon;
grant update (title, period_start, period_end, priority, success_criteria, estimated_minutes) on public.plans to anon;
grant insert (plan_id, title, due_date, priority, tags, estimated_minutes) on public.tasks to anon;
grant update (title, due_date, priority, tags, estimated_minutes, deleted_at) on public.tasks to anon;
grant insert (task_id, started_at, ended_at, actual_minutes, blocker) on public.executions to anon;
grant insert (plan_id, improvement, metrics) on public.reviews to anon;

create policy anon_read on public.plans for select to anon using (true);
create policy anon_read on public.plan_revisions for select to anon using (true);
create policy anon_read on public.tasks for select to anon using (true);
create policy anon_read on public.executions for select to anon using (true);
create policy anon_read on public.completions for select to anon using (true);
create policy anon_read on public.reviews for select to anon using (true);
create policy anon_add on public.plans for insert to anon with check (true);
create policy anon_edit on public.plans for update to anon using (true) with check (true);
create policy anon_add on public.tasks for insert to anon with check (true);
create policy anon_edit on public.tasks for update to anon using (true) with check (true);
create policy anon_add on public.executions for insert to anon with check (true);
create policy anon_add on public.reviews for insert to anon with check (true);

revoke execute on function public.keep_plan_revision(), public.touch_updated_at() from public, anon, authenticated;
revoke execute on function public.complete_task(uuid, uuid), public.reopen_task(uuid) from public, authenticated;
grant execute on function public.complete_task(uuid, uuid), public.reopen_task(uuid) to anon;
