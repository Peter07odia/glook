# Discover Feed Lifestyle Imagery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Discover ("For You") feed render lifestyle imagery (mixed editorial + street style) end-to-end by closing gaps in an already-half-wired pipeline — without touching Search, Wardrobe, or Try-On flows.

**Architecture:** The `fashion-search` Edge Function already branches on `surface === 'discover'` to call SerpAPI's `google_images` engine. `discoverFeedService` already passes `surface: 'discover'`. The remaining work is: (1) verify the Edge Function deploy is current, (2) bust the stale client cache, (3) fix the mapper so image-source items don't fabricate `brand: 'Unknown'`, (4) harden result IDs against URL collisions, (5) hide caption + sparkle badge on lifestyle cards, (6) tighten `ProductPreviewModal` empty-state rendering, (7) device test.

**Tech Stack:** React Native 0.81 + Expo SDK 54, TypeScript, Supabase Edge Functions (Deno), SerpAPI (via Edge Function), AsyncStorage, Jest, `npx tsc --noEmit` for typechecking.

**Spec:** `docs/superpowers/specs/2026-05-23-discover-lifestyle-imagery-design.md`

---

## File Map

| File | Role |
|---|---|
| `supabase/functions/fashion-search/index.ts` | Edge Function with `surface === 'discover'` branch — verify deployed |
| `src/services/discoverFeedService.ts` | Client cache; needs `CACHE_KEY` bump |
| `src/services/search/SerpAPISearchService.ts` | Mapper; needs `brand` empty-string preservation + ID collision fix |
| `src/services/search/__tests__/SerpAPISearchService.test.ts` | **New** focused unit test file for mapper behavior |
| `src/components/screens/DiscoverScreen.tsx` | Hide caption + sparkle badge for lifestyle items |
| `src/components/ui/ProductPreviewModal.tsx` | Audit empty-state rendering for items without price/brand/url |

---

## Task 1: Verify Edge Function deploy state

**Files:**
- Inspect: `supabase/functions/fashion-search/index.ts` (already on disk, line 228-267 has `surface === 'discover'` branch)
- Compare against: deployed Supabase Edge Function

This task is verification-only — no code changes if deploy is current. If stale, redeploy.

- [ ] **Step 1: Confirm the local file has the discover branch**

Run:
```bash
grep -n "surface === 'discover'" /Users/ifyodia/colorsoflife/supabase/functions/fashion-search/index.ts
```
Expected: one line with the conditional (around line 231).

- [ ] **Step 2: Fetch the deployed Edge Function source via Supabase MCP**

Use the `mcp__supabase__get_edge_function` tool to fetch the deployed `fashion-search` function. Inspect the returned source for `surface === 'discover'`.

- [ ] **Step 3: If the deployed version is missing the branch, redeploy**

Use `mcp__supabase__deploy_edge_function` with the contents of the local `fashion-search/index.ts`. Confirm success.

If the deployed version already contains the branch, skip the redeploy and continue to Task 2.

- [ ] **Step 4: Smoke-test the discover surface end-to-end with a single curl-equivalent**

Run a one-liner that invokes the function with `surface: 'discover'` and prints the first result's `source` field. Confirm it is `google_images`, not `google_shopping`.

```bash
node -e "
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });
const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
);
(async () => {
  const { data: { session } } = await supabase.auth.signInWithPassword({
    email: process.env.SMOKE_TEST_EMAIL,
    password: process.env.SMOKE_TEST_PASSWORD,
  });
  const { data, error } = await supabase.functions.invoke('fashion-search', {
    body: { query: 'streetstyle outfits', num: 3, surface: 'discover' },
  });
  if (error) { console.error('ERROR', error); process.exit(1); }
  console.log('first result source:', data?.results?.[0]?.source);
  console.log('sources summary:', data?.sources);
})();
"
```
Expected stdout: `first result source: google_images` and `sources summary: { google_images: N }`.

If you do not have smoke-test credentials, skip this step and rely on manual device verification in Task 7.

- [ ] **Step 5: No commit needed**

This task is verify-only. Proceed to Task 2.

---

## Task 2: Bump client cache key to force one-time eviction

**Files:**
- Modify: `src/services/discoverFeedService.ts:44`

- [ ] **Step 1: Open the file and locate the cache key**

