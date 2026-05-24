# Discover Feed Lifestyle Imagery — Design

**Status:** Proposed
**Date:** 2026-05-23
**Owner:** Ifeyinwa Odia
**Surface:** `DiscoverScreen` / `discoverFeedService` / `fashion-search` Edge Function

---

## Problem

The Discover ("For You") feed renders product-catalog images — white-background packshots of single SKUs from Google Shopping and Amazon. Users want **lifestyle imagery**: model-worn editorial photos, streetstyle shots, and outfit lookbooks. A lifestyle image is fundamentally different from a product image: it is a composed scene that may contain several garments, where the value to the user is *inspiration* (with optional shoppability through hotspot detection), not a single buyable SKU.

The `hotspotService` + `HotspotImageView` + `ProductPreviewModal` machinery is already built to handle "one image → multiple detected garments → tap to shop." That entire flow is wasted on Shopping product photos and is exactly what lifestyle imagery needs.

## Goal

Make the Discover feed render lifestyle imagery (mixed editorial + street style) end-to-end, without touching the Search surface, Wardrobe, or Try-On flows. Keep the existing card layout, the existing chip rail, and the existing tap-to-hotspot-modal interaction.

## Non-Goals

- Replacing garment-category chips (tops/jeans/hoodies/jackets) with vibe chips. Garment chips stay; query phrasing is rewritten to pull outfit imagery anchored on the named garment. Vibe chips are a follow-up project.
- Pinterest API, brand-lookbook scrapers, or AI-generated imagery. All sources stay within the existing SerpAPI provider.
- Changing the Search surface. Search must continue to return Google Shopping + Amazon results unchanged.
- Adding price/brand attribution to lifestyle cards. Lifestyle results have no reliable price or brand; cards render image-only.
- Domain allow/deny tuning beyond the existing `EXCLUDED_DOMAINS` list in `discoverFeedService`. Filter tuning will be data-driven from production logs in a later pass.

## Current State Audit

This audit reflects the codebase as of 2026-05-23. The work has been partially done in a prior change set but has gaps that prevent end-to-end delivery.

### What already exists

- **Edge Function (`supabase/functions/fashion-search/index.ts`):** Already branches on `surface === 'discover'` (lines 228–267). When the surface is `discover`, it calls SerpAPI's `google_images` engine with query augmentation `"<query> (outfit OR streetstyle OR lookbook)"`, `tbs=isz:l,iar:t` (large, tall/portrait images), and normalizes via `normalizeGoogleImages` (lines 127–148). Returns `source: 'google_images'` items with empty `price`, `brand`, and `priceNumeric: null`.

- **Client cache (`src/services/discoverFeedService.ts`):** Already passes `surface: 'discover'` to `googleCustomSearchService.searchFashionItems` (line 197). Already runs queries phrased for lifestyle ("outfit inspiration", "streetstyle", "lookbook"). Already caches per-surface (SerpAPI cache keys include the surface, line 127 of SerpAPI service).

- **Hotspot pre-warm:** Already fires on cache write for up to 24 unique images (`discoverFeedService.preWarmHotspots`). Designed for lifestyle imagery — one image, multiple garments.

- **Type system:** `SearchResult.source` already includes `'google_images'` (line 29 of `GoogleSearchService.ts`). `price` and `brand` are already optional in the type (lines 22–24). `priceNumeric` is already `number | null`.

### What is broken or missing

1. **Edge Function deploy state is unverified.** The `discover` branch is committed in source but the deployed function may be stale. The MCP `supabase` server can confirm. If the deployed version predates the branch, requests fall through to the default Shopping path.

2. **Card UI assumes product-shape data.** `DiscoverScreen.tsx` renders `item.title` as a 1-line caption (line 199). For lifestyle results the title is often the page title (`"Best fall outfits 2026 — Vogue"`) which reads as noise, or empty. The caption should be conditionally hidden for lifestyle items, leaving an image-only card.

3. **`ProductPreviewModal` is opened with `source: 'web'`** (DiscoverScreen line 230) but the modal's downstream behavior on missing price/brand/url is not audited in this spec — it may render empty rows that look broken. Needs visual verification, possibly a `source: 'lifestyle'` discriminator if the modal needs different layout.

