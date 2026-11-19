-- Each try-on variation (original look, scene, colour, pose) owns its own
-- video. Previously a try-on had one video slot (virtual_tryon_results.
-- result_video_url), so once any variation had a video every other variation
-- was blocked. result_video_url stays as "latest video" for released apps.

alter table public.virtual_tryon_variations
  add column if not exists video_url text,
  add column if not exists video_storage_path text,
  add column if not exists video_preset_id text,
  add column if not exists video_completed_at timestamptz;

-- Original-look videos need a base row to live on. The app creates one
-- whenever it opens a try-on; this covers older try-ons it has not reopened.
insert into public.virtual_tryon_variations (user_id, tryon_result_id, variation_type, variation_value, image_url, metadata)
select r.user_id,
       r.id,
       'base',
       'Original',
       coalesce(nullif(r.processing_metadata->>'video_original_image_url', ''), r.result_image_url),
       coalesce(r.processing_metadata, '{}'::jsonb)
from public.virtual_tryon_results r
where r.result_video_url is not null
  and coalesce(r.processing_metadata->>'video_variation_id', '') = ''
  and coalesce(nullif(r.processing_metadata->>'video_original_image_url', ''), r.result_image_url) is not null
  and not exists (
    select 1 from public.virtual_tryon_variations b
    where b.tryon_result_id = r.id and b.variation_type = 'base'
  );

-- Backfill: move each existing video onto the variation it was made from.
with source as (
  select r.id as tryon_result_id,
         r.user_id,
         r.result_video_url,
         r.processing_metadata->>'result_video_storage_path' as storage_path,
         r.processing_metadata->>'video_preset_id' as preset_id,
         case
           when r.processing_metadata->>'video_completed_at' ~ '^\d{4}-\d{2}-\d{2}T'
             then (r.processing_metadata->>'video_completed_at')::timestamptz
           else r.updated_at
         end as completed_at,
         coalesce(
           nullif(r.processing_metadata->>'video_variation_id', ''),
           (select b.id::text from public.virtual_tryon_variations b
             where b.tryon_result_id = r.id and b.variation_type = 'base'
             order by b.created_at asc limit 1)
         ) as target_variation_id
  from public.virtual_tryon_results r
  where r.result_video_url is not null
)
update public.virtual_tryon_variations v
set video_url = s.result_video_url,
    video_storage_path = s.storage_path,
    video_preset_id = s.preset_id,
    video_completed_at = s.completed_at
from source s
where v.id::text = s.target_variation_id
  and v.tryon_result_id = s.tryon_result_id
  and v.user_id = s.user_id
  and v.video_url is null;