The current line 44 reads:
```ts
const CACHE_KEY = 'discover_feed_cache_v1';
```

- [ ] **Step 2: Change the key to v2**

Edit line 44 to:
```ts
const CACHE_KEY = 'discover_feed_cache_v2';
```

No other code changes. The 12h TTL, profile-hash invalidation, and week-key rotation logic all stay identical — they key off the new constant automatically.

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors. (Pre-existing errors in unrelated files, if any, are not introduced by this change.)

- [ ] **Step 4: Commit**

```bash
git add src/services/discoverFeedService.ts
git commit -m "fix(discover): bump cache key to v2 to evict stale shopping-shape results

Existing installs cached product-catalog results from before the
surface=discover branch was wired in fashion-search. Bumping the
client cache key forces a one-time eviction on update so users see
lifestyle imagery immediately instead of waiting 12h for TTL."
```

---

## Task 3: Fix the mapper so image-source items preserve empty brand

**Files:**
- Create test: `src/services/search/__tests__/SerpAPISearchService.test.ts`
- Modify: `src/services/search/SerpAPISearchService.ts:23-38`

The Edge Function returns lifestyle results with `brand: ''`. The current mapper line 26 (`brand: (item.brand as string) || 'Unknown'`) replaces empty strings with `'Unknown'`, which makes the "hide caption when no brand" check in the UI fail. Fix the mapper to preserve empty `brand`/`price` when the source is `google_images`.

- [ ] **Step 1: Create the test file with the failing test**

Create `src/services/search/__tests__/SerpAPISearchService.test.ts`:

```ts
import { mapFashionSearchResults } from '../SerpAPISearchService';

describe('mapFashionSearchResults', () => {
  describe('with shopping-source items', () => {
    it('falls back to "Unknown" when brand is missing', () => {
      const results = mapFashionSearchResults(
        [{ title: 'Black Tee', url: 'https://shop.example/tee', source: 'google_shopping', brand: undefined }],
        'tee',
      );
      expect(results[0].brand).toBe('Unknown');
    });
  });

  describe('with image-source items', () => {
    it('preserves empty brand for google_images results', () => {
      const results = mapFashionSearchResults(
        [{ title: 'Outfit', url: 'https://vogue.com/article', source: 'google_images', brand: '' }],
        'outfit',
      );
      expect(results[0].brand).toBe('');
    });

    it('preserves empty price for google_images results', () => {
      const results = mapFashionSearchResults(
        [{ title: 'Outfit', url: 'https://vogue.com/article', source: 'google_images', price: '' }],
        'outfit',
      );
      expect(results[0].price).toBeUndefined();
    });
  });

  describe('id generation', () => {
    it('produces unique ids even when items share the same url', () => {
      const sharedUrl = 'https://vogue.com/best-outfits';
      const results = mapFashionSearchResults(
        [
          { title: 'A', url: sharedUrl, image: 'https://img/a.jpg', source: 'google_images' },
          { title: 'B', url: sharedUrl, image: 'https://img/b.jpg', source: 'google_images' },
          { title: 'C', url: sharedUrl, image: 'https://img/c.jpg', source: 'google_images' },
        ],
        'outfits',
      );
      const ids = results.map((r) => r.id);
      expect(new Set(ids).size).toBe(3);
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --testPathPattern=SerpAPISearchService --runInBand`
Expected: All three image-source tests FAIL. Shopping-source test PASSES.
- "preserves empty brand" fails because current code substitutes `'Unknown'`.
- "preserves empty price" fails because empty string is currently passed through then `|| undefined` produces undefined for empty — actually this one may pass; if it does, leave it as a regression guard.
- "produces unique ids" fails because `hashString(url)` is identical when URLs match.

- [ ] **Step 3: Implement the mapper fix**

Replace lines 23-38 of `src/services/search/SerpAPISearchService.ts` with:

