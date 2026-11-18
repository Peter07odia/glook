-- Daily Fit: remind people whose widget is installed when a planned day has
-- "Widget try-on" switched off, so the widget won't get a try-on for it.
-- Before this, an off switch produced no job and therefore no notification:
-- the widget just showed "needs action" in the morning.
begin;

create table if not exists public.widget_tryon_reminders (
  planned_outfit_id uuid not null references public.planned_outfits(id) on delete cascade,
  kind text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_date date not null,
  sent_at timestamptz not null default now(),
  primary key (planned_outfit_id, kind)
);

-- Server-only bookkeeping: no client policies.
alter table public.widget_tryon_reminders enable row level security;
revoke all on public.widget_tryon_reminders from anon, authenticated;

-- Claims (records as sent) the off-switch reminders that are due and returns
-- them, so concurrent scheduler runs can never send the same reminder twice.
-- Due window: from 20:00 the evening before the planned day (local time) until
-- 09:00 on the day. Turning the switch on any time in that window still
-- generates the look, because generation is scheduled at max(22:30 the night
-- before, now()).
create or replace function public.claim_widget_tryon_off_reminders(batch_size integer default 20)
returns table (outfit_id uuid, owner_id uuid, day date, is_today boolean)
language sql
security definer
set search_path = public, pg_temp
as $$
  with due as (
    select p.id, p.user_id, p.date, p.timezone
    from public.planned_outfits p
    where p.widget_tryon_enabled is not true
      and p.date between current_date - 1 and current_date + 2
      and jsonb_array_length(coalesce(p.outfit_snapshot -> 'items', '[]'::jsonb)) > 0
      and p.timezone in (select name from pg_timezone_names)
      and now() >= timezone(p.timezone, (p.date - 1)::timestamp + time '20:00')
      and now() < timezone(p.timezone, p.date::timestamp + time '09:00')
      and exists (
        select 1 from public.widget_devices d
        where d.user_id = p.user_id
          and d.revoked_at is null
          and d.last_seen_at > now() - interval '3 days'
      )
      and not exists (
        select 1 from public.widget_tryon_reminders r
        where r.planned_outfit_id = p.id and r.kind = 'widget_tryon_off'
      )
    order by p.date
    limit greatest(1, least(batch_size, 50))
  ),
  claimed as (
    insert into public.widget_tryon_reminders (planned_outfit_id, kind, user_id, plan_date)
    select due.id, 'widget_tryon_off', due.user_id, due.date from due
    on conflict do nothing
    returning planned_outfit_id
  )
  select due.id, due.user_id, due.date, due.date = (now() at time zone due.timezone)::date
  from due
  join claimed on claimed.planned_outfit_id = due.id;
$$;

revoke all on function public.claim_widget_tryon_off_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_widget_tryon_off_reminders(integer) to service_role;

commit;