4. **Try-On routing assumes a buyable product.** `handleTryOnPress` (DiscoverScreen lines 101–115) forwards `id, title, image, brand, price, url` to Try-On. For lifestyle items, `brand` and `price` are empty strings and `url` is a page link, not a product link. The downstream behavior on Try-On with this shape is not audited; at minimum the sparkle badge needs to either be hidden on lifestyle cards or the Try-On flow needs to tolerate the missing fields.

5. **Stale client cache from before the surface branch was wired** (`discover_feed_cache_v1`). On existing installs the cache holds Shopping results until its 12h TTL expires, its weekKey rolls, or the user's onboarding profile hash changes. No code path forces a clear. Needs a one-time bust mechanism — most cleanly a cache key bump to `discover_feed_cache_v2`.

6. **`hashString` collision in `mapFashionSearchResults`.** Result IDs are `serp_${hashString(url)}` (line 24 of SerpAPI service). Lifestyle results from `google_images` often have the page URL repeated across results (e.g. a Vogue article URL appears in `link` for every image scraped from that page). This can cause `keyExtractor` collisions in the `FlatList`. Needs an index-fold or image-URL fallback.

---

## Design

### Architecture

The lifestyle imagery pipeline is already wired server-side and client-side. The remaining work is a verification pass plus three UI-side gap fixes. No new services, no new Edge Functions, no schema changes.

```
DiscoverScreen
  └─ discoverFeedService.getFeed()
       └─ googleCustomSearchService.searchFashionItems(query, { surface: 'discover' })
            └─ SerpAPISearchService.search(query, ..., { surface: 'discover' })
                 └─ fashion-search Edge Function (surface === 'discover')
                      └─ SerpAPI engine=google_images
                           └─ normalizeGoogleImages → source: 'google_images'
```

All boxes in this diagram exist. The spec covers:

1. **Verify the deploy** — confirm the live Edge Function contains the `discover` branch.
2. **Bust the legacy client cache** — bump `CACHE_KEY` to `discover_feed_cache_v2` so existing installs don't keep serving stale Shopping results.
3. **Fix the card UI for lifestyle shape** — hide the caption when the item has no meaningful title (or when `source === 'google_images'`).
4. **Audit `ProductPreviewModal` rendering for missing fields** — fix any broken-looking empty states. Add a `source: 'lifestyle'` discriminator only if the modal genuinely needs branching layout.
5. **Decide Try-On affordance on lifestyle cards** — either hide the sparkle badge for lifestyle items, or confirm Try-On tolerates missing brand/price/url and a non-product URL.
6. **Fix the ID collision risk** — when the URL repeats across results, fall back to hashing `image + index` to keep keys unique.

### Components & Files Touched

| File | Change | Risk |
|---|---|---|
| `supabase/functions/fashion-search/index.ts` | Verify deployed state; redeploy if drift | Low (verify-only path) |
| `src/services/discoverFeedService.ts` | Bump `CACHE_KEY` to `_v2` | Trivial |
| `src/components/screens/DiscoverScreen.tsx` | Hide caption for lifestyle items; decide sparkle badge behavior | Low (presentation only) |
| `src/components/ui/ProductPreviewModal.tsx` | Audit rendering for empty price/brand/url; tighten empty-state handling if needed | Low–Medium (touch-test against existing Search modal usage) |
| `src/services/search/SerpAPISearchService.ts` | Strengthen `id` generation to handle URL collisions across image-engine results | Low |

The Search surface is **not touched**. SearchScreen continues to call the same service with `surface: 'search'` (default) and continues to receive Shopping + Amazon results.

### Data Flow & Item Shape

For `surface === 'discover'`, items come back shaped as:

```ts
{
  id: 'serp_<hash>',          // hardened against URL collisions
  title: '<page title>',      // often noisy; UI hides
  brand: '',                  // always empty
  price: '',                  // always empty
  priceNumeric: null,
  image: '<image url>',       // load-bearing
  url: '<source page url>',   // page, not a product
  source: 'google_images',
  merchant: '<source domain>', // e.g. "vogue.com"
}
```

