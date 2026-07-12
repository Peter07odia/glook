# Brand Selection — Instant Load + Selected-Brands Chip Row

Date: 2026-07-12
Status: Approved by user (chip row chosen over bottom sheet; auto-expand rule delegated)

## Problems (user-reported)

1. "4 brands selected" gives no way to see WHICH brands are selected, or to
   unselect from there — the fisheye cluster hides selections that are
   off-center.
2. The brands step is slow to open ("Loading brands...") — user wants it
   already there when they arrive.

## Root cause of slowness (verified)

- `brandsService.fetchBrands()` runs `select('*')` on `public.brand`
  (248 rows / 104kB — tiny) with NO caching, and the fetch starts only when
  the step mounts. Every visit pays a full Supabase round-trip at the worst
  moment. Then ~31 featured logo images load from the network.

## Design

### A. Cached brand data (brandsService.ts)

- New `getBrandsCached()`: in-memory promise cache (dedupes concurrent
  calls) + AsyncStorage persistence (`brands_cache_v1`) with
  stale-while-revalidate — cached list returns immediately; if older than
  24h a background refresh updates memory + storage silently. Network errors
  during background refresh are swallowed.
- Query narrowed to the columns the UI uses: `id, "Brand Name",
  "Public URL", category`. `Brand` interface's `'Logo Filename'` and
  `'HTML Image Link'` become optional (verified: no consumer reads them).
- `FEATURED_BRANDS` moves from `BrandSelection.tsx` to `brandsService.ts`
  (exported; component imports it back).
- New `prefetchBrands()`: awaits `getBrandsCached()`, then warms the
  featured brands' logo URLs via expo-image `Image.prefetch(urls)`.
  Best-effort — all failures swallowed.
- Existing `fetchBrands()` stays for any future filtered use; component
  stops calling it.

### B. Prefetch at onboarding start

- `OnboardingFlow` fires `void prefetchBrands()` in a mount `useEffect`.
  Steps 1–3 take a user ~30s; the fetch takes ~1s — by step 4 the data and
  logos are warm, so the cluster renders instantly.
- SettingsModal's BrandSelection benefits automatically via the
  AsyncStorage cache.

### C. Selected-brands chip row (BrandSelection footer)

- The "N brands selected" footer text becomes tappable and gains a chevron
  (`▾` collapsed / `▴` expanded). Tapping toggles a horizontal scrollable
  chip strip directly above it.
- Each chip: brand name + `×`; tapping the chip calls the same
  `toggleBrand(name)` the discs use (single source of selection state).
- Auto-expand rule (decided): strip starts EXPANDED when the component
  mounts with `initialSelectedBrands` non-empty (returning user reviewing
  past picks); starts collapsed during fresh selection. Manual taps control
  it afterwards.
- At 0 selected the strip and count disappear (existing "Optional — drag
  around..." hint shows, unchanged).

## Not in scope

- No changes to honeycomb/fisheye/gesture code, `onBrandsSelect` contract,
  profile persistence, or navigation.
- No changes to the styles-step work (separate branch).

## Testing

- Unit tests for `getBrandsCached` (memoize, fresh-cache no-network,
  stale-cache background refresh) and `prefetchBrands` (featured URL
  warming), mocking `../supabase` per repo convention and using the global
  AsyncStorage jest mock.
- Source-level tests for component/flow wiring (repo convention).
- Manual: brands step opens instantly on second visit + after fresh
  onboarding walk-through; chip row shows/removes selections.
