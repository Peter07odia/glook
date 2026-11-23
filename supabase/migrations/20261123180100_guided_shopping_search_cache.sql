alter table public.fashion_search_cache
  drop constraint fashion_search_cache_surface_check,
  add constraint fashion_search_cache_surface_check
    check (surface in ('search', 'trending', 'discover', 'similar', 'planner-match', 'chat-search', 'guided-shopping'));
