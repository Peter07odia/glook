# Automatic Fashion News Drafts — Design

Date: 2026-11-22
Branch: `feat/auto-fashion-news` (from `feat/release-build` @ 765ceda)

## Intent

Glook's Fashion News reader (`FashionEditorial`) only shows stories that someone inserts by hand into
`public.fashion_articles`. The owner wants fresh stories from real fashion press (news, new drops,
trends, where to buy) without having to prompt anyone. A background job should find the week's
fashion news, write Glook-style drafts, and let the owner approve them from inside the app in about
two minutes a week.

## Goals

- Twice a week, automatically collect recent items from real fashion publications' public RSS feeds.
- Pick the best few items for the three existing topics (`seasonal-trends`, `designer-drops`,
  `street-style`) and write each as a draft `fashion_articles` row in Glook's existing house style.
- Notify the owner by push when new drafts are ready.
- Let the owner preview, **Publish** or **Discard** each draft from an editor-only view inside the
  Fashion News reader.
- Published drafts behave exactly like today's hand-written stories (reader, Ask Gem, Style this
  with my wardrobe, weekly roundup notification).

## Non-goals

- Auto-publishing without human approval.
- Editing draft text in the app (v1: publish or discard only; discarded stories can be rewritten by
  hand or by asking Claude).
- Magazine photographs. Drafts ship without a photo; the reader already renders stories without one.
- Fetching or scraping full article pages. Input is the feed item only (title, description, link, date).
- Gemini Google Search grounding. Google's grounding terms do not allow storing grounded results and
  showing them to all users later, so it must not be used for stored stories.
- An admin web dashboard.

## Anti-goals (failure even if it "works")

- A draft states a fact (date, price, store, name) that is not in the source item.
- A draft copies the publication's sentences. Text must be original wording, short, credited and
  linked.
- The same news appears twice (same source URL drafted twice, or the same story from two magazines
  on the same run).
- Regular users ever see a draft or receive a draft notification.

## Constraints

- Server work lives in Supabase (Edge Functions, Postgres, pg_cron + pg_net), following the existing
  `price-watch-check` pattern: a secret header checked in code, `verify_jwt` off, cron job created in
  the database.
- Gemini API key already exists as the `GEMINI_API_KEY` secret. Use a non-grounded call with JSON
  structured output. Model: `gemini-3.5-flash` (already used by the hotspot detector).
- Push via Expo using `public.user_push_tokens` (same as `fashion-roundup`).
- `published_at is null` already means draft, and the existing RLS lets the public read only rows
  with `published_at <= now()`. Keep that rule untouched.
- The editor view is new app UI, so it needs a new TestFlight build. The backend can ship first;
  drafts simply wait until the build is out (they can also be published via the Supabase table
  editor by setting `published_at`).
- Story schema rules to respect: slug `^[a-z0-9]+(-[a-z0-9]+)*$`, `body` text[] with at least one
  paragraph, `sources` a non-empty JSON array of `{label, publisher, url}` objects with https URLs.

## Approaches considered

1. **RSS feeds + Gemini writer in a Supabase Edge Function, approve in app** (chosen). Cheap
   (a few Gemini calls per run), runs on infrastructure the app already uses, and is fully
   automatic up to the approval step.
2. **Scheduled Claude cloud routine** that researches the web and writes drafts. Can read more
   context per story, but needs database credentials in the cloud, costs more per run, and is a new
   moving part outside the app's stack.
3. **Gemini with Google Search grounding.** Rejected: grounded results cannot be stored and shown
   to all users under Google's terms.

The owner accepted the recommendations: approach 1, draft-then-approve, no magazine photos, approval
via an editor-only button inside the app.

## Design

### Sources

A table `public.fashion_news_feeds (url text primary key, publisher text not null, enabled boolean
default true)` holds the feed list, so feeds can be added or removed without a deploy. Seed with the
feeds verified working on 2026-11-22:

| Publisher | Feed |
|---|---|
| Vogue | https://www.vogue.com/feed/rss |
| Harper's Bazaar | https://www.harpersbazaar.com/rss/all.xml/ |
| WWD | https://wwd.com/feed/ |
| Hypebeast | https://hypebeast.com/feed |
| Fashionista | https://fashionista.com/.rss/full/ |
| Highsnobiety | https://www.highsnobiety.com/feed/ |
| ELLE | https://www.elle.com/rss/all.xml/ |

(Business of Fashion returned 403 and is excluded.)

### Drafter job: `fashion-news-drafter` Edge Function

