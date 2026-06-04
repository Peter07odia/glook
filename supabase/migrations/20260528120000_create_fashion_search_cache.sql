-- fashion_search_cache: reusable provider result cache for Discover/Search.
--
-- Written by Edge Functions with the service role. Authenticated clients may
-- read approved, non-expired rows so Discover can stay warm without spending a
-- provider request for every app install/profile.

create table if not exists public.fashion_search_cache (
  cache_key text primary key,
  surface text not null check (surface in ('search', 'trending', 'discover', 'similar')),
  query text not null,
  provider text not null check (provider in ('hasdata', 'serpapi')),
  market text not null default 'us',
  results jsonb not null default '[]'::jsonb,
  quality_score numeric(4, 3) not null default 0,
  approved boolean not null default true,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fashion_search_cache_surface_market_idx
  on public.fashion_search_cache (surface, market, expires_at desc);

create index if not exists fashion_search_cache_provider_idx
  on public.fashion_search_cache (provider, expires_at desc);

create index if not exists fashion_search_cache_quality_idx
  on public.fashion_search_cache (surface, market, quality_score desc, updated_at desc);

alter table public.fashion_search_cache enable row level security;

revoke all on table public.fashion_search_cache from anon, authenticated;
grant select on table public.fashion_search_cache to authenticated;
grant select, insert, update on table public.fashion_search_cache to service_role;

drop policy if exists "fashion_search_cache_read_approved_authenticated" on public.fashion_search_cache;
create policy "fashion_search_cache_read_approved_authenticated"
  on public.fashion_search_cache
  for select
  to authenticated
  using (approved = true and expires_at > now());

comment on table public.fashion_search_cache is
  'Reusable cached fashion search payloads for Discover/Search. Written by Edge Functions and readable by authenticated clients.';

comment on column public.fashion_search_cache.results is
  'Provider-normalized array of SearchResult-compatible records. Stores remote URLs only, not copied media.';