```ts
  return items.map((item, index) => {
    const source = item.source as SearchResult['source'] | undefined;
    const isImageResult = source === 'google_images';
    const rawUrl = (item.url as string) || '';
    const rawImage = (item.image as string) || '';
    // Image-source results frequently repeat the same page URL across many
    // images scraped from one article. Fold image URL + index into the hash
    // so FlatList keyExtractor never sees duplicates.
    const idSeed = isImageResult
      ? `${rawUrl}|${rawImage}|${index}`
      : rawUrl || `${query}_${index}`;
    const rawBrand = (item.brand as string | undefined) ?? '';
    return {
      id: `serp_${hashString(idSeed)}`,
      title: (item.title as string) || '',
      // For image-source items, preserve empty brand so the UI can hide the
      // caption row. For shopping items, fall back to "Unknown" to keep the
      // existing Search UI behavior unchanged.
      brand: isImageResult ? rawBrand : (rawBrand || 'Unknown'),
      price: (item.price as string) || undefined,
      priceNumeric: typeof item.priceNumeric === 'number' ? item.priceNumeric : null,
      image: rawImage || undefined,
      url: rawUrl,
      description: (item.title as string) || undefined,
      siteName: (item.merchant as string) || (item.source as string) || '',
      merchant: (item.merchant as string) || undefined,
      source,
      rating: typeof item.rating === 'number' ? item.rating : null,
      reviewCount: typeof item.reviewCount === 'number' ? item.reviewCount : null,
      delivery: (item.delivery as string) || undefined,
    };
  });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- --testPathPattern=SerpAPISearchService --runInBand`
Expected: All four tests PASS.

- [ ] **Step 5: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/services/search/SerpAPISearchService.ts src/services/search/__tests__/SerpAPISearchService.test.ts
git commit -m "fix(search): preserve empty brand and dedupe ids for google_images results

The mapper used to substitute brand:'Unknown' whenever brand was empty,
which made the Discover UI render misleading captions for lifestyle
images. Also, page URLs repeat across many images scraped from one
article, causing FlatList keyExtractor collisions. Image-source items
now preserve empty brand/price and fold the image URL + index into
the id hash to keep keys unique. Shopping-source behavior is unchanged."
```

---

## Task 4: Hide caption and sparkle badge for lifestyle cards in DiscoverScreen

**Files:**
- Modify: `src/components/screens/DiscoverScreen.tsx:177-204` (the FlatList `renderItem`)

The card currently renders the caption whenever `item.title` exists and always renders the sparkle badge. For lifestyle items (`source === 'google_images'`) we want an image-only card with no Try-On affordance.

- [ ] **Step 1: Locate the renderItem block**

Read `src/components/screens/DiscoverScreen.tsx` lines 177-204. The block currently reads:

```tsx
renderItem={({ item }) => (
  <View style={styles.cardWrap}>
    <View style={styles.cardMedia}>
      <HotspotImageView
        imageUrl={item.image}
        hotspots={[]}
        onImagePress={() => handleImagePress(item)}
        style={{ width: CARD_WIDTH }}
      />
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Try on ${item.title}`}
        activeOpacity={0.82}
        onPress={() => handleTryOnPress(item)}
        style={styles.tryOnBadge}
      >
        <Sparkles size={17} color={colors.text.primary} />
      </TouchableOpacity>
    </View>
    {item.title ? (
      <AppText variant="small" color="secondary" style={styles.cardCaption} numberOfLines={1}>
        {item.title}
      </AppText>
    ) : null}
  </View>
)}
```

- [ ] **Step 2: Replace the renderItem block with a source-aware version**

Replace lines 177-204 with:

```tsx
renderItem={({ item }) => {
  // Lifestyle items (google_images) have no SKU — no brand, no price,
  // and the url points at a publisher article rather than a product.
  // Render image-only: no caption, no Try-On affordance. Buyability
  // still happens via tap -> ProductPreviewModal -> hotspot dot.
  const isLifestyle = item.source === 'google_images';
  const showCaption = !isLifestyle && Boolean(item.title);
  return (
    <View style={styles.cardWrap}>
      <View style={styles.cardMedia}>
        <HotspotImageView
          imageUrl={item.image}
          hotspots={[]}
          onImagePress={() => handleImagePress(item)}
          style={{ width: CARD_WIDTH }}
        />
        {isLifestyle ? null : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Try on ${item.title}`}
            activeOpacity={0.82}
            onPress={() => handleTryOnPress(item)}
            style={styles.tryOnBadge}
          >
            <Sparkles size={17} color={colors.text.primary} />
          </TouchableOpacity>
        )}
      </View>
      {showCaption ? (
        <AppText variant="small" color="secondary" style={styles.cardCaption} numberOfLines={1}>
          {item.title}
        </AppText>
      ) : null}
    </View>
  );
}}
```

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add src/components/screens/DiscoverScreen.tsx
git commit -m "feat(discover): image-only cards for lifestyle items

Lifestyle results from google_images have no brand/price and a
non-product url, so the Try-On entrypoint can't fulfill its promise
and the caption would be article-page noise. Hide the caption and
the sparkle badge for source === 'google_images'. Buyability still
flows via tap -> hotspot modal -> per-garment Try-On."
```

