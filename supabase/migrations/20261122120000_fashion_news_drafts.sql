-- Automatic fashion news drafts: feed list, seen-link ledger, editors and editor-only review RPCs.
-- Public read access to fashion_articles is unchanged (published_at <= now()); drafts
-- (published_at is null) are only reachable through the security-definer RPCs below.

alter table public.fashion_articles
  add column created_at timestamptz not null default now(),
  add column origin text check (origin in ('auto'));

create index fashion_articles_drafts_idx on public.fashion_articles (created_at)
  where published_at is null;

create table public.fashion_news_feeds (
  url text primary key check (url like 'https://%'),
  publisher text not null,
  enabled boolean not null default true
);

create table public.fashion_news_seen_items (
  url text primary key,
  seen_at timestamptz not null default now()
);

create table public.fashion_editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.fashion_news_feeds enable row level security;
alter table public.fashion_news_seen_items enable row level security;
alter table public.fashion_editors enable row level security;

revoke all on public.fashion_news_feeds, public.fashion_news_seen_items, public.fashion_editors
  from public, anon, authenticated;
grant select on public.fashion_editors to authenticated;
grant all on public.fashion_news_feeds, public.fashion_news_seen_items, public.fashion_editors to service_role;

create policy "Read own editor row" on public.fashion_editors for select to authenticated
  using (user_id = (select auth.uid()));

create function public.is_fashion_editor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.fashion_editors where user_id = (select auth.uid()));
$$;

create function public.list_fashion_drafts()
returns setof public.fashion_articles
language sql
stable
security definer
set search_path = ''
as $$
  select article.* from public.fashion_articles article
  where article.published_at is null and public.is_fashion_editor()
  order by article.created_at desc, article.slug;
$$;

create function public.publish_fashion_article(p_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_fashion_editor() then
    raise exception 'Not a fashion editor' using errcode = '42501';
  end if;
  update public.fashion_articles set published_at = now()
  where slug = p_slug and published_at is null;
  if not found then
    raise exception 'Draft not found' using errcode = 'P0002';
  end if;
end;
$$;

create function public.discard_fashion_article(p_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_fashion_editor() then
    raise exception 'Not a fashion editor' using errcode = '42501';
  end if;
  delete from public.fashion_articles where slug = p_slug and published_at is null;
  if not found then
    raise exception 'Draft not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.is_fashion_editor(), public.list_fashion_drafts(),
  public.publish_fashion_article(text), public.discard_fashion_article(text) from public, anon;
grant execute on function public.is_fashion_editor(), public.list_fashion_drafts(),
  public.publish_fashion_article(text), public.discard_fashion_article(text) to authenticated;

insert into public.fashion_news_feeds (url, publisher) values
  ('https://www.vogue.com/feed/rss', 'Vogue'),
  ('https://www.harpersbazaar.com/rss/all.xml/', 'Harper''s Bazaar'),
  ('https://wwd.com/feed/', 'WWD'),
  ('https://hypebeast.com/feed', 'Hypebeast'),
  ('https://fashionista.com/.rss/full/', 'Fashionista'),
  ('https://www.highsnobiety.com/feed/', 'Highsnobiety'),
  ('https://www.elle.com/rss/all.xml/', 'ELLE');

-- Owner account is the only editor. Skips cleanly on databases without that user (local/branches).
insert into public.fashion_editors (user_id)
select id from auth.users where id = 'e594c573-d931-44a5-afe6-0519bc953963'
on conflict do nothing;
