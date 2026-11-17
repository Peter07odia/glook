-- Security lockdown (2026-11-17), from a full audit of tables, storage and functions.
-- Every exposure below was confirmed by querying as anon / another signed-in user.
-- Public buckets keep serving files by URL (that path does not use RLS); what is
-- removed is listing, reading via the API, and writing other users' files.

-- 1. Gem chats: anyone (anon key) could read/edit/delete all sessions, and any
--    signed-in user could read sessions with no owner. Owner only now.
drop policy if exists "anonymous_users_temp_access" on public.ai_chat_sessions;
drop policy if exists "authenticated_users_own_sessions" on public.ai_chat_sessions;
drop policy if exists "service_role_full_access" on public.ai_chat_sessions;
create policy "ai_chat_sessions_select_own" on public.ai_chat_sessions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "ai_chat_sessions_insert_own" on public.ai_chat_sessions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "ai_chat_sessions_update_own" on public.ai_chat_sessions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "ai_chat_sessions_delete_own" on public.ai_chat_sessions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 2. Try-on results: a using(true) policy let anyone read every user's results.
drop policy if exists "Users can view all virtual try-on results" on public.virtual_tryon_results;

-- 3. Products: any signed-in user could edit any product. Now only the creator
--    (new column, filled automatically) or someone with it in their wardrobe.
alter table public.fashion_items add column if not exists created_by uuid default auth.uid();
drop policy if exists "Authenticated users can update own fashion items" on public.fashion_items;
create policy "fashion_items_update_owner" on public.fashion_items
  for update to authenticated
  using (
    created_by = (select auth.uid())
    or exists (select 1 from public.user_favorites uf where uf.item_id = fashion_items.id and uf.user_id = (select auth.uid()))
  )
  with check (
    created_by = (select auth.uid())
    or exists (select 1 from public.user_favorites uf where uf.item_id = fashion_items.id and uf.user_id = (select auth.uid()))
  );
drop policy if exists "Authenticated users can insert fashion items" on public.fashion_items;
create policy "fashion_items_insert_signed_in" on public.fashion_items
  for insert to authenticated
  with check ((select auth.uid()) is not null and (created_by is null or created_by = (select auth.uid())));

-- 4. Loose write rules on tables the app does not write.
drop policy if exists "Fashion knowledge manageable by authenticated users" on public.fashion_knowledge;
drop policy if exists "Allow inserts to search_results" on public.search_results;
drop policy if exists "Allow users to read their own search results" on public.search_results;
create policy "search_results_select_own" on public.search_results
  for select to authenticated using (user_id = (select auth.uid())::text);
-- "Service role" policies granted to public with check(true): any user could write
-- purchase rows. The service role bypasses RLS and needs no policy.
drop policy if exists "Service role can insert addon purchases" on public.addon_purchases;
drop policy if exists "Service role can update addon purchases" on public.addon_purchases;
drop policy if exists "Service role can insert purchases" on public.native_purchases;
drop policy if exists "Service role can update purchases" on public.native_purchases;
-- Public outfits could be edited or deleted by anyone.
drop policy if exists "Users can manage own outfits" on public.user_outfits;
create policy "user_outfits_select_own_or_public" on public.user_outfits
  for select using ((select auth.uid()) = user_id or is_public = true);
create policy "user_outfits_insert_own" on public.user_outfits
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_outfits_update_own" on public.user_outfits
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "user_outfits_delete_own" on public.user_outfits
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 5. Functions callable over the API that the app never calls.
--    create_video_from_workflow inserted videos for any user id (SECURITY DEFINER).
revoke execute on function public.create_video_from_workflow(uuid, text, text, text, text, text, integer, text, text, text, text, text, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.get_video_stats(uuid) from public, anon, authenticated;
revoke execute on function public.increment_video_views(uuid) from public, anon, authenticated;
-- Trigger function (runs on sign-up regardless of EXECUTE); not an API endpoint.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
alter function public.create_video_from_workflow(uuid, text, text, text, text, text, integer, text, text, text, text, text, uuid, jsonb) set search_path = public, pg_temp;
alter function public.get_video_stats(uuid) set search_path = public, pg_temp;
alter function public.increment_video_views(uuid) set search_path = public, pg_temp;
alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.update_updated_at_column() set search_path = public, pg_temp;
alter function public.update_fashion_knowledge_updated_at() set search_path = public, pg_temp;
alter function public.handle_updated_at() set search_path = public, pg_temp;

-- 6. Storage.
-- avatars (body photos): anyone could list, overwrite and delete every file.
-- App paths: <uid>/avatars/... and avatar-<uid>-<ts>.<ext>.
drop policy if exists "Allow avatar deletes" on storage.objects;
drop policy if exists "Allow avatar downloads" on storage.objects;
drop policy if exists "Allow avatar reads" on storage.objects;
drop policy if exists "Allow avatar updates" on storage.objects;
drop policy if exists "Allow avatar uploads" on storage.objects;
drop policy if exists "Allow avatar uploads from authenticated users" on storage.objects;
drop policy if exists "Allow service role avatar management" on storage.objects;
drop policy if exists "Public can view avatars" on storage.objects;
drop policy if exists "Users can upload avatars" on storage.objects;
create policy "avatars_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or name like 'avatar-' || (select auth.uid())::text || '-%'));
create policy "avatars_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or name like 'avatar-' || (select auth.uid())::text || '-%'));
create policy "avatars_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or name like 'avatar-' || (select auth.uid())::text || '-%'))
  with check (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or name like 'avatar-' || (select auth.uid())::text || '-%'));
create policy "avatars_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or name like 'avatar-' || (select auth.uid())::text || '-%'));

-- user-wardrobe-items: anyone could list every user's wardrobe photos.
drop policy if exists "Allow public read of wardrobe items" on storage.objects;

-- tryon-results: anyone could list; any signed-in user could overwrite/delete any file.
drop policy if exists "Anyone can view tryon results" on storage.objects;
drop policy if exists "Authenticated users can upload tryon results" on storage.objects;
drop policy if exists "Users can delete own tryon results" on storage.objects;
drop policy if exists "Users can update own tryon results" on storage.objects;
create policy "tryon_results_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'tryon-results' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "tryon_results_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'tryon-results' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "tryon_results_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'tryon-results' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'tryon-results' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "tryon_results_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'tryon-results' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- virtual-tryon, ai-generated: public listing.
drop policy if exists "Public can view tryon results" on storage.objects;
drop policy if exists "Public can view AI content" on storage.objects;

-- search-images: any signed-in user could list everyone's search photos.
drop policy if exists "search_images_select_authenticated" on storage.objects;
create policy "search_images_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'search-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- fashion-items: "service" policy was granted to everyone (bucket-only check).
drop policy if exists "Service can manage fashion items" on storage.objects;
drop policy if exists "Public can view fashion items" on storage.objects;