---

## Task 5: Tighten ProductPreviewModal empty-state rendering for lifestyle items

**Files:**
- Modify: `src/components/ui/ProductPreviewModal.tsx` (specific lines identified during inspection in Step 1)

The modal was built assuming Shopping product shape. For lifestyle items (no `price`, empty `brand`, page URL not product URL), some sections render misleading or broken empty states. The fix: detect lifestyle items by `(!product.price && !product.brand)` and hide the affected sections. **Do not** add a new `source` value — keep the prop type unchanged.

- [ ] **Step 1: Read the file and find every render of product.brand, product.price, or product.url**

Run:
```bash
grep -n "product\.price\|product\.brand\|product\.url" /Users/ifyodia/colorsoflife/src/components/ui/ProductPreviewModal.tsx
```

For each match, classify it as:
- (a) **render** (rendered to UI — must be guarded)
- (b) **action** (used in handler logic, e.g. share/open url — already guarded by `if (product.url)` or similar)
- (c) **search input** (used to build a search term — empty string is harmless)

You only need to change category (a).

- [ ] **Step 2: Add a derived flag at the top of the component body**

Find the start of the component body (just inside the `function ProductPreviewModal(...)` or `const ProductPreviewModal: React.FC<...> = (...) => {`). Add immediately after the destructure of `product` from props:

```ts
// Lifestyle items (Discover feed, google_images source) arrive without
// price or brand and with a page URL instead of a product URL. We hide
// price/brand chips and the "Open product page" CTA in that case so the
// modal doesn't render misleading empty rows. Hotspot inspection (which
// is the whole point of opening this modal from Discover) is unaffected.
const isLifestyleItem = !product.price && !product.brand;
```

- [ ] **Step 3: Guard each (a)-category render with !isLifestyleItem**

For each render of `product.price`, `product.brand`, or `product.url` that you classified as category (a) in Step 1, wrap it with a conditional. Pattern:

```tsx
// Before:
<AppText>{product.brand}</AppText>

// After:
{isLifestyleItem ? null : <AppText>{product.brand}</AppText>}
```

For grouped rows (e.g. a "product info" row containing brand + price + an "Open product page" button), guard the whole row at the wrapper, not each child. Look for the wrapping `View` that contains the product metadata block and guard at that level.

If a section renders text like `${product.brand} • ${product.price}`, the entire string becomes `" • "` for lifestyle items — guard the whole block, not individual fields.

- [ ] **Step 4: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 5: Visual smoke check on a real device or simulator**

This step is mandatory. The modal has 1859 lines and lots of layout nesting; the only way to confirm no broken empty states slipped through is to actually open it.

Run:
```bash
npm start
```
Then in the app: Discover tab → tap any image → confirm:
- No empty "$" or stray dot/bullet characters where price/brand would be.
- No "Open product page" button (or equivalent CTA that needs a product URL).
- Hotspot dots still appear over the image.
- The "More like this" button still works (it uses category, not brand-derived data).

If any broken-looking empty row remains, return to Step 3 and add another guard. Repeat until visual is clean.

- [ ] **Step 6: Regression check Search**

In the same running app session: Search tab → enter any query → tap a result. Confirm the modal renders fully (brand, price, "Open product page" button, ratings, etc.) for Shopping results. The `isLifestyleItem` flag is false for Shopping items, so all the original rendering should be intact.

- [ ] **Step 7: Commit**

```bash
git add src/components/ui/ProductPreviewModal.tsx
git commit -m "fix(modal): hide product-shape UI for lifestyle items

Lifestyle items (Discover feed) have no price, brand, or product URL.
The modal used to render empty chips and a non-functional 'Open product
page' CTA in that case. Detect lifestyle items by absence of price+brand
and guard the affected render blocks. Shopping-result rendering is
unchanged because the flag is false when those fields are present."
```

