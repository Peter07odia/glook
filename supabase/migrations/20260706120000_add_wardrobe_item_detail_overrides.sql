alter table public.user_favorites
  add column if not exists name_override text null,
  add column if not exists brand_override text null;

alter table public.user_favorites
  drop constraint if exists user_favorites_name_override_check,
  drop constraint if exists user_favorites_brand_override_check;

alter table public.user_favorites
  add constraint user_favorites_name_override_check
    check (
      name_override is null
      or (name_override = btrim(name_override) and char_length(name_override) between 1 and 80)
    ),
  add constraint user_favorites_brand_override_check
    check (
      brand_override is null
      or (brand_override = btrim(brand_override) and char_length(brand_override) <= 60)
    );

drop policy if exists "Users can update own wardrobe memberships" on public.user_favorites;

create policy "Users can update own wardrobe memberships"
  on public.user_favorites
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

