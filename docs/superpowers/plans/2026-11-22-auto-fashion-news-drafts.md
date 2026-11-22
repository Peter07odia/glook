# Automatic Fashion News Drafts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Twice a week, turn real fashion-press RSS items into Glook-style draft stories that the owner publishes or discards from an editor-only Drafts tab.

**Architecture:** A secret-protected Edge Function `fashion-news-drafter` (pg_cron, Mon/Thu) reads feeds listed in a table, asks Gemini (no grounding) to pick and write up to 4 stories, and inserts them as `fashion_articles` drafts (`published_at null`). Editors (table `fashion_editors`) read and act on drafts only through security-definer RPCs; public RLS is unchanged. The app adds a Drafts tab to `FashionEditorial` for editors and routes the "stories ready" push to it.

**Tech Stack:** Supabase Postgres (pg_cron, pg_net), Deno Edge Functions, Gemini `gemini-3.5-flash` JSON output, Expo push, React Native + jest.

**Spec:** `docs/superpowers/specs/2026-11-22-auto-fashion-news-drafts-design.md`

## Global Constraints

- Never use Gemini Google Search grounding in this feature.
- Drafts: `published_at is null`. Public RLS on `fashion_articles` (`published_at <= now()`) is NOT changed.
- Slug regex `^[a-z0-9]+(-[a-z0-9]+)*$`, max 120 chars; `body` ≥ 1 paragraph; `sources` non-empty array of `{label, publisher, url}` with `https://` URLs.
- Draft source entry exactly: `{"label": "Read the full story", "publisher": <feed publisher>, "url": <item link>}`. No `image`.
- Topics: `seasonal-trends`, `designer-drops`, `street-style` only.
- Max 4 drafts per run. Candidate window: items published in the last 4 days. Writer input trimmed to 1,500 characters of plain text.
- Drafts older than 5 days are deleted at the start of each run.
- Secret header `x-fashion-drafter-secret` = env `FASHION_DRAFTER_SECRET`; deploy with `verify_jwt: false`.
- Push copy: title `New fashion stories`, body `N new fashion stories ready to review` (`1 new fashion story ready to review` when N = 1), data `{ fashionDrafts: true }`.
- Editor: owner account only. Its UUID is looked up at Task 1 (do not commit the email).
- Every production action (apply migration, deploy, set secret, create cron, paid run, roundup switch-on) is confirmed with the owner immediately before it runs.
- Worktree: `/Users/ifyodia/colorsoflife/.worktrees/auto-fashion-news`, branch `feat/auto-fashion-news`. Never touch `~/colorsoflife` main checkout files.

## Review Focus

1. A feed returning HTML/403/timeout or malformed XML → that feed is skipped, the run still drafts from the others (Task 2 + Task 5 tests).
2. Gemini returns invalid JSON, an out-of-range pick index, or an unknown topic → that pick is dropped, never inserted (Task 4 + Task 5 tests).
3. Two feeds carry the same link (or the same URL with tracking params) → considered once (Task 3 test).
4. A non-editor calls `list_fashion_drafts` / `publish_fashion_article` / `discard_fashion_article`, or tries to discard a published story → rejected (Task 1 SQL checks).
5. The editor's Latest/Following lists never show a draft even if one leaks into the query (Task 6 test).

---

### Task 1: Database migration

**Files:**
- Create: `supabase/migrations/20261122120000_fashion_news_drafts.sql`

**Interfaces:**
- Produces tables: `fashion_news_feeds(url text pk, publisher text not null, enabled boolean not null default true)`, `fashion_news_seen_items(url text pk, seen_at timestamptz not null default now())`, `fashion_editors(user_id uuid pk references auth.users on delete cascade)`.
- Produces columns on `fashion_articles`: `created_at timestamptz not null default now()`, `origin text check (origin in ('auto'))`.
- Produces RPCs (security definer, `set search_path = public`, granted to `authenticated` only):
  - `is_fashion_editor() returns boolean`
  - `list_fashion_drafts() returns setof fashion_articles` — drafts newest first; empty for non-editors.
  - `publish_fashion_article(p_slug text) returns void` — editors only; only where `published_at is null`; sets `published_at = now()`; raises if no row updated.
  - `discard_fashion_article(p_slug text) returns void` — editors only; deletes only where `published_at is null`; raises if no row deleted.
