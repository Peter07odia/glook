-- discover_feed_pool: reusable, approved Discover feed items.
--
-- This is separate from fashion_search_cache. fashion_search_cache stores raw
-- provider payloads by exact query; this pool stores normalized items by
-- Discover tab + reusable audience segment so new users can see previously
-- surfaced items without spending another provider or Gemini detection call.

create table if not exists public.discover_feed_pool (
  pool_key text primary key,
  category text not null check (category in ('trending', 'for you', 'tops', 'trousers', 'jeans', 'hoodies', 'jackets')),
  market text not null default 'us',
  segment_key text not null,
  segment_type text not null check (segment_type in ('gender', 'profile')),
  gender_segment text not null default 'broad',
  profile_signature text,
  query text not null,
  provider text not null check (provider in ('hasdata', 'serpapi')),
  item jsonb not null,
  source text,
  image_url text,
  product_url text,
  approved boolean not null default true,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days')
);

create index if not exists discover_feed_pool_segment_idx
  on public.discover_feed_pool (category, market, segment_key, expires_at desc);

create index if not exists discover_feed_pool_freshness_idx
  on public.discover_feed_pool (category, market, last_seen_at desc);

create index if not exists discover_feed_pool_approved_idx
  on public.discover_feed_pool (approved, expires_at desc);

alter table public.discover_feed_pool enable row level security;

revoke all on table public.discover_feed_pool from anon, authenticated;
grant select on table public.discover_feed_pool to authenticated;
grant select, insert, update on table public.discover_feed_pool to service_role;

drop policy if exists "discover_feed_pool_read_approved_authenticated" on public.discover_feed_pool;
create policy "discover_feed_pool_read_approved_authenticated"
  on public.discover_feed_pool
  for select
  to authenticated
  using (approved = true and expires_at > now());

comment on table public.discover_feed_pool is
  'Reusable approved Discover feed items by tab and reusable audience segment. Written by Edge Functions, read by authenticated clients.';

comment on column public.discover_feed_pool.segment_key is
  'Reusable audience segment. Gender-only tabs use gender:<segment>; For You uses profile:<profile signature>.';
