-- Restrict search-images writes to signed-in users and stop anonymous listing.
-- The bucket stays public=true: direct object-URL fetches bypass RLS, which is
-- what SerpAPI and the app need; only the storage LIST/INSERT APIs are gated.
begin;

drop policy if exists "Allow public uploads to search-images bucket" on storage.objects;
drop policy if exists "Allow public access to search-images bucket" on storage.objects;

create policy "search_images_insert_authenticated" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'search-images');

create policy "search_images_select_authenticated" on storage.objects
  for select to authenticated
  using (bucket_id = 'search-images');

commit;