- RLS enabled on all three new tables. `fashion_editors`: select policy `user_id = (select auth.uid())`. Feeds/seen: no policies (service role only).

- [ ] **Step 1:** Look up the owner's UUID with the Supabase MCP (`execute_sql`: `select id from auth.users where email = '<owner email from session context>'`). Record only the UUID.
- [ ] **Step 2:** Write the migration: tables, columns, RPCs, grants (`revoke all ... from public, anon`), seed the 7 feeds from the spec table, seed `fashion_editors` with the UUID.
- [ ] **Step 3:** Confirm with the owner, then apply via MCP `apply_migration` (name `fashion_news_drafts`).
- [ ] **Step 4: Verify permissions** with MCP `execute_sql`, each inside `begin; set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid>"}'; ...; rollback;`:
  - non-editor random UUID: `select count(*) from list_fashion_drafts()` → `0`; `select publish_fashion_article('x')` → error.
  - owner UUID: `select is_fashion_editor()` → `true`.
  - owner UUID: `select discard_fashion_article('hm-studio-holiday-2026')` → error (published row untouched).
  - `anon` role: `select list_fashion_drafts()` → permission denied.
- [ ] **Step 5:** Regenerate types into `src/types/database.types.ts` (MCP `generate_typescript_types`) keeping only the new tables/columns/functions diff. Run `npx tsc --noEmit` → no new errors.
- [ ] **Step 6: Commit** `feat(news): drafts schema, editors and review RPCs`

### Task 2: RSS/Atom parser

**Files:**
- Create: `supabase/functions/fashion-news-drafter/rss.ts`
- Test: `supabase/functions/fashion-news-drafter/rss.test.ts` (uses `../gemini-chat/testRuntime.ts`; no runtime-specific imports)

**Interfaces:**
- Produces: `type FeedItem = { title: string; link: string; description: string; publishedAt: string | null; publisher: string }` and `parseFeed(xml: string, publisher: string): FeedItem[]`.

- [ ] **Step 1: Write failing tests:**
  - `parseFeed parses RSS items` — two `<item>`s with `<title>`, `<link>`, `<description>`, `<pubDate>Mon, 16 Nov 2026 10:00:00 GMT</pubDate>` → 2 items, `publishedAt` `'2026-11-16T10:00:00.000Z'`.
  - `parseFeed reads CDATA and content:encoded` — description from `<content:encoded><![CDATA[<p>Hi &amp; bye</p>]]>` when longer than `<description>`; entities decoded, tags kept for later stripping.
  - `parseFeed parses Atom entries` — `<entry><title/><link href="https://x"/><updated/><summary/></entry>`.
  - `parseFeed drops items without an https link or title`.
  - `parseFeed returns [] for HTML or garbage` — input `'<html><body>403</body></html>'` → `[]`.
- [ ] **Step 2:** Run `deno test supabase/functions/fashion-news-drafter/rss.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement with regex block extraction (`<item>…</item>` / `<entry>…</entry>`), CDATA unwrapping, basic entity decoding (`&amp; &lt; &gt; &quot; &#39; &#NNN;`). No dependencies.
- [ ] **Step 4:** Run the same command → PASS. Also `npx jest supabase/functions/fashion-news-drafter/rss.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(news): RSS and Atom feed parser`

### Task 3: Candidate selection

**Files:**
- Create: `supabase/functions/fashion-news-drafter/candidates.ts`
- Test: `supabase/functions/fashion-news-drafter/candidates.test.ts`

