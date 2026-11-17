-- Liked products, stored per account so every device signed in to the same
-- account shows the same likes (they used to live only in device storage).
--
-- `item` is the snapshot the app shows on the Liked tab (title, image, price,
-- link, catalog). Users read and write only their own rows.

create table if not exists public.liked_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  item_id text not null,
  item jsonb not null,
  liked_at timestamptz not null default now(),
  constraint liked_items_user_item_unique unique (user_id, item_id),
  constraint liked_items_item_id_length check (char_length(item_id) between 1 and 512),
  constraint liked_items_item_is_object check (jsonb_typeof(item) = 'object'),
  -- A product snapshot is a few KB; the cap stops the table being used as storage.
  constraint liked_items_item_size check (pg_column_size(item) <= 32768)
);

-- The Liked tab lists a user's likes newest first.
create index if not exists liked_items_user_liked_at_idx
  on public.liked_items (user_id, liked_at desc);

alter table public.liked_items enable row level security;

create policy "liked_items_select_own" on public.liked_items
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "liked_items_insert_own" on public.liked_items
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- Upserts (liking an item again refreshes its snapshot) need update.
create policy "liked_items_update_own" on public.liked_items
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "liked_items_delete_own" on public.liked_items
  for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.liked_items from anon;
grant select, insert, update, delete on public.liked_items to authenticated;
