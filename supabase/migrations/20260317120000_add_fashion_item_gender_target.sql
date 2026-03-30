alter table public.fashion_items
add column if not exists gender_target text not null default 'unknown';

update public.fashion_items
set gender_target = case
  when coalesce(
    lower(nullif(trim(style_attributes -> 'categorization' ->> 'genderTarget'), '')),
    lower(nullif(trim(style_attributes -> 'ai_analysis' ->> 'genderTarget'), '')),
    ''
  ) in ('male', 'men')
    then 'male'
  when coalesce(
    lower(nullif(trim(style_attributes -> 'categorization' ->> 'genderTarget'), '')),
    lower(nullif(trim(style_attributes -> 'ai_analysis' ->> 'genderTarget'), '')),
    ''
  ) in ('female', 'women', 'woman')
    then 'female'
  when coalesce(
    lower(nullif(trim(style_attributes -> 'categorization' ->> 'genderTarget'), '')),
    lower(nullif(trim(style_attributes -> 'ai_analysis' ->> 'genderTarget'), '')),
    ''
  ) in ('unisex', 'gender-neutral', 'gender neutral', 'all genders', 'all-gender')
    then 'unisex'
  else 'unknown'
end;

alter table public.fashion_items
drop constraint if exists fashion_items_gender_target_check;

alter table public.fashion_items
add constraint fashion_items_gender_target_check
check (gender_target in ('male', 'female', 'unisex', 'unknown'));

create index if not exists idx_fashion_items_active_gender_target
on public.fashion_items (gender_target, popularity_score desc)
where is_active = true;

comment on column public.fashion_items.gender_target is
'Normalized catalog targeting for discovery and search filtering: male, female, unisex, or unknown.';
