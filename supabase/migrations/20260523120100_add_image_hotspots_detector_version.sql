-- Version the global hotspot cache so detector prompt/model changes can
-- invalidate old rows without discarding the shared image URL key.

alter table public.image_hotspots
  add column if not exists detector_version integer not null default 1;

create index if not exists image_hotspots_detector_version_idx
  on public.image_hotspots (detector_version);

comment on column public.image_hotspots.detector_version is
  'Version of the garment detection contract used to produce hotspots; rows below the active app detector version are refreshed by the Edge Function.';