**Interfaces:**
- Consumes: `FeedItem` (Task 2).
- Produces:
  - `normalizeUrl(url: string): string` — lowercases host, drops hash and `utm_*`/`fbclid`/`mbid` params, trims trailing `/`.
  - `selectCandidates(items: FeedItem[], seen: Set<string>, now: Date): FeedItem[]` — keeps items with `publishedAt` within 4 days of `now` (null dates dropped), not in `seen` (normalized), deduped by normalized link, newest first, capped at 60.
  - `writerInput(item: FeedItem): string` — strips HTML tags, collapses whitespace, returns `title + "\n\n" + text` trimmed to 1,500 chars.

- [ ] **Step 1: Write failing tests:** `selectCandidates drops items older than 4 days`, `drops seen links including utm variants` (seen `https://www.vogue.com/a`, item `https://www.vogue.com/a/?utm_source=rss#top` → dropped), `dedupes the same link across feeds`, `caps at 60`; `writerInput strips tags and trims to 1500` (assert `length <= 1500` and no `<`).
- [ ] **Step 2:** Run `deno test supabase/functions/fashion-news-drafter/candidates.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat(news): candidate filtering and dedupe`

### Task 4: Draft validation and Gemini prompts

**Files:**
- Create: `supabase/functions/fashion-news-drafter/draft.ts`, `supabase/functions/fashion-news-drafter/gemini.ts`
- Test: `supabase/functions/fashion-news-drafter/draft.test.ts`

**Interfaces:**
- Consumes: `FeedItem`, `writerInput` (Tasks 2–3).
- Produces (`draft.ts`):
  - `type Topic = 'seasonal-trends' | 'designer-drops' | 'street-style'`
  - `type Pick = { index: number; topic: Topic }`
  - `parsePicks(raw: unknown, candidateCount: number): Pick[]` — accepts `{ picks: [{ index, topic }] }`; drops out-of-range/duplicate indices and unknown topics; max 4.
  - `type DraftRow = { slug: string; topic_slug: Topic; title: string; summary: string; body: string[]; sources: { label: string; publisher: string; url: string }[]; styling_note: string | null; origin: 'auto'; published_at: null }`
  - `buildDraft(raw: unknown, item: FeedItem, topic: Topic): DraftRow | null` — requires non-empty `title` (≤ 120), `summary` (≤ 300), `body` array of 1–3 non-empty strings (each ≤ 900); `styling_note` optional (≤ 200); slug from `slugify(raw.slug || title)`; returns null on any failure.
  - `slugify(text: string): string` — matches the slug regex, ≤ 80 chars, never empty (fallback `story`).
  - `withSuffix(slug: string, n: number): string` → `${slug}-${n}`.
- Produces (`gemini.ts`):
  - `pickStories(apiKey: string, candidates: FeedItem[]): Promise<unknown>` and `writeStory(apiKey: string, item: FeedItem, topic: Topic): Promise<unknown>` — POST `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent`, header `x-goog-api-key`, `responseMimeType: 'application/json'` with a `responseSchema`, `AbortSignal.timeout(30_000)`, no `tools`. Return parsed JSON of the first candidate's text; throw on non-2xx or unparsable text.
  - Pick prompt rules: real fashion news for a style app audience; skip celebrity gossip, beauty-only, non-fashion, sponsored/deal posts; one item per news event across publications; topic from the three slugs.
  - Write prompt rules (verbatim intent from spec): use only facts in the source text; if a date, price or store is absent do not mention it; original wording, never quote more than a few words; plain text, no markdown/links; 2 short paragraphs; styling note is a phrase describing an outfit to build (example from existing data: `an evening outfit with a tailored jacket or a dramatic coat, simple dark layers and one satin or polished detail`).

