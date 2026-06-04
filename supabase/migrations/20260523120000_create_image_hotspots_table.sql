-- image_hotspots: global cache of Gemini Vision garment detections.
--
-- Keyed by SHA-256 of the source image URL so the same image detected once
-- is shared across every user that subsequently views it. This is the cost
-- mitigation for pre-computing hotspots on the Discover feed.
--
-- Rows are written only by the garment-detection Edge Function using the
-- service-role key. Authenticated clients get read-only access (clients fall
-- back to the table before invoking detection).

create table if not exists public.image_hotspots (
  image_url_hash text primary key,
  image_url text not null,
  hotspots jsonb not null default '[]'::jsonb,
  detected_at timestamptz not null default now()
);

create index if not exists image_hotspots_detected_at_idx
  on public.image_hotspots (detected_at desc);

alter table public.image_hotspots enable row level security;

-- Enforce the public API contract at the privilege layer as well as via RLS.
revoke all on table public.image_hotspots from anon, authenticated;
grant select on table public.image_hotspots to authenticated;
grant select, insert, update on table public.image_hotspots to service_role;

-- Anyone signed in can read the cache.
drop policy if exists "image_hotspots_read_authenticated" on public.image_hotspots;
create policy "image_hotspots_read_authenticated"
  on public.image_hotspots
  for select
  to authenticated
  using (true);

-- Writes go exclusively through the service role (Edge Function).
-- No insert/update/delete policies are defined for authenticated users.

comment on table public.image_hotspots is
  'Global cache of Gemini Vision garment detections keyed by SHA-256(image_url). Written by garment-detection Edge Function.';
comment on column public.image_hotspots.hotspots is
  'Array of { label, description, bbox: {x,y,w,h}, confidence } records with normalized coords.';
