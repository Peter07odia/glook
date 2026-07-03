begin;

alter table public.planned_outfits
  add column if not exists reveal_at timestamptz,
  add column if not exists notification_at timestamptz,
  add column if not exists tryon_input_fingerprint text,
  add column if not exists tryon_regeneration_requested_at timestamptz;

alter table public.widget_tryon_jobs
  add column if not exists reveal_at timestamptz,
  add column if not exists notification_due_at timestamptz,
  add column if not exists notification_sent_at timestamptz;

update public.planned_outfits
set reveal_at = date::timestamp at time zone timezone,
    notification_at = (date::timestamp + time '07:00') at time zone timezone,
    scheduled_generation_at = greatest(
      ((date - 1)::timestamp + time '22:30') at time zone timezone,
      now()
    )
where widget_tryon_enabled is true
  and date >= current_date
  and exists (
    select 1 from pg_timezone_names zone where zone.name = planned_outfits.timezone
  );

update public.widget_tryon_jobs job
set due_at = planned.scheduled_generation_at,
    reveal_at = planned.reveal_at,
    notification_due_at = planned.notification_at,
    updated_at = now()
from public.planned_outfits planned
where job.planned_outfit_id = planned.id
  and job.outfit_version = planned.outfit_version
  and job.status = 'scheduled';

create index if not exists widget_tryon_jobs_ready_notification_idx
  on public.widget_tryon_jobs(notification_due_at)
  where status = 'ready' and notification_sent_at is null;

create or replace function app_private.touch_planned_outfit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  new.reveal_at = timezone(new.timezone, new.date::timestamp);
  new.notification_at = timezone(new.timezone, new.date::timestamp + time '07:00');
  if new.widget_tryon_enabled is true then
    new.scheduled_generation_at = greatest(
      timezone(new.timezone, (new.date - 1)::timestamp + time '22:30'),
      now()
    );
  end if;
  if tg_op = 'UPDATE' and new.outfit_snapshot is distinct from old.outfit_snapshot then
    if (
      new.tryon_input_fingerprint is distinct from old.tryon_input_fingerprint
      or (new.tryon_input_fingerprint is null and old.tryon_input_fingerprint is null)
    ) then
      new.outfit_version = old.outfit_version + 1;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists planned_outfits_touch_before on public.planned_outfits;
create trigger planned_outfits_touch_before
  before insert or update on public.planned_outfits
  for each row
  execute function app_private.touch_planned_outfit();

create or replace function app_private.ensure_widget_tryon_job()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  core_outfit_changed_after_generation boolean := false;
  regeneration_requested boolean := false;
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

  if tg_op = 'UPDATE' and new.outfit_version <> old.outfit_version then
    select exists (
      select 1
      from public.widget_tryon_jobs
      where planned_outfit_id = new.id
        and outfit_version < new.outfit_version
        and status in ('processing', 'ready')
    ) into core_outfit_changed_after_generation;
  end if;

  if tg_op = 'UPDATE' then
    regeneration_requested := new.tryon_regeneration_requested_at is distinct from old.tryon_regeneration_requested_at;
  end if;

  if regeneration_requested then
    core_outfit_changed_after_generation := false;
  end if;

  insert into public.widget_tryon_jobs (
    planned_outfit_id,
    user_id,
    outfit_version,
    status,
    due_at,
    reveal_at,
    notification_due_at,
    notification_sent_at,
    error_code,
    error_message,
    updated_at
  ) values (
    new.id,
    new.user_id,
    new.outfit_version,
    case when core_outfit_changed_after_generation then 'needs_action' else 'scheduled' end,
    new.scheduled_generation_at,
    new.reveal_at,
    new.notification_at,
    null,
    case when core_outfit_changed_after_generation then 'OUTFIT_CHANGED_AFTER_GENERATION' else null end,
    case
      when core_outfit_changed_after_generation
        then 'The core outfit changed after try-on processing started. Request an updated try-on to use another credit.'
      else null
    end,
    now()
  )
  on conflict (planned_outfit_id, outfit_version)
  do update set
    due_at = excluded.due_at,
    reveal_at = excluded.reveal_at,
    notification_due_at = excluded.notification_due_at,
    notification_sent_at = case
      when public.widget_tryon_jobs.status = 'ready' then public.widget_tryon_jobs.notification_sent_at
      else null
    end,
    status = case
      when public.widget_tryon_jobs.status in ('scheduled', 'needs_action', 'failed')
        then excluded.status
      else public.widget_tryon_jobs.status
    end,
    error_code = case
      when public.widget_tryon_jobs.status in ('processing', 'ready')
        then public.widget_tryon_jobs.error_code
      else excluded.error_code
    end,
    error_message = case
      when public.widget_tryon_jobs.status in ('processing', 'ready')
        then public.widget_tryon_jobs.error_message
      else excluded.error_message
    end,
    updated_at = now();

  return new;
end;
$$;

commit;