- [ ] **Step 1: Write failing tests** in `draft.test.ts`: `parsePicks drops bad index, duplicate and unknown topic` (input `{picks:[{index:0,topic:'street-style'},{index:0,topic:'street-style'},{index:9,topic:'designer-drops'},{index:1,topic:'beauty'}]}`, count 3 → `[{index:0,topic:'street-style'}]`); `parsePicks caps at 4`; `parsePicks returns [] for non-object`; `buildDraft builds the exact source entry` (asserts `sources` equals `[{label:'Read the full story',publisher:'Vogue',url:item.link}]`, `published_at` null, `origin` 'auto'); `buildDraft rejects empty body / missing title`; `slugify('Bad Bunny’s BadBo: 2 new colourways!')` → `'bad-bunnys-badbo-2-new-colourways'`; `slugify('!!!')` → `'story'`.
- [ ] **Step 2:** Run `deno test supabase/functions/fashion-news-drafter/draft.test.ts` → FAIL.
- [ ] **Step 3:** Implement `draft.ts`, then `gemini.ts` (not unit-tested; exercised by Task 5 via injected fakes and Task 7 live run).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat(news): draft validation and Gemini pick/write calls`

### Task 5: Drafter run orchestration + Edge Function

**Files:**
- Create: `supabase/functions/fashion-news-drafter/run.ts`, `supabase/functions/fashion-news-drafter/index.ts`
- Test: `supabase/functions/fashion-news-drafter/run.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  - `type DrafterDeps = { now: () => Date; deleteExpiredDrafts: (before: string) => Promise<void>; loadFeeds: () => Promise<{ url: string; publisher: string }[]>; fetchText: (url: string) => Promise<string>; loadSeen: (urls: string[]) => Promise<Set<string>>; markSeen: (urls: string[]) => Promise<void>; unmarkSeen: (urls: string[]) => Promise<void>; pick: (c: FeedItem[]) => Promise<unknown>; write: (i: FeedItem, t: Topic) => Promise<unknown>; slugTaken: (slug: string) => Promise<boolean>; insertDraft: (row: DraftRow) => Promise<void>; notifyEditors: (count: number) => Promise<void> }`
  - `runDrafter(deps: DrafterDeps): Promise<{ considered: number; drafted: number }>`
  - Order: delete drafts with `created_at < now - 5 days` → fetch all feeds (each wrapped; failure = `[]`) → `selectCandidates` → if none return → `pick` → `parsePicks` → `markSeen(all candidate links, normalized)` → for each pick: `write` → `buildDraft` → unique slug (`slugTaken`, then `withSuffix` 2..9) → `insertDraft`; on any failure for that pick `unmarkSeen([its link])` and continue → `notifyEditors(drafted)` only if `drafted > 0`.
  - `index.ts`: POST only; 401 unless `x-fashion-drafter-secret` matches; builds real deps with the service-role client and Expo push (`https://exp.host/--/api/v2/push/send`, tokens = enabled `user_push_tokens` rows of `fashion_editors` users); returns JSON result; on error logs message only and returns 502.

- [ ] **Step 1: Write failing tests** with fake deps: `skips a failing feed and still drafts`; `pick failure marks nothing seen` (pick throws → `markSeen` never called, function rejects); `write failure unmarks only that link`; `invalid pick JSON drafts nothing and does not notify`; `slug collision gets -2 suffix`; `deletes drafts older than 5 days first` (assert `deleteExpiredDrafts` called with ISO of `now - 5d` before `loadFeeds`); `notifies with the drafted count`.
- [ ] **Step 2:** Run `deno test supabase/functions/fashion-news-drafter/run.test.ts` → FAIL.
- [ ] **Step 3:** Implement `run.ts`, then `index.ts`.
- [ ] **Step 4:** Run `deno test supabase/functions/fashion-news-drafter/` → all PASS; `deno check supabase/functions/fashion-news-drafter/index.ts` → OK.
- [ ] **Step 5: Commit** `feat(news): fashion-news-drafter edge function`

### Task 6: App — Drafts tab and push routing

**Files:**
- Create: `src/features/chat/services/fashionDraftsService.ts`
- Modify: `src/features/chat/components/FashionEditorial.tsx` (tab state at line 80, tab bar ~203–210, list ~166, load ~98–103)
- Modify: `src/features/chat/GeminiChatScreen.tsx` (~694–706 param handling, ~4710 props)
- Modify: `App.tsx` (`handleNotificationResponse` ~79–97, cold-start check ~211)
- Modify: `src/types/navigation.ts` (~75)
- Test: `src/features/chat/components/__tests__/FashionEditorial.test.tsx` (extend), `src/features/chat/services/__tests__/fashionDraftsService.test.ts`

