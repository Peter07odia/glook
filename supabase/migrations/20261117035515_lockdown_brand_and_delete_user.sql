-- Security fixes from the Supabase security advisor (2026-11-17).
--
-- brand: RLS was off and anon/authenticated held INSERT/UPDATE/DELETE/TRUNCATE,
-- so anyone with the public anon key could edit or wipe the brand list. The app
-- only reads it (src/lib/services/brandsService.ts). Now read-only for clients;
-- admin writes go through the service role, which bypasses RLS.
alter table public.brand enable row level security;

create policy "brand_public_read" on public.brand
  for select to anon, authenticated
  using (true);

revoke insert, update, delete, truncate, references, trigger on public.brand from anon, authenticated;

-- delete_user(): deletes only the caller's own account (auth.uid()), so signed-out
-- callers could do nothing with it, but they have no reason to call it.
-- Account deletion in the app runs signed in and keeps working.
revoke execute on function public.delete_user() from public, anon;
grant execute on function public.delete_user() to authenticated;