---

## Task 6: Full-flow device verification

**Files:**
- None (verification only)

- [ ] **Step 1: Cold-start the app on a real device**

Run: `npm run ios` (or `npm run android`). Force-quit and reopen the app once if needed to ensure no in-memory cache from a prior session.

- [ ] **Step 2: Discover tab — visual confirmation per category**

For each chip in order (`for you`, `trendin'`, `tops`, `trousers`, `jeans`, `hoodies`, `jackets`):
- Tap the chip.
- Visually confirm the grid shows model-worn / outfit / streetstyle imagery — **not** white-background packshots.
- Confirm cards are image-only (no caption text, no sparkle badge).
- If a category is empty, pull to refresh; if still empty, log it but do not block.

- [ ] **Step 3: Tap-to-hotspot flow**

- Tap any image card.
- Confirm `ProductPreviewModal` opens with the lifestyle image.
- Wait up to 2s for hotspot dots to appear (pre-warm should have already populated; if cold, the modal triggers detection on open).
- Tap a hotspot dot.
- Confirm a Shopping-style results carousel appears below with actual products.
- Tap a result; confirm it routes to existing Shopping product UI (Try-On entrypoint per garment).

- [ ] **Step 4: Pull-to-refresh**

- On the Discover grid, pull down to refresh.
- Confirm new lifestyle imagery loads (may be similar — SerpAPI caches the same query for 1h server-side — but the grid should re-render without error).

- [ ] **Step 5: Search regression**

- Switch to Search tab.
- Enter "black jeans" or any query.
- Confirm Shopping results render with prices, brands, "Open product page" button — full original behavior.

- [ ] **Step 6: Wardrobe + Try-On regression**

- Switch to Wardrobe.
- Confirm existing wardrobe items render normally.
- Open Try-On for any wardrobe item; confirm the flow is unchanged.

- [ ] **Step 7: CDN hot-link check**

While scrolling Discover, watch for blank/grey cards where an image failed to load. If you see more than ~10% of images failing to load:
- This indicates the CDN hot-link blocking risk flagged in the spec.
- File a follow-up issue noting the failure rate; do not patch in this plan.
- If failure rate is <10%, accept and move on.

- [ ] **Step 8: Commit a verification note**

If everything passes:

```bash
git commit --allow-empty -m "chore(discover): manual device verification passed

Verified on [device + iOS version]:
- Discover renders lifestyle imagery across all categories
- Tap -> hotspot modal -> per-garment shopping flow works
- Search, Wardrobe, Try-On unchanged
- CDN hot-link failure rate: [N]% (acceptable)"
```

If something failed: do not commit. Open a follow-up issue or return to the relevant earlier task.

---

## Self-Review Results

After writing this plan, I checked it against the spec:

**Coverage:**
- Spec gap #1 (deploy verification) → Task 1
- Spec gap #2 (card UI) → Task 4
- Spec gap #3 (ProductPreviewModal audit) → Task 5
- Spec gap #4 (Try-On routing) → Task 4 (badge hidden, so handler never fires)
- Spec gap #5 (stale client cache) → Task 2
- Spec gap #6 (ID collision) → Task 3

**Additional fix not in spec but surfaced during plan-writing:**
- `mapFashionSearchResults` substituting `'Unknown'` for empty brand defeats the UI's hide-when-empty check. Added to Task 3 with a test. The spec said "fix ID collision" — this fix is colocated in the same mapper so it shares the test file and commit.

**Placeholder scan:** No "TBD", "TODO in plan", "handle edge cases", or "similar to above" patterns. Every code change shows the actual code. Task 5 Step 3 deliberately uses pattern guidance rather than line-by-line because the 1859-line file has too many call sites to enumerate without re-reading every match; the pattern + the visual smoke check is more reliable than a long list of line numbers that may drift.

**Type consistency:** `isLifestyle` is used in Task 4 (DiscoverScreen). `isLifestyleItem` is used in Task 5 (ProductPreviewModal). Different names because they live in different files and use different detection signals (`source === 'google_images'` vs `!price && !brand`). This is intentional — the modal can't rely on `source` because its prop type only accepts `'web' | 'database' | 'wardrobe'`. Worth noting in the commit messages but not a bug.
