-- Details for a Google Shopping product (stores with real links, photos,
-- description), fetched once from HasData's immersive-product lookup and
-- shared by every user who opens the same product. Server-only.
create table public.shopping_product_details (
  product_id text primary key check (product_id ~ '^[0-9]{6,30}$'),
  provider text not null check (provider in ('hasdata')),
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.shopping_product_details enable row level security;
revoke all on table public.shopping_product_details from anon, authenticated;
grant select, insert, update on table public.shopping_product_details to service_role;

-- Paid lookups per user per UTC day, so one account cannot drain the
-- shared HasData credit balance. Cached products do not count.
create table public.shopping_detail_lookups (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  lookups integer not null default 0 check (lookups >= 0),
  primary key (user_id, day)
);

alter table public.shopping_detail_lookups enable row level security;
revoke all on table public.shopping_detail_lookups from anon, authenticated;
grant select, insert, update on table public.shopping_detail_lookups to service_role;

-- Atomically count one paid lookup and report whether it is within the cap.
create or replace function public.claim_shopping_detail_lookup(p_user_id uuid, p_daily_cap integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  used integer;
begin
  insert into public.shopping_detail_lookups as l (user_id, day, lookups)
  values (p_user_id, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set lookups = l.lookups + 1
  returning lookups into used;
  return used <= p_daily_cap;
end;
$$;

revoke all on function public.claim_shopping_detail_lookup(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_shopping_detail_lookup(uuid, integer) to service_role;
