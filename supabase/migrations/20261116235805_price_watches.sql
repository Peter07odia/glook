-- Price-drop tracking for liked catalog products.
--
-- Rows are written only by the `price-watch` (user) and `price-watch-check`
-- (scheduled) Edge Functions using the service role: the baseline price is
-- read server-side from the retailer page, never trusted from the client.
-- Users can read and delete (stop watching) their own rows.

create table if not exists public.price_watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_url text not null,
  product_id text,
  title text,
  image_url text,
  retailer text,
  -- Readings are only comparable when taken by the same method in the same
  -- currency (retailers localise by IP), so both are stored with the baseline.
  baseline_price numeric(12, 2) not null,
  baseline_currency text,
  read_method text not null,
  last_price numeric(12, 2),
  last_available boolean,
  last_checked_at timestamptz,
  last_notified_price numeric(12, 2),
  last_notified_at timestamptz,
  consecutive_failures integer not null default 0,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint price_watches_user_url_unique unique (user_id, product_url),
  constraint price_watches_read_method_check check (read_method in ('jsonld', 'shopify')),
  constraint price_watches_status_check check (status in ('active', 'paused')),
  constraint price_watches_baseline_positive check (baseline_price > 0),
  constraint price_watches_url_https check (product_url like 'https://%')
);

-- The scheduler picks the least-recently-checked active watches.
create index if not exists price_watches_due_idx
  on public.price_watches (last_checked_at asc nulls first)
  where status = 'active';

alter table public.price_watches enable row level security;

drop policy if exists "Users can read own price watches" on public.price_watches;
create policy "Users can read own price watches"
  on public.price_watches
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own price watches" on public.price_watches;
create policy "Users can delete own price watches"
  on public.price_watches
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
