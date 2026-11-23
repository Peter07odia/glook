-- Web products people opened, checked nightly against their store page and
-- promoted into the catalog when they meet the catalog bar. Skipped rows keep
-- the reason so the same product is not re-checked every night. Server-only.
-- The nightly cron job is created outside migrations (its secret lives in Vault).
create table public.web_catalog_items (
  key text primary key check (key ~ '^[0-9]{6,30}(~[A-Za-z0-9_-]{1,160})?$'),
  status text not null check (status in ('published', 'skipped')),
  reason text,
  item jsonb,
  checked_at timestamptz not null default now(),
  check ((status = 'published') = (item is not null))
);

create index web_catalog_items_published_idx on public.web_catalog_items (checked_at desc) where status = 'published';

alter table public.web_catalog_items enable row level security;
revoke all on table public.web_catalog_items from anon, authenticated;
grant select, insert, update, delete on table public.web_catalog_items to service_role;
