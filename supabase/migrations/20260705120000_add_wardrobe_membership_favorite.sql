alter table public.user_favorites
  add column if not exists is_favorite boolean not null default false,
  add column if not exists category_override text null;

alter table public.user_favorites
  drop constraint if exists user_favorites_category_override_check;

alter table public.user_favorites
  add constraint user_favorites_category_override_check
  check (
    category_override is null or category_override in (
      'outfit_set',
      'tops',
      'bottoms',
      'outerwear',
      'dresses',
      'footwear',
      'accessories'
    )
  );

create index if not exists idx_user_favorites_wardrobe_favorite
  on public.user_favorites (user_id, is_favorite)
  where collection_name = 'wardrobe';

create index if not exists idx_user_favorites_wardrobe_category_override
  on public.user_favorites (user_id, category_override)
  where collection_name = 'wardrobe' and category_override is not null;
