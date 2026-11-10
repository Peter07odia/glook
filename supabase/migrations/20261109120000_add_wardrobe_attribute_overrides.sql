-- Personal colour / season / occasion tags a user sets on their own wardrobe
-- copy of an item. Shape: {"colors": [...], "seasons": [...], "occasions": [...]};
-- a missing key means "use the AI-identified values".
alter table public.user_favorites
  add column if not exists attribute_overrides jsonb null;

alter table public.user_favorites
  drop constraint if exists user_favorites_attribute_overrides_check;

alter table public.user_favorites
  add constraint user_favorites_attribute_overrides_check
    check (
      attribute_overrides is null
      or (
        jsonb_typeof(attribute_overrides) = 'object'
        and octet_length(attribute_overrides::text) <= 2000
      )
    );
