# Glook Finder — Photo Search UX + Result Quality

**Date:** 2026-07-24
**Status:** Approved by user (design conversation)

## Problem

Photo search (reverse image search via SerpAPI Google Lens) works but has two gaps:

1. **Result quality.** The `lens-image-search` Edge Function queries SerpAPI with
   `type=products` first and only falls back to `visual_matches` when products
   returns nothing. The SerpAPI playground shows raw visual matches, so the app
   never surfaces the *exact* garment (Pinterest/Instagram/brand-site hits) that
   the playground finds — only lookalike products. Users perceive this as
   "wrong results."
2. **Presentation.** The uploaded photo is shown as a small chip
   ("Matches for your photo") and results render in the uniform 2-column grid
   with brand/title/price overlays — the brand often renders as "UNKNOWN"
   because `products`-type SerpAPI results don't reliably fill the merchant
   field. The user wants a Google Lens-style experience branded "Glook Finder."

## Goals

- Photo-search results lead with exact/visual matches (playground parity), then
  similar buyable products.
- The uploaded photo displays as a Lens-style hero card: dark rounded card,
  soft shadow, white hotspot dot(s) on the detected garment, "Glook Finder"
  branding.
- Results render as image-only staggered masonry cards (Discover screen style).
- Text search and Trending are unchanged.

## Non-Goals

- Tappable hotspots that re-crop or refine the search (dots are decorative in
  v1; tapping a dot does nothing).
- Changes to text-search providers, Discover feed, or hotspot detection
  backend.
- New screens or navigation routes.

## Design

### 1. Edge Function: merge exact matches with products

`supabase/functions/lens-image-search/index.ts`:

- Run **two SerpAPI calls in parallel**: `type=visual_matches` and
  `type=products` (today: sequential `products` then conditional fallback).
- Merge order: visual matches first, then products; dedupe by `link`
  (first occurrence wins).
- Keep the existing mapping, `url && image` filter, and `limit` cap
  (default 24, max 40).
- Failure of either call degrades gracefully: whichever list resolved is used;
  both failing returns an empty list (existing behavior).
- Cost trade-off (accepted by user): every photo search now spends 2 SerpAPI
  credits instead of 1–2, in exchange for exact-match hits and lower latency
  (parallel instead of sequential worst case).

### 2. Client: Glook Finder photo mode (Google Lens layout)

`src/components/screens/SearchScreen.tsx` — photo-search mode only
(`queryImageUri != null`). Revised 2026-07-24 after on-device review: the
first pinned-hero layout was replaced with the full Lens pattern.

- The search bar and back arrow are replaced by a dark title bar: centered
  "Glook Finder", ✕ on the right (reuses `clearImageSearch`; clearing
  returns to the normal search screen).
- The query photo renders on a dark full-screen backdrop (`#0B0F1A`),
  absolutely positioned in the top ~42% of the screen.
  `HotspotImageView` overlays hotspot dots: after `searchByImageUri`
  returns `uploadedImageUrl`, `hotspotService` detection runs in the
  background; dots fade in when it lands. Detection failure or zero
  hotspots → plain photo, no error surfaced. `onHotspotPress` is not
  wired (decorative).
- Results live in a white rounded-top sheet that scrolls OVER the photo:
  a transparent ScrollView whose content starts `FINDER_SHEET_TOP` below
  the header, so scrolling drags the sheet up across the photo — no
  bottom-sheet library. The sheet contains a drag-handle bar, a compact
  pill with the query thumbnail ("Matches for your photo"), then the
  masonry results (or the loading skeleton / empty message while
  searching).
- Detection state lives in SearchScreen alongside `queryImageUri` and is
  cleared by `clearImageSearch`.

### 3. Client: staggered image-only results

- In photo-search mode, replace the 2-column `FlatList` with the Discover
  masonry pattern: `splitMasonryColumns` from
  `src/components/screens/discoverMasonryLayout.ts`, two columns inside the
  existing scroll container, natural aspect-ratio cards
  (`resolveMasonryAspectRatio`).
- Cards are image-only: image + existing like/heart badge. No brand, title,
  or price text on the card (removes the "UNKNOWN" label problem).
- Tap opens the existing `ProductPreviewModal` (title, price, buy link,
  try-on, add-to-wardrobe all live there, unchanged).
- Pull-to-refresh is disabled in photo-search mode (a re-run would spend 2
  more SerpAPI credits). "Load more" is hidden in photo-search mode (Lens
  results are a single page).
- Text search and Trending keep the current `FlatList` grid untouched.

### 4. Error handling

- Upload/search errors: unchanged (alert + clear `queryImageUri`).
- Hotspot detection is fire-and-forget; it never blocks or fails the search.
- Edge Function: one SerpAPI type failing does not fail the request.

### 5. Testing

- Edge-function merge logic extracted so ordering/dedupe is unit-testable:
  visual-first order, dedupe by link, one-side-failed degradation.
- Client: pure-logic tests following the `discoverMasonryLayout.test.ts` /
  existing SearchScreen test patterns — photo-mode selects masonry rendering,
  chip replaced by hero card, load-more suppressed in photo mode.
- Manual on-device verify: camera + library flows (per repo rule, camera on a
  physical device).

## Affected files

| File | Change |
| --- | --- |
| `supabase/functions/lens-image-search/index.ts` | Parallel dual-type SerpAPI query, visual-first merge/dedupe |
| `src/components/screens/SearchScreen.tsx` | Glook Finder hero card, photo-mode masonry, hide load-more |
| `src/components/screens/discoverMasonryLayout.ts` | Reused as-is (import only) |
| `src/components/ui/HotspotImageView.tsx` | Reused as-is |
| `src/services/hotspotService.ts` | Reused as-is |
| `src/services/reverseImageSearchService.ts` | Already returns `uploadedImageUrl`; no change expected |
| New tests | Edge merge logic + SearchScreen photo-mode logic |
