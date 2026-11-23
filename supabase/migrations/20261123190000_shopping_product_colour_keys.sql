-- A product's colours share one Google product id; the cache key adds the
-- colour filter from the lookup token ("<productid>~<filter>").
alter table public.shopping_product_details drop constraint shopping_product_details_product_id_check;
alter table public.shopping_product_details add constraint shopping_product_details_product_id_check
  check (product_id ~ '^[0-9]{6,30}(~[A-Za-z0-9_-]{1,160})?$');
