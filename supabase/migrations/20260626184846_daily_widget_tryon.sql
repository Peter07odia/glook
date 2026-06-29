create extension if not exists pgcrypto;

create schema if not exists app_private;
revoke all on schema app_private from public;
revoke all on schema app_private from anon;
revoke all on schema app_private from authenticated;

create table if not exists public.planned_outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  timezone text not null default 'UTC',
  outfit_snapshot jsonb not null,
  outfit_version integer not null default 1,
  widget_tryon_enabled boolean not null default false,
  scheduled_generation_at timestamptz,
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint planned_outfits_user_date_unique unique (user_id, date),
  constraint planned_outfits_outfit_version_positive check (outfit_version > 0)
);

create table if not exists public.widget_tryon_jobs (
  id uuid primary key default gen_random_uuid(),
  planned_outfit_id uuid not null references public.planned_outfits(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  outfit_version integer not null,
  status text not null default 'scheduled',
  due_at timestamptz not null,
  tryon_result_id uuid references public.virtual_tryon_results(id) on delete set null,
  retry_count integer not null default 0,
  error_code text,
  error_message text,
  locked_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint widget_tryon_jobs_status_check check (
    status in ('scheduled', 'processing', 'ready', 'needs_action', 'failed')
  ),
  constraint widget_tryon_jobs_retry_count_check check (retry_count >= 0),
  constraint widget_tryon_jobs_version_unique unique (planned_outfit_id, outfit_version)
);

create table if not exists public.widget_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  token_hash text not null unique,
  platform text not null default 'ios',
  revoked_at timestamptz,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint widget_devices_platform_check check (platform in ('ios')),
  constraint widget_devices_user_device_unique unique (user_id, device_id)
);

create table if not exists public.user_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expo_push_token text not null,
  platform text not null default 'ios',
  device_id text,
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_push_tokens_platform_check check (platform in ('ios', 'android')),
  constraint user_push_tokens_user_token_unique unique (user_id, expo_push_token)
);

create index if not exists planned_outfits_user_date_idx
  on public.planned_outfits(user_id, date);

create index if not exists widget_tryon_jobs_due_idx
  on public.widget_tryon_jobs(status, due_at)
  where status = 'scheduled';

create index if not exists widget_tryon_jobs_user_status_idx
  on public.widget_tryon_jobs(user_id, status, due_at desc);

create index if not exists widget_devices_token_hash_idx
  on public.widget_devices(token_hash)
  where revoked_at is null;

create index if not exists user_push_tokens_user_enabled_idx
  on public.user_push_tokens(user_id, enabled)
  where enabled = true;

alter table public.planned_outfits enable row level security;
alter table public.widget_tryon_jobs enable row level security;
alter table public.widget_devices enable row level security;
alter table public.user_push_tokens enable row level security;

drop policy if exists "Users can read own planned outfits" on public.planned_outfits;
create policy "Users can read own planned outfits"
  on public.planned_outfits
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own planned outfits" on public.planned_outfits;
create policy "Users can insert own planned outfits"
  on public.planned_outfits
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own planned outfits" on public.planned_outfits;
create policy "Users can update own planned outfits"
  on public.planned_outfits
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own planned outfits" on public.planned_outfits;
create policy "Users can delete own planned outfits"
  on public.planned_outfits
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can read own widget try-on jobs" on public.widget_tryon_jobs;
create policy "Users can read own widget try-on jobs"
  on public.widget_tryon_jobs
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can read own widget devices" on public.widget_devices;
create policy "Users can read own widget devices"
  on public.widget_devices
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can read own push tokens" on public.user_push_tokens;
create policy "Users can read own push tokens"
  on public.user_push_tokens
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.planned_outfits to authenticated;
grant select on public.widget_tryon_jobs to authenticated;
grant select on public.widget_devices to authenticated;
grant select on public.user_push_tokens to authenticated;

create or replace function app_private.touch_planned_outfit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  if tg_op = 'UPDATE' and new.outfit_snapshot is distinct from old.outfit_snapshot then
    new.outfit_version = old.outfit_version + 1;
  end if;
  return new;
end;
$$;

create or replace function app_private.ensure_widget_tryon_job()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.widget_tryon_enabled is not true or new.scheduled_generation_at is null then
    update public.widget_tryon_jobs
      set status = 'needs_action',
          error_code = 'WIDGET_TRYON_DISABLED',
          error_message = 'Widget try-on is disabled for this planned outfit.',
          updated_at = now()
      where planned_outfit_id = new.id
        and status = 'scheduled';
    return new;
  end if;

  if exists (
    select 1
    from public.widget_tryon_jobs
    where planned_outfit_id = new.id
      and status in ('processing', 'ready')
  ) then
    return new;
  end if;

  insert into public.widget_tryon_jobs (
    planned_outfit_id,
    user_id,
    outfit_version,
    status,
    due_at,
    error_code,
    error_message,
    updated_at
  ) values (
    new.id,
    new.user_id,
    new.outfit_version,
    'scheduled',
    new.scheduled_generation_at,
    null,
    null,
    now()
  )
  on conflict (planned_outfit_id, outfit_version)
  do update set
    due_at = excluded.due_at,
    status = case
      when public.widget_tryon_jobs.status in ('scheduled', 'needs_action', 'failed') then 'scheduled'
      else public.widget_tryon_jobs.status
    end,
    error_code = null,
    error_message = null,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists planned_outfits_touch_before on public.planned_outfits;
create trigger planned_outfits_touch_before
  before update on public.planned_outfits
  for each row
  execute function app_private.touch_planned_outfit();

drop trigger if exists planned_outfits_widget_job_after on public.planned_outfits;
create trigger planned_outfits_widget_job_after
  after insert or update on public.planned_outfits
  for each row
  execute function app_private.ensure_widget_tryon_job();