Triggered by pg_cron (via pg_net HTTP POST) **Monday and Thursday at 08:00 America/Toronto**, with
header `x-fashion-drafter-secret` = secret `FASHION_DRAFTER_SECRET`. Thursday's drafts land before
the Friday-noon roundup cut-off.

Each run:

1. Fetch every enabled feed (per-feed timeout; one failing feed never fails the run).
2. Keep items published in the last 4 days whose link is not in `public.fashion_news_seen_items
   (url text primary key, seen_at timestamptz default now())`. Builder's call: record candidate links
   as seen only **after the pick step succeeds** (so a failed run can be re-run). A picked item whose
   write step or validation fails is removed from the seen table so the next run can retry it.
   Writer input per item: title plus feed description/content stripped to plain text and trimmed to
   about 1,500 characters (builder's call: enough facts to ground the story, limits copying and cost).
3. **Pick** (one Gemini call, JSON output): from the candidate list (title, description, publisher,
   link, date), choose up to **4** items that are real fashion news for Glook's audience and assign
   each a topic. Skip celebrity gossip, beauty-only, non-fashion, sponsored/shopping-deal posts, and
   duplicates of the same news from different publications.
4. **Write** (one Gemini call per pick, JSON output): title, one-sentence summary, 2 short body
   paragraphs, a styling note in the existing style (a phrase describing an outfit to build), and a
   slug. Prompt rules: use only facts stated in the source item; if a date, price or store is not in
   the source, do not mention it; original wording, never quote more than a few words; plain text.
5. Insert as a draft: `published_at null`, `sources = [{"label": "Read the full story",
   "publisher": <publisher>, "url": <item link>}]`, plus new columns `created_at timestamptz default
   now()` and `origin text` (`'auto'` for drafted rows, null for hand-written). On slug collision,
   append a short suffix.
6. If at least one draft was inserted, push to every enabled device of every editor:
   "N new fashion stories ready to review", data `{ fashionDrafts: true }`.

Return `{ considered, drafted }`. Log failures without secrets.

### Draft expiry

Builder's call: drafts older than **5 days** are deleted automatically at the start of each drafter
run, so stale news can never be published as fresh or enter a later roundup.

### Editors and approval

- New table `public.fashion_editors (user_id uuid primary key references auth.users on delete
  cascade)`, RLS on, readable only by the user themselves. Seed with the owner's account only (peter89odia; confirmed 2026-11-22). Test accounts are not editors.
- Drafts are **not** exposed through a new RLS policy (builder's call): an RLS change would make the
  owner's currently installed build show undated drafts at the top of Latest, and Ask Gem fails on
  unpublished rows. Instead editors read drafts through a security-definer RPC
  `list_fashion_drafts()` that returns draft rows only to editors. Existing app builds are unaffected.
- RPCs (security definer, check caller is an editor):
  - `publish_fashion_article(p_slug text)` sets `published_at = now()` on a draft.
  - `discard_fashion_article(p_slug text)` deletes a draft (only rows with `published_at is null`).

### App: editor view

- On opening the Fashion News reader, the app checks whether the user is in `fashion_editors`.
  Non-editors see no change.
- Editors see a **Drafts (N)** tab next to Latest / Following. Each draft shows the full story as
  readers will see it, the source link, and two buttons: **Publish** and **Discard** (discard asks
  for confirmation).
- Tapping the "stories ready" push opens the reader on the Drafts tab.
- The existing Latest feed query stays as is (drafts never reach it, since RLS is unchanged); add a
  defensive `published_at not null` filter anyway.
- Each draft shows its age ("drafted 2 days ago").

### Rollout order

Production steps (deploy, secrets, cron, the first paid run, switching on the roundup) are carried
out by the builder, each one confirmed with the owner right before it happens.

1. Migration (tables, columns, policies, RPCs, feed seed, editor seed).
2. Deploy `fashion-news-drafter`, set `FASHION_DRAFTER_SECRET`, create the cron job.
3. Do one manual run and review the drafts in Supabase before relying on the schedule.
4. App build with the Drafts tab (batched with the user's next TestFlight build).
5. Also switch on the existing weekly roundup (`fashion-roundup` deploy + `FASHION_ROUNDUP_SECRET`
   + 5-minute cron), since auto-drafted stories feed it.

## Left to the builder

- RSS/Atom parsing approach in Deno (small parser or a well-known library).
- Exact prompts and JSON schemas, within the rules above.
- Slug suffix scheme, styling of the Drafts tab (match the existing reader).
- Tests: parser, candidate filtering/dedupe, draft validation against schema rules, editor-gating in
  the app, RPC permission checks.