**Interfaces:**
- Consumes: RPCs from Task 1.
- Produces:
  - `fashionDraftsService.isEditor(): Promise<boolean>` (rpc `is_fashion_editor`, false on error), `listDrafts(): Promise<Article[]>` (rpc `list_fashion_drafts`), `publish(slug: string): Promise<void>`, `discard(slug: string): Promise<void>` (throw on error).
  - `FashionEditorial` new optional prop `initialTab?: 'latest' | 'following' | 'drafts'`; tab type widens to include `'drafts'`, shown only when `isEditor` is true, label `Drafts (N)`.
  - Navigation param `fashionDrafts?: boolean` (with existing `fashionArticleNonce`); `GeminiChatScreen` opens `FashionEditorial` with `initialTab='drafts'`.
  - `App.tsx`: notification data `fashionDrafts === true` navigates like `openFashionArticle` but with `{ fashionDrafts: true, fashionArticleNonce: Date.now() }`.

- [ ] **Step 1: Write failing tests:**
  - service: `isEditor returns false when rpc errors`; `publish calls publish_fashion_article with p_slug`.
  - editorial: `non-editors see no Drafts tab`; `editors see Drafts (2) and the draft preview with age text`; `Publish removes the draft from the list`; `Discard asks for confirmation before calling discard`; `Latest excludes rows with null published_at` (mock articles query returns one draft row → not rendered).
- [ ] **Step 2:** Run `npx jest src/features/chat/components/__tests__/FashionEditorial.test.tsx src/features/chat/services/__tests__/fashionDraftsService.test.ts` → FAIL.
- [ ] **Step 3:** Implement service, tab, preview (reuse the existing article view; add `Drafted N days ago`, Publish and Discard buttons; Discard uses `Alert.alert` confirm), `published_at not null` defensive filter on the articles query, navigation param and push routing.
- [ ] **Step 4:** Run the same jest command → PASS; `npx tsc --noEmit` → no new errors.
- [ ] **Step 5: Commit** `feat(news): editor Drafts tab with publish and discard`

### Task 7: Rollout (production, each step confirmed with the owner)

- [ ] **Step 1:** Confirm → generate a random secret, set `FASHION_DRAFTER_SECRET` (MCP `create_edge_function_secret` or `supabase secrets set`).
- [ ] **Step 2:** Confirm → deploy `fashion-news-drafter` with `verify_jwt: false`.
- [ ] **Step 3:** Confirm → one manual run (`curl -X POST` with the secret header). Expected JSON `{ considered: >0, drafted: 1..4 }`. Review the drafts with MCP `execute_sql` (`select slug, topic_slug, title, summary, body from fashion_articles where published_at is null`) and show them to the owner; check each source link opens.
- [ ] **Step 4:** Confirm → create cron via MCP `execute_sql`: `select cron.schedule('fashion-news-drafter', '0 13 * * 1,4', $$ select net.http_post(url := '<project url>/functions/v1/fashion-news-drafter', headers := jsonb_build_object('x-fashion-drafter-secret', '<secret>', 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 150000) $$);` (13:00 UTC = 08:00 Toronto in winter, 09:00 in summer — accepted). Verify `select jobname, schedule from cron.job`.
- [ ] **Step 5:** Confirm → switch on the weekly roundup: set `FASHION_ROUNDUP_SECRET`, deploy `fashion-roundup` with `verify_jwt: false`, cron `'*/5 * * * *'` posting with header `x-fashion-roundup-secret`. Verify one manual call returns `{ submitted: 0 }` (or a count on Friday after noon Toronto).
- [ ] **Step 6:** Update `docs/ACTIVE_APP_CONTEXT.md` (Fashion News section: drafter, feeds table, editors, Drafts tab, both crons) and `.claude/CLAUDE.md` Active Edge Functions list (`fashion-news-drafter`, `fashion-roundup`). Commit `docs(news): automatic drafts and roundup are live`.
- [ ] **Step 7:** Leave the app change for the owner's next batched TestFlight build (do not start a build unless asked).
