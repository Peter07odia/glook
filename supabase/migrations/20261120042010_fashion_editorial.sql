create table public.fashion_topics (
  slug text primary key,
  label text not null,
  sort_order integer not null
);

create table public.fashion_articles (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  topic_slug text not null references public.fashion_topics(slug),
  title text not null,
  summary text not null,
  body text[] not null check (cardinality(body) > 0),
  sources jsonb not null check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) > 0),
  styling_note text,
  published_at timestamptz
);
create index fashion_articles_published_idx on public.fashion_articles (published_at desc)
  where published_at is not null;

create table public.fashion_topic_follows (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  topic_slug text not null references public.fashion_topics(slug) on delete cascade,
  primary key (user_id, topic_slug)
);

create table public.fashion_roundup_preferences (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  enabled boolean not null default false
);

create table public.fashion_roundup_deliveries (
  id bigint generated always as identity primary key,
  week date not null,
  device_id uuid not null references public.user_push_tokens(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  ticket_id text,
  completed_at timestamptz,
  unique (week, device_id)
);
create index fashion_roundup_pending_receipts_idx on public.fashion_roundup_deliveries (claimed_at)
  where ticket_id is not null and completed_at is null;

alter table public.fashion_topics enable row level security;
alter table public.fashion_articles enable row level security;
alter table public.fashion_topic_follows enable row level security;
alter table public.fashion_roundup_preferences enable row level security;
alter table public.fashion_roundup_deliveries enable row level security;

revoke all on public.fashion_topics, public.fashion_articles, public.fashion_topic_follows,
  public.fashion_roundup_preferences, public.fashion_roundup_deliveries from public, anon, authenticated;
grant select on public.fashion_topics, public.fashion_articles to authenticated;
grant select, insert, delete on public.fashion_topic_follows to authenticated;
grant select, insert, update on public.fashion_roundup_preferences to authenticated;
grant all on public.fashion_topics, public.fashion_articles, public.fashion_topic_follows,
  public.fashion_roundup_preferences, public.fashion_roundup_deliveries to service_role;

create policy "Read fashion topics" on public.fashion_topics for select to authenticated using (true);
create policy "Read published fashion articles" on public.fashion_articles for select to authenticated
  using (published_at <= now());
create policy "Manage own fashion follows" on public.fashion_topic_follows for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Manage own fashion roundup preference" on public.fashion_roundup_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Choose the latest matching article per device, and atomically reserve its weekly send.
create function public.claim_fashion_roundup()
returns table (delivery_id bigint, device_id uuid, expo_token text, article_slug text, article_title text, article_count bigint)
language sql
set search_path = ''
as $$
  with period as (
    select date_trunc('week', now() at time zone 'America/Toronto')::date as week
    where extract(isodow from now() at time zone 'America/Toronto') = 5
      and extract(hour from now() at time zone 'America/Toronto') >= 12
  ), candidates as (
    select p.week, device.id, device.expo_push_token, story.slug, story.title, story.total
    from period p
    join public.fashion_roundup_preferences pref on pref.enabled
    join public.user_push_tokens device on device.user_id = pref.user_id and device.enabled
    cross join lateral (
      select article.slug, article.title, count(*) over () as total
      from public.fashion_topic_follows follow
      join public.fashion_articles article on article.topic_slug = follow.topic_slug
      where follow.user_id = pref.user_id
        and article.published_at > ((p.week - 3 + time '12:00') at time zone 'America/Toronto')
        and article.published_at <= ((p.week + 4 + time '12:00') at time zone 'America/Toronto')
      order by article.published_at desc, article.slug
      limit 1
    ) story
    where not exists (
      select 1 from public.fashion_roundup_deliveries sent
      where sent.week = p.week and sent.device_id = device.id
    )
    order by device.id
    limit 100
  ), claimed as (
    insert into public.fashion_roundup_deliveries (week, device_id)
    select c.week, c.id from candidates c
    on conflict (week, device_id) do nothing
    returning id, week, device_id
  )
  select sent.id, c.id, c.expo_push_token, c.slug, c.title, c.total
  from claimed sent join candidates c on c.id = sent.device_id and c.week = sent.week;
$$;
revoke all on function public.claim_fashion_roundup() from public, anon, authenticated;
grant execute on function public.claim_fashion_roundup() to service_role;

insert into public.fashion_topics (slug, label, sort_order) values
  ('seasonal-trends', 'Seasonal trends', 1),
  ('designer-drops', 'Designer drops', 2),
  ('street-style', 'Street style', 3);

insert into public.fashion_articles (slug, topic_slug, title, summary, body, sources, styling_note, published_at) values
  (
    'cecilie-bahnsen-fleece', 'designer-drops', 'Cecilie Bahnsen gives fleece a softer shape',
    'A closer look at the fall/winter 2026 UNIQLO collaboration and how to borrow its proportions.',
    array[
      'UNIQLO Canada lists fleece jackets and skirts, a cropped vest and a sheer long-sleeve top in its fall/winter collaboration with Cecilie Bahnsen. The collection brings the designer’s interest in volume and texture to practical cold-weather pieces.',
      'Try the same contrast with clothes you already own. Pair a short fleece or textured jacket with a longer skirt, then keep the base layer fitted enough to let both shapes read. A slim trouser works with the same idea if you prefer pants.'
    ],
    '[{"label":"UNIQLO Canada · Collection","url":"https://www.uniqlo.com/ca/en/women/special-collaboration/uniqlo-and-cecilie-bahnsen"},{"label":"UNIQLO Canada · Participating stores","url":"https://www.uniqlo.com/ca/en/special-feature/collaboration/uniqlo-and-cecilie-bahnsen/26fw/store"}]',
    'a short textured or fleece jacket with a longer skirt or slim trousers and a simple fitted base layer',
    now()
  ), (
    'trench-after-dark', 'seasonal-trends', 'The trench coat after dark',
    'Burberry’s Winter 2026 campaign offers an idea for making familiar outerwear feel ready for evening.',
    array[
      'Burberry’s Winter 2026 campaign uses London at night as its setting and puts evening trench coats in focus. Its own collection includes a silk trench and ruffled-collar styles.',
      'The styling idea works with an ordinary trench. Tie the belt, keep the layers beneath in close tones and pick one detail with a little shine, such as earrings or polished shoes.'
    ],
    '[{"label":"Burberry · Winter 2026 campaign","url":"https://www.burberryplc.com/news/brand/2026/burberry-unveils-winter-2026-campaign-starring-fka-twigs-and-romeo-beckham"}]',
    'a belted trench or other long coat, tonal layers and one polished accessory for evening',
    now() - interval '1 second'
  ), (
    'two-washes-of-denim', 'street-style', 'Double denim with two washes',
    'An easy way to pair the denim jacket and jeans already in your wardrobe.',
    array[
      'Levi’s styling guide uses different washes as one way into double denim. Start with a light denim jacket and darker jeans, or reverse the contrast if your jacket is the darker piece.',
      'A plain tee gives the two blues a break. Finish with shoes you already wear with straight-leg jeans, and keep the jacket open if you want the layers to feel lighter.'
    ],
    '[{"label":"Levi’s · How to style double denim","url":"https://www.levi.com/LV/en/blog/article/how-to-style-double-denim"}]',
    'a denim jacket and jeans in contrasting washes, with a plain tee and everyday shoes',
    now() - interval '2 seconds'
  );