The Discover feed treats `source === 'google_images'` as the lifestyle discriminator. The `image` field is the only load-bearing piece for the grid; everything else is optional / hidden.

### Filtering

Day-one filtering uses only the existing `EXCLUDED_DOMAINS` and `NOISE_TITLE_PATTERNS` in `discoverFeedService.isNoiseResult`. No new domain bias. Filter tuning is explicitly a follow-up driven by real production output, not guesswork.

### Caching

- **Server-side:** SerpAPI service cache continues to key by surface (`serpapi_search_discover_<query>_...`), 1h TTL. Already correct.
- **Client-side:** `discoverFeedService` 12h cache, invalidated on profile-hash change or week roll. The cache key bumps to `discover_feed_cache_v2` to force one-time eviction on update. No code change to TTL or invalidation logic.

### Error Handling

No new error paths. The existing `Promise.allSettled` in `discoverFeedService.doFetch` continues to tolerate per-category failures. If `google_images` returns zero results for a category (more likely than Shopping because image queries are less forgiving), that category renders the empty state already implemented in `DiscoverScreen` (lines 205–217).

### Tap Behavior

Unchanged. Tapping an image opens `ProductPreviewModal` with `enableHotspotInspection`. Hotspot pre-warm has already populated detections in the background. Tapping a hotspot dot inside the modal triggers a downstream Shopping query for that detected garment — which is the bridge from inspiration (lifestyle photo) to buyable SKU.

### Try-On Affordance Decision

Open question to resolve during implementation. Two viable answers:

- **Option 1 (recommended):** Hide the sparkle badge for `source === 'google_images'` cards. Rationale: try-on against a full outfit photo is conceptually different from try-on against a single product; without a SKU, the Try-On flow has to use the lifestyle image as a reference, which is a different prompt to Gemini. Hiding the badge prevents a confused-state interaction until a real "try the whole outfit" flow exists.
- **Option 2:** Keep the badge; verify Try-On tolerates lifestyle-shape items and routes the image as a reference outfit. Higher coverage but requires verifying the Try-On code path.

The implementation plan should test Option 2 first; fall back to Option 1 if Try-On breaks on missing fields.

---

## Testing

- **Manual verification (golden path):** Cold-load Discover, scroll each chip category, confirm imagery looks like outfit/streetstyle/lookbook shots and not white-background packshots. Tap a card, confirm hotspot dots appear in the modal. Tap a dot, confirm the downstream Shopping search returns SKUs.
- **Manual verification (regression):** Open Search, confirm shopping results unchanged. Open Wardrobe + Try-On, confirm no regression.
- **Manual verification (cache bust):** Install over an existing build with cached Shopping-shape data, confirm first Discover open returns lifestyle imagery (not the stale cache).
- **Edge Function spot-check:** Use Supabase MCP to confirm the deployed `fashion-search` matches the source on `main`.
- **No new unit tests** — the change is configuration + presentation. Existing `discoverWardrobePreparation.test.ts` continues to cover the wardrobe-prep path. If `ProductPreviewModal` gains a `source: 'lifestyle'` branch, add a render test.

---

## Risks & Open Questions

1. **Image quality variance.** Day-one loose filtering may return inconsistent imagery — some shots, some Pinterest-quality memes. Mitigation: ship, observe production output, tighten `EXCLUDED_DOMAINS` from real data.
2. **CDN hot-link blocking.** Some publishers block hot-linking their images from a non-browser user-agent on a mobile device. SerpAPI returns the `original` URL when available; if these fail to load in the React Native `Image`, fall back to `thumbnail` (SerpAPI provides both). This may need a client-side `onError` fallback in `HotspotImageView`. Defer to follow-up unless verified broken.
3. **Hotspot quality on lifestyle shots.** `hotspotService` was prototyped against varied image inputs but may produce noisier dots on busy editorial scenes. The grid hides dots, so this only affects the modal experience. Defer to follow-up.
4. **Legal posture on displaying editorial imagery in-app.** Pulling Vogue/Harper's images into a third-party app surface is not the same as Shopping results, which carry implicit display rights. This is out of scope for the engineering spec but flagged here so it isn't forgotten before any user-visible launch.
