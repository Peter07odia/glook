# Wardrobe Intelligence Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make outfit plans trustworthy by fixing wardrobe data quality at the source (clean names, real categories, real genders), feeding gender + composition rules to the AI stylist, adding a deterministic duplicate-slot guard, and making swap actually work with the user's wardrobe.

**Architecture:** Three layers. (1) Data: a new pure name-utils module cleans names at save time; the existing `itemCategorizationService` gains a rename option and a new `wardrobeCleanupService` backfills existing items (auto-once + manual button). (2) Generation: profile gender (from `useUserStore`, reusing `buildPersonalizationProfile.allowedExternalTargets`) filters the wardrobe summary and is stated in prompts alongside an explicit composition contract; the critique step enforces both. (3) Guards/UX: `validateOutfit` gains `duplicateSlots`, and `OutfitEditModal` gets correct category filtering plus a wardrobe section for suggestions.

**Tech Stack:** React Native 0.81 + Expo 54, TypeScript, Supabase (`fashion_items.gender_target` column already exists), Gemini vision via existing `visionAnalysisService`, Jest (`jest-expo`).

**User decisions already made:** Outfits match the user's profile gender (other-gender items stay in wardrobe but are excluded from plans). Cleanup runs automatically once in the background on wardrobe visit, plus a manual re-run button.

**Verification commands (every task):**
- Tests: `CI=true npx jest <pattern> --runInBand --forceExit` — NEVER plain `npm test` (hangs ~40 min on an open handle from networkDebug.ts).
- Types: `npx tsc --noEmit` — there are ~270 PRE-EXISTING errors in `src/services/*` and `src/lib/*` (Supabase generated-type drift). Only verify ZERO errors mentioning the files you touched (grep the output).
- Stage ONLY the files listed per task. NEVER `git add -A`.

**Key existing code facts (verified):**
- `SavedWardrobeItem` is in `src/services/searchItemToWardrobeService.ts:33-53`; `getWardrobeItems` is ~line 933 with a Supabase select at ~line 935 that does NOT include `gender_target`.
- `itemCategorizationService.categorizeAndUpdateFashionItem(fashionItemId, imageUrl, options)` (src/services/itemCategorizationService.ts:59) runs Gemini vision and updates `style_attributes`, `gender_target`, `category_id` — but never `name`. `categorizeExistingWardrobeItems(ids, imageMap, styleAttributeMap, options)` (line 142) loops it.
- `VisionAnalysisResult` (src/types/vision.ts) has `category`, `subCategory?`, `colors.primary`, `styles`, `description`, `genderTarget?: 'male'|'female'|'unisex'|'unknown'`.
- Profile: `useUserStore` from `src/lib/store/userStore` holds the profile (`gender: 'male'|'female'|'non-binary'|'prefer-not-to-say'|null`). `buildPersonalizationProfile(profile)` from `src/lib/personalization.ts` returns `allowedExternalTargets: ItemTarget[]` (`ItemTarget = 'male'|'female'|'unisex'|'unknown'`).
- `wardrobeContextService.getRichSummary(userId)` (src/services/wardrobeContextService.ts:~85) groups by `category_type || 'uncategorized'`; called from GeminiChatScreen at ~2629 (occasion) and ~2816 (weekly).
- `validateOutfit` (src/features/chat/outfitValidator.ts) returns `{ missingSlots, clashWarning }`; called at 5 GeminiChatScreen sites (3 parse-time + 2 swap handlers).
- `OutfitEditModal` (src/features/chat/components/OutfitEditModal.tsx): swap candidates = `wardrobeItems.filter(wi => wi.category_type === categoryType)` with silent fallback to ALL items when <2 match (line ~125-130, ~175); suggestions only get web "Find" (no wardrobe option); `handleSelectSearchResult` labels web picks `source: 'wardrobe'` (line ~103).
- Weekly pipeline prompts: `src/services/weeklyPlanPipeline.ts` — `SELECTION_SYSTEM = AIServiceConfig.PROMPTS.EMMA_PERSONALITY`, selection prompt says only "Each day needs 3-5 items"; `CRITIQUE_SYSTEM` has 5 numbered rules.
- Search saves: `name: item.title` raw + `gender_target: 'unknown'` hardcoded (~line 490-520). Upload saves: `itemName = item.displayName || generatedName` (~line 1081) where callers pass `displayName: request.sourceTitle || request.label` (lines 1301, 1338) — filenames leak in.
- WardrobeScreen: `src/components/screens/WardrobeScreen.tsx`, `loadItems` at ~line 341 calls `getWardrobeItems`.

---

## Phase A — Clean data at the source

### Task 1: Name utilities module (pure functions, TDD)

**Files:**
- Create: `src/services/wardrobeNameUtils.ts`
- Test: `src/services/__tests__/wardrobeNameUtils.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/services/__tests__/wardrobeNameUtils.test.ts`:

```ts
import { cleanSearchTitle, looksLikeJunkName, buildItemDisplayName } from '../wardrobeNameUtils';

describe('cleanSearchTitle', () => {
  it('truncates at SEO separators and strips site suffixes', () => {
    expect(cleanSearchTitle('v-waist long baggy jeans in Blue | Saint Laurent | YSL EN-RO'))
      .toBe('v-waist long baggy jeans in Blue');
    expect(cleanSearchTitle('CHAIN BAGS - WOMEN HANDBAGS | CELINE'))
      .toBe('Chain Bags');
  });

  it('de-shouts ALL-CAPS titles to title case', () => {
    expect(cleanSearchTitle('WOMEN HANDBAGS LEATHER')).toBe('Women Handbags Leather');
  });

  it('caps length at 60 chars without cutting words', () => {
    const long = 'Super soft oversized premium heavyweight organic cotton crewneck sweatshirt for everyday wear';
    const cleaned = cleanSearchTitle(long);
    expect(cleaned.length).toBeLessThanOrEqual(60);
    expect(cleaned.endsWith(' ')).toBe(false);
  });

  it('keeps already-clean titles unchanged', () => {
    expect(cleanSearchTitle('Black Crew Neck Tee')).toBe('Black Crew Neck Tee');
  });
});

describe('looksLikeJunkName', () => {
  it('detects filename-style names', () => {
    expect(looksLikeJunkName('IMG_7243-BAD168E0-6E15-4763-91D2')).toBe(true);
    expect(looksLikeJunkName('DSC04211.jpg')).toBe(true);
    expect(looksLikeJunkName('photo_2024-11-02 14.22.01')).toBe(true);
  });

  it('detects SEO/category-page titles', () => {
    expect(looksLikeJunkName("Women's denim: jackets, pants & skirts | Dolce&Gabbana®")).toBe(true);
    expect(looksLikeJunkName('CHAIN BAGS - WOMEN HANDBAGS | CELINE')).toBe(true);
  });

  it('accepts normal garment names', () => {
    expect(looksLikeJunkName('Black Crew Neck Tee')).toBe(false);
    expect(looksLikeJunkName('Pink Mini Bag')).toBe(false);
    expect(looksLikeJunkName("Women's High-Rise Ponte Pants")).toBe(false);
  });
});

describe('buildItemDisplayName', () => {
  it('builds Color + SubCategory from analysis', () => {
    const analysis: any = {
      category: 'accessories',
      subCategory: 'mini bag',
      colors: { primary: 'pink' },
      description: 'A pink leather mini crossbody bag',
      styles: [],
      confidence: 0.9,
    };
    expect(buildItemDisplayName(analysis)).toBe('Pink Mini Bag');
  });

  it('falls back to category when no subCategory', () => {
    const analysis: any = {
      category: 'footwear',
      colors: { primary: 'white' },
      description: '',
      styles: [],
      confidence: 0.9,
    };
    expect(buildItemDisplayName(analysis)).toBe('White Footwear');
  });

  it('prepends brand when provided', () => {
    const analysis: any = {
      category: 'tops',
      subCategory: 't-shirt',
      colors: { primary: 'beige' },
      description: '',
      styles: [],
      confidence: 0.9,
    };
    expect(buildItemDisplayName(analysis, 'Dior')).toBe('Beige Dior T-shirt');
  });

  it('returns null when analysis has no category', () => {
    expect(buildItemDisplayName({ colors: {} } as any)).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `CI=true npx jest wardrobeNameUtils --runInBand --forceExit`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the module**

Create `src/services/wardrobeNameUtils.ts`:

```ts
/**
 * Wardrobe item naming hygiene.
 * Web titles and photo filenames make terrible garment names — the AI stylist
 * reads names verbatim, so junk in the name means junk in every outfit plan.
 */

import type { VisionAnalysisResult } from '../types/vision';

const SITE_SUFFIX = /\s*[|–—]\s*[^|–—]*$/;
const SEPARATORS = /\s+[|–—]\s+|\s+- \s*/;
const MAX_LEN = 60;

function toTitleCase(s: string): string {
  return s.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/**
 * Deterministic cleanup of a web search title: take the first segment before
 * any | – — separator, strip a trailing "- SITE" suffix, de-shout ALL CAPS,
 * and cap length at a word boundary.
 */
export function cleanSearchTitle(title: string): string {
  let t = title.trim();

  // First segment before pipe/dash separators ("Name | Brand | Site-Junk")
  const firstSegment = t.split(SEPARATORS)[0]?.trim();
  if (firstSegment && firstSegment.length >= 8) t = firstSegment;
  else t = t.replace(SITE_SUFFIX, '').trim();

  // De-shout: if >60% of letters are uppercase, title-case it
  const letters = t.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 3) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length > 0.6) t = toTitleCase(t);
  }

  // Cap length at a word boundary
  if (t.length > MAX_LEN) {
    t = t.slice(0, MAX_LEN + 1);
    const lastSpace = t.lastIndexOf(' ');
    if (lastSpace > 20) t = t.slice(0, lastSpace);
    t = t.trim();
  }

  return t;
}

/**
 * Heuristic: is this name unusable as a garment name?
 * Filenames, UUID fragments, multi-category SEO listings, shouting titles.
 */
export function looksLikeJunkName(name: string): boolean {
  const n = name.trim();
  if (!n) return true;

  // Filename patterns: IMG_/DSC prefixes, image extensions, long hex/uuid runs
  if (/^(img|dsc|pxl|photo|screenshot|image)[\s_-]/i.test(n)) return true;
  if (/\.(jpe?g|png|heic|webp)$/i.test(n)) return true;
  if (/[0-9a-f]{8}[-_][0-9a-f]{4}/i.test(n)) return true;
  if (/\d{4}-\d{2}-\d{2}[\s_]\d{2}[.:]\d{2}/.test(n)) return true;

  // SEO/category-page titles: a colon-or-comma list of garment words, or
  // pipe-separated segments, or registered-trademark site names
  const categoryWords = (n.toLowerCase().match(/\b(jackets|pants|skirts|bags|handbags|shoes|dresses|tops|jeans|accessories)\b/g) || []).length;
  if (categoryWords >= 2) return true;
  if (/[|®™]/.test(n)) return true;

  // Shouting with no lowercase at all and 3+ words
  const letters = n.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 8 && !/[a-z]/.test(n) && n.split(/\s+/).length >= 3) return true;

  return false;
}

/**
 * Build a clean display name from a Gemini vision analysis:
 * "Pink Mini Bag", "Beige Dior T-Shirt". Returns null when the analysis
 * lacks a category (caller keeps the existing name).
 */
export function buildItemDisplayName(
  analysis: VisionAnalysisResult,
  brand?: string | null
): string | null {
  const garment = analysis.subCategory || analysis.category;
  if (!garment) return null;

  const parts: string[] = [];
  if (analysis.colors?.primary) parts.push(analysis.colors.primary);
  if (brand) parts.push(brand);
  parts.push(garment);

  return toTitleCase(parts.join(' ').replace(/\s+/g, ' ').trim());
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `CI=true npx jest wardrobeNameUtils --runInBand --forceExit`
Expected: PASS (11 tests). If a heuristic test fails, fix the IMPLEMENTATION regexes (the test fixtures are real names from the user's wardrobe — they are the spec).

- [ ] **Step 5: Commit**

```bash
git add src/services/wardrobeNameUtils.ts src/services/__tests__/wardrobeNameUtils.test.ts
git commit -m "feat(wardrobe): name hygiene utils - clean titles, junk detection, vision-based names"
```

---

### Task 2: Rename support in the categorization service

**Files:**
- Modify: `src/services/itemCategorizationService.ts` (CategorizeOptions + categorizeAndUpdateFashionItem)

- [ ] **Step 1: Extend CategorizeOptions**

Find the `CategorizeOptions` interface (grep `CategorizeOptions` in the file) and add one field:

```ts
  /** When set, rename the item from vision analysis if its current name is junk. */
  renameIfJunk?: { currentName: string };
```

- [ ] **Step 2: Apply the rename in categorizeAndUpdateFashionItem**

In `categorizeAndUpdateFashionItem` (line ~59), the update payload is built at ~line 98:

```ts
      const updatePayload: Record<string, any> = {
        style_attributes: updatedStyleAttributes,
        gender_target: genderTarget,
      };
```

Directly after it (before the `if (supabaseCategoryId)` block), add:

```ts
      if (options.renameIfJunk && looksLikeJunkName(options.renameIfJunk.currentName)) {
        const brand = updatedStyleAttributes?.brand || styleAttributes?.brand || null;
        const cleanName = buildItemDisplayName(analysis, brand);
        if (cleanName) {
          updatePayload.name = cleanName;
        }
      }
```

Add the import at the top of the file:

```ts
import { looksLikeJunkName, buildItemDisplayName } from './wardrobeNameUtils';
```

- [ ] **Step 3: Verify and commit**

Run: `npx tsc --noEmit` — zero errors mentioning itemCategorizationService (it may have pre-existing errors; diff the error set against `git stash` if unsure, add none).
Run: `CI=true npx jest src/services --runInBand --forceExit` — all pass.

```bash
git add src/services/itemCategorizationService.ts
git commit -m "feat(wardrobe): categorization can rename junk-named items from vision analysis"
```

---

### Task 3: Clean names + categorization at save time

**Files:**
- Modify: `src/services/searchItemToWardrobeService.ts` (search save path ~490-545, upload name derivation ~1081)

- [ ] **Step 1: Clean the search-save name and trigger background categorization**

In the search save path (~line 490-520), the item is created with `name: item.title`. Change BOTH occurrences in `fashionItemData` construction:

```ts
      const cleanedTitle = cleanSearchTitle(item.title);

      const fashionItemData = {
        name: cleanedTitle,
        description: `${item.title} from ${item.brand || 'search'}`,
        ...
```

(Keep `description` using the raw `item.title` — full provenance lives there. The `detectOutfitSetFromText` call just above also uses `name: item.title`; leave that as-is since detection benefits from the full title.)

Add the import:

```ts
import { cleanSearchTitle, looksLikeJunkName } from './wardrobeNameUtils';
```

After the insert succeeds (read the code after the `.insert(...)` call — it returns the created row; find where the new fashion item id is available, e.g. `data.id`), add a fire-and-forget categorization so search items finally get category + gender + a vision-quality name:

```ts
      // Background: categorize + gender + possibly rename from vision analysis.
      // Search saves previously hardcoded gender_target 'unknown' and never
      // ran categorization — this is why the stylist mixed genders.
      if (data?.id && imageUrl) {
        itemCategorizationService.categorizeAndUpdateFashionItem(data.id, imageUrl, {
          renameIfJunk: { currentName: cleanedTitle },
        }).catch(err => logger.warn('Background categorization failed', { err }, 'wardrobe'));
      }
```

Check whether `itemCategorizationService` is already imported in this file (it is — used at line ~1148); if the import is type-only or scoped differently, adjust. IMPORTANT: verify the actual variable name holding the inserted row (`data`) and the in-scope image variable (`imageUrl`) by reading the surrounding code; adapt names, keep behavior.

- [ ] **Step 2: Stop filenames becoming upload names**

At ~line 1081 the upload path does:

```ts
      const itemName = item.displayName || (generatedName.length > 0
        ? generatedName
        : `My Fashion Item ${new Date().toLocaleDateString()}`);
```

Replace with:

```ts
      // A displayName that is a filename ("IMG_7243-…") must never become the
      // item name — prefer the vision-generated "Color Category" name instead.
      const displayNameUsable = item.displayName && !looksLikeJunkName(item.displayName);
      const itemName = (displayNameUsable && item.displayName) || (generatedName.length > 0
        ? generatedName
        : `My Fashion Item ${new Date().toLocaleDateString()}`);
```

- [ ] **Step 3: Verify and commit**

Run: `npx tsc --noEmit` — no NEW errors in searchItemToWardrobeService.ts (it has pre-existing errors; compare counts before/after with `git stash` if needed).
Run: `CI=true npx jest src/services src/features/chat --runInBand --forceExit` — all pass.

```bash
git add src/services/searchItemToWardrobeService.ts
git commit -m "feat(wardrobe): clean names and run categorization when saving items"
```

---

### Task 4: Expose gender_target on wardrobe items

**Files:**
- Modify: `src/services/searchItemToWardrobeService.ts` (SavedWardrobeItem type ~33-53, select ~935, mapping ~1000-1032)

- [ ] **Step 1: Add the field to the type**

In `SavedWardrobeItem` (line ~33), after `category_type`, add:

```ts
  gender_target?: 'male' | 'female' | 'unisex' | 'unknown';
```

- [ ] **Step 2: Select and map it**

In `getWardrobeItems`'s select string (~line 935), the `fashion_items (...)` field list includes `id, name, price, images, flat_lay_url, ...`. Add `gender_target,` to that list (inside the `fashion_items (...)` parens, e.g. after `name,`).

In the mapping object (~line 1000, the `return { id: fashionItem.id, ... }` block), after `category_type: categoryType,` add:

```ts
            gender_target: fashionItem.gender_target || 'unknown',
```

- [ ] **Step 3: Verify and commit**

Run: `npx tsc --noEmit` — no NEW errors in the file.
Run: `CI=true npx jest src/features/chat --runInBand --forceExit` — all pass (enrichment tests construct SavedWardrobeItem via casts; unaffected).

```bash
git add src/services/searchItemToWardrobeService.ts
git commit -m "feat(wardrobe): expose gender_target on wardrobe items"
```

---

## Phase B — Retroactive cleanup of existing items

### Task 5: Wardrobe cleanup service (TDD on candidate selection)

**Files:**
- Create: `src/services/wardrobeCleanupService.ts`
- Test: `src/services/__tests__/wardrobeCleanupService.test.ts`

- [ ] **Step 1: Write the failing tests for candidate selection**

Create `src/services/__tests__/wardrobeCleanupService.test.ts`:

```ts
import { selectCleanupCandidates } from '../wardrobeCleanupService';

const item = (overrides: Record<string, any>) => ({
  id: 'id-1',
  name: 'Black Crew Neck Tee',
  image_url: 'https://img/x.jpg',
  category_type: 'tops',
  gender_target: 'female',
  style_attributes: { categorization: { status: 'complete' } },
  ...overrides,
});

describe('selectCleanupCandidates', () => {
  it('picks junk-named items', () => {
    const items = [item({ id: 'a', name: 'IMG_7243-BAD168E0-6E15' }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('picks items missing a category', () => {
    const items = [item({ id: 'a', category_type: undefined }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('picks items with unknown gender', () => {
    const items = [item({ id: 'a', gender_target: 'unknown' }), item({ id: 'b' })];
    expect(selectCleanupCandidates(items as any).map(i => i.id)).toEqual(['a']);
  });

  it('skips items with no image (vision needs one)', () => {
    const items = [item({ id: 'a', name: 'IMG_1', image_url: '', flat_lay_url: undefined })];
    expect(selectCleanupCandidates(items as any)).toEqual([]);
  });

  it('caps the batch at the provided limit', () => {
    const items = Array.from({ length: 40 }, (_, i) => item({ id: `a${i}`, gender_target: 'unknown' }));
    expect(selectCleanupCandidates(items as any, 30)).toHaveLength(30);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `CI=true npx jest wardrobeCleanupService --runInBand --forceExit`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the service**

Create `src/services/wardrobeCleanupService.ts`:

```ts
/**
 * One-time + on-demand wardrobe data cleanup.
 * Re-runs Gemini vision on items whose name/category/gender are unusable so
 * the AI stylist (and swap filtering) get trustworthy data. Auto-runs once per
 * user (AsyncStorage marker); the wardrobe screen offers a manual re-run.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { searchItemToWardrobeService, SavedWardrobeItem } from './searchItemToWardrobeService';
import { itemCategorizationService } from './itemCategorizationService';
import { looksLikeJunkName } from './wardrobeNameUtils';
import { logger } from '../lib/logger';

const AUTO_RUN_KEY = (userId: string) => `wardrobe_cleanup_done_${userId}`;
const DEFAULT_BATCH = 30; // bound vision-API cost per run

export interface CleanupResult {
  candidates: number;
  updated: number;
  failed: number;
  skipped: number;
}

/** Pure: which items need cleanup. Exported for testing. */
export function selectCleanupCandidates(
  items: SavedWardrobeItem[],
  limit: number = DEFAULT_BATCH
): SavedWardrobeItem[] {
  return items
    .filter(item => {
      const image = item.image_url || item.flat_lay_url;
      if (!image) return false; // vision needs an image
      const junkName = looksLikeJunkName(item.name);
      const noCategory = !item.category_type;
      const noGender = !item.gender_target || item.gender_target === 'unknown';
      return junkName || noCategory || noGender;
    })
    .slice(0, limit);
}

class WardrobeCleanupService {
  private running = false;

  isRunning(): boolean {
    return this.running;
  }

  /** Run cleanup for a user. Sequential vision calls; bounded batch. */
  async cleanupWardrobe(
    userId: string,
    onProgress?: (done: number, total: number) => void
  ): Promise<CleanupResult> {
    if (this.running) return { candidates: 0, updated: 0, failed: 0, skipped: 0 };
    this.running = true;
    try {
      const items = await searchItemToWardrobeService.getWardrobeItems(userId);
      const candidates = selectCleanupCandidates(items);
      let updated = 0;
      let failed = 0;

      for (let i = 0; i < candidates.length; i++) {
        const item = candidates[i];
        const imageUrl = item.image_url || item.flat_lay_url!;
        const result = await itemCategorizationService.categorizeAndUpdateFashionItem(
          item.id,
          imageUrl,
          {
            force: true,
            renameIfJunk: { currentName: item.name },
            existingStyleAttributes: item.style_attributes ?? undefined,
          }
        );
        if (result.categoryType) updated += 1;
        else failed += 1;
        onProgress?.(i + 1, candidates.length);
      }

      logger.info('Wardrobe cleanup finished', { userId, candidates: candidates.length, updated, failed }, 'wardrobe');
      return { candidates: candidates.length, updated, failed, skipped: items.length - candidates.length };
    } finally {
      this.running = false;
    }
  }

  /** Auto-run once per user, in the background. Safe to call on every wardrobe visit. */
  async autoCleanupOnce(userId: string): Promise<void> {
    try {
      const done = await AsyncStorage.getItem(AUTO_RUN_KEY(userId));
      if (done) return;
      const result = await this.cleanupWardrobe(userId);
      // Only mark done when nothing was left behind by the batch cap —
      // otherwise the next visit picks up the remainder.
      if (result.candidates < DEFAULT_BATCH) {
        await AsyncStorage.setItem(AUTO_RUN_KEY(userId), new Date().toISOString());
      }
    } catch (err) {
      logger.warn('Auto wardrobe cleanup failed', { err }, 'wardrobe');
    }
  }
}

export const wardrobeCleanupService = new WardrobeCleanupService();
```

NOTE for implementer: verify the `logger` import path by checking how `searchItemToWardrobeService.ts` imports it (it uses `logger` from a lib path — copy that exact import). Verify `AsyncStorage` package name matches other usages in the repo (`grep -rn "@react-native-async-storage" src | head -1`). Verify `SavedWardrobeItem` is exported from searchItemToWardrobeService (it is imported by OutfitEditModal already). Verify `CategorizeOptions` includes `force` and `existingStyleAttributes` (it does — used by categorizeExistingWardrobeItems).

- [ ] **Step 4: Run tests to verify they pass**

Run: `CI=true npx jest wardrobeCleanupService --runInBand --forceExit`
Expected: PASS (5 tests).

- [ ] **Step 5: Verify types and commit**

Run: `npx tsc --noEmit` — zero errors mentioning wardrobeCleanupService.

```bash
git add src/services/wardrobeCleanupService.ts src/services/__tests__/wardrobeCleanupService.test.ts
git commit -m "feat(wardrobe): cleanup service - vision re-analysis for junk items, auto-once + manual"
```

---

### Task 6: Wire cleanup into the wardrobe screen (auto + manual button)

**Files:**
- Modify: `src/components/screens/WardrobeScreen.tsx`

- [ ] **Step 1: Auto-run after load**

In `loadItems` (~line 341), after items load successfully (after `setWardrobeItems`/formatted items are set — read the function to find the success point), add a fire-and-forget:

```ts
      // One-time background data cleanup (names/categories/genders) — see wardrobeCleanupService
      if (authUser?.id) {
        void wardrobeCleanupService.autoCleanupOnce(authUser.id);
      }
```

Add the import:

```ts
import { wardrobeCleanupService } from '../../services/wardrobeCleanupService';
```

- [ ] **Step 2: Manual re-run UI**

Add state near the screen's other useState calls:

```ts
  const [cleanupProgress, setCleanupProgress] = useState<{ done: number; total: number } | null>(null);
```

Add a handler near the other callbacks:

```ts
  const handleCleanupWardrobe = async () => {
    if (!authUser?.id || wardrobeCleanupService.isRunning()) return;
    setCleanupProgress({ done: 0, total: 0 });
    try {
      const result = await wardrobeCleanupService.cleanupWardrobe(authUser.id, (done, total) =>
        setCleanupProgress({ done, total })
      );
      if (result.updated > 0) await loadItems();
    } finally {
      setCleanupProgress(null);
    }
  };
```

Render a compact banner ABOVE the main items list/grid (find the primary FlatList/ScrollView that renders wardrobe items — place this directly before it in the JSX). Show it only when there are items needing cleanup or cleanup is running:

```tsx
        {cleanupProgress ? (
          <View style={styles.cleanupBanner}>
            <Text style={styles.cleanupBannerText}>
              Organizing wardrobe… {cleanupProgress.total ? `${cleanupProgress.done}/${cleanupProgress.total}` : ''}
            </Text>
          </View>
        ) : wardrobeItems.some(item => looksLikeJunkName(item.name) || !item.category) ? (
          <TouchableOpacity style={styles.cleanupBanner} onPress={handleCleanupWardrobe} activeOpacity={0.8}>
            <Text style={styles.cleanupBannerText}>Some items need organizing — tap to clean up names & categories</Text>
          </TouchableOpacity>
        ) : null}
```

IMPORTANT adaptation notes: (a) the formatted item shape in this screen may use a different field than `category` — read the `formattedItems` mapping (~line 367) and use whichever field carries the category, or fall back to checking only `looksLikeJunkName(item.name)`; (b) import `looksLikeJunkName` from `'../../services/wardrobeNameUtils'`; (c) `TouchableOpacity`/`View`/`Text` are already imported in this screen.

Add styles to the screen's StyleSheet:

```ts
  cleanupBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: 'rgba(99, 102, 241, 0.08)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  cleanupBannerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4F46E5',
    textAlign: 'center',
  },
```

- [ ] **Step 3: Verify and commit**

Run: `npx tsc --noEmit` — zero errors mentioning WardrobeScreen (this file currently has pre-existing errors per the repo-wide list — verify you add NONE by comparing grep counts before/after).
Run: `CI=true npx jest src/services --runInBand --forceExit` — all pass.

```bash
git add src/components/screens/WardrobeScreen.tsx
git commit -m "feat(wardrobe): auto cleanup on visit plus manual clean-up banner"
```

---

## Phase C — Gender + composition intelligence for Gem

### Task 7: Gender-filtered, category-annotated wardrobe summary (TDD)

**Files:**
- Modify: `src/services/wardrobeContextService.ts` (getRichSummary)
- Test: `src/services/__tests__/wardrobeContextService.test.ts` (create)

- [ ] **Step 1: Extract a pure formatter and write failing tests**

Create `src/services/__tests__/wardrobeContextService.test.ts`:

```ts
import { formatRichSummary } from '../wardrobeContextService';

const item = (overrides: Record<string, any>) => ({
  id: 'x',
  name: 'Black Crew Neck Tee',
  image_url: 'https://img/x.jpg',
  category_type: 'tops',
  gender_target: 'female',
  brand: null,
  style_attributes: { categorization: { colors: { primary: 'black' } } },
  ...overrides,
});

describe('formatRichSummary', () => {
  it('excludes items whose gender conflicts with allowed targets', () => {
    const items = [
      item({ name: 'Dior Mens Oblique Tee', gender_target: 'male' }),
      item({ name: 'SKIMS Rib Tank', gender_target: 'female' }),
      item({ name: 'Plain White Tee', gender_target: 'unisex' }),
      item({ name: 'Mystery Top', gender_target: 'unknown' }),
    ];
    const summary = formatRichSummary(items as any, { allowedGenders: ['female', 'unisex', 'unknown'] })!;
    expect(summary).not.toContain('Dior Mens Oblique Tee');
    expect(summary).toContain('SKIMS Rib Tank');
    expect(summary).toContain('Plain White Tee');
    expect(summary).toContain('Mystery Top');
  });

  it('keeps everything when no filter is provided', () => {
    const items = [item({ name: 'Dior Mens Oblique Tee', gender_target: 'male' })];
    expect(formatRichSummary(items as any, {})).toContain('Dior Mens Oblique Tee');
  });

  it('groups items under a category header with a count', () => {
    const items = [item({})];
    const summary = formatRichSummary(items as any, {})!;
    // CATEGORY_LABELS may decorate the label — assert the stable parts only
    expect(summary).toContain('(1)');
    expect(summary).toContain('Black Crew Neck Tee');
  });

  it('returns the empty-wardrobe message for no items', () => {
    expect(formatRichSummary([], {})).toBe('User has no wardrobe items saved yet.');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `CI=true npx jest wardrobeContextService --runInBand --forceExit`
Expected: FAIL — `formatRichSummary` is not exported.

- [ ] **Step 3: Refactor getRichSummary into a pure exported formatter**

In `src/services/wardrobeContextService.ts`, the body of `getRichSummary` (everything between `const items = await searchItemToWardrobeService.getWardrobeItems(userId);` and the final `return parts.join('\n');`) becomes a module-level exported pure function. Final shape:

```ts
import type { SavedWardrobeItem } from './searchItemToWardrobeService';
import type { ItemTarget } from '../lib/personalization';

export interface RichSummaryOptions {
  /** Keep only items whose gender_target is in this list (unknown/missing always kept). */
  allowedGenders?: ItemTarget[];
}

/** Pure prompt-text builder. Exported for testing and reuse. */
export function formatRichSummary(
  items: SavedWardrobeItem[],
  options: RichSummaryOptions
): string | null {
  if (!items.length) return 'User has no wardrobe items saved yet.';

  const allowed = options.allowedGenders;
  const visible = allowed
    ? items.filter(item => {
        const g = item.gender_target || 'unknown';
        return g === 'unknown' || allowed.includes(g);
      })
    : items;

  if (!visible.length) return 'User has no wardrobe items saved yet.';

  const byCategory: Record<string, SavedWardrobeItem[]> = {};
  for (const item of visible) {
    const cat = item.category_type || 'uncategorized';
    if (!byCategory[cat]) byCategory[cat] = [];
    byCategory[cat].push(item);
  }

  const parts: string[] = [`User's wardrobe (${visible.length} items):`];
  const RICH_CAP = 5;
  const COMPACT_CAP = 25;

  for (const [category, catItems] of Object.entries(byCategory)) {
    const label = CATEGORY_LABELS[category] || category;
    parts.push(`\n${label} (${catItems.length}):`);

    const richItems = catItems.slice(0, RICH_CAP);
    for (const item of richItems) {
      const name = item.brand ? `${item.brand} ${item.name}` : item.name;
      const meta = extractMetadataForItem(item);
      parts.push(`- ${name}${meta}`);
    }

    const compactItems = catItems.slice(RICH_CAP, RICH_CAP + COMPACT_CAP);
    if (compactItems.length) {
      const compact = compactItems
        .map(item => {
          const color = item.style_attributes?.categorization?.colors?.primary;
          return color ? `${item.name} (${color})` : item.name;
        })
        .join('; ');
      parts.push(`  Also available: ${compact}`);
    }

    const overflow = catItems.length - RICH_CAP - compactItems.length;
    if (overflow > 0) {
      parts.push(`  ...and ${overflow} more`);
    }
  }

  return parts.join('\n');
}
```

IMPORTANT adaptation: `extractMetadata` is currently a private method (`this.extractMetadata`). Either (a) convert it to a module-level function `extractMetadataForItem(item)` and have the class method delegate to it, or (b) export it as-is if it doesn't use `this` internally — read it (line ~157) and pick the minimal refactor. `CATEGORY_LABELS` is already a module-level constant (line ~48) — reachable as-is.

Then shrink the class method to:

```ts
  async getRichSummary(userId: string, options: RichSummaryOptions = {}): Promise<string | null> {
    if (!userId) return null;
    try {
      const items = await searchItemToWardrobeService.getWardrobeItems(userId);
      return formatRichSummary(items, options);
    } catch (error) {
      console.error('Failed to build rich wardrobe summary:', error);
      return null;
    }
  }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `CI=true npx jest wardrobeContextService --runInBand --forceExit`
Expected: PASS (4 tests).

- [ ] **Step 5: Verify nothing else broke, commit**

Run: `CI=true npx jest src/features/chat src/services --runInBand --forceExit` — all pass.
Run: `npx tsc --noEmit` — zero errors mentioning wardrobeContextService.

```bash
git add src/services/wardrobeContextService.ts src/services/__tests__/wardrobeContextService.test.ts
git commit -m "feat(chat): gender-filtered wardrobe summary with pure testable formatter"
```

---

### Task 8: Pass profile gender into all three stylist flows

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx` (occasion site ~2629, weekly site ~2816, plus the `[User]`/gender context lines at both, and the wardrobeItemsRef gender filter)

- [ ] **Step 1: Build the gender context once**

Near the top of the component (after the existing `user` / store hooks — find where `useUserStore` or the auth user is accessed; if GeminiChatScreen does not import `useUserStore` yet, add it), add:

```ts
import { useUserStore } from '../../lib/store/userStore';
import { buildPersonalizationProfile } from '../../lib/personalization';
```

Inside the component:

```ts
  // Gender-aware styling: outfits use only items matching the user's profile
  // gender (plus unisex/unknown). Decided with the user 2026-06-12.
  const profileUser = useUserStore(state => state.user);
  const personalization = useMemo(
    () => (profileUser ? buildPersonalizationProfile(profileUser) : null),
    [profileUser]
  );
  const allowedGenders = personalization?.allowedExternalTargets;
  const genderLine = profileUser?.gender === 'male' ? "The user is a man — select menswear only (unisex is fine)."
    : profileUser?.gender === 'female' ? "The user is a woman — select womenswear only (unisex is fine)."
    : null;
```

NOTE: verify the store's profile field name by reading `src/lib/store/userStore.ts` (discoverFeedService uses `useUserStore.getState().user`). Verify `buildPersonalizationProfile` accepts that object (discoverFeedService passes it directly — same pattern).

- [ ] **Step 2: Use it at the occasion site (~line 2629)**

Change:

```ts
        user?.id ? wardrobeContextService.getRichSummary(user.id).catch(() => null) : null,
```

to:

```ts
        user?.id ? wardrobeContextService.getRichSummary(user.id, { allowedGenders }).catch(() => null) : null,
```

And in the same function's `contextParts` assembly, after the `[Date]` entry add:

```ts
      if (genderLine) contextParts.push(`[User]\n${genderLine}`);
```

Add `allowedGenders` and `genderLine` to the `sendOccasionRequest` useCallback dependency array.

- [ ] **Step 3: Use it at the weekly site (~line 2816)**

Apply the identical `getRichSummary(user.id, { allowedGenders })` change. Then find where the weekly flow assembles its context for the pipeline (the `PipelineContext`/`extraContext` built around that call — read the surrounding block) and inject the gender line the same way: if the flow builds a `contextParts`-style array, add `[User]\n${genderLine}`; if it fills `PipelineContext.stylingConstraints`, prepend the gender line to that string:

```ts
      const stylingConstraintsWithGender = genderLine
        ? `[User]\n${genderLine}\n\n${stylingConstraints ?? ''}`.trim()
        : stylingConstraints;
```

Use whichever variable the code actually passes; update the dependency array of the enclosing useCallback (`startWeeklyPlanChat`) with `allowedGenders` and `genderLine`.

- [ ] **Step 4: Filter the matching pool too**

`wardrobeItemsRef.current` feeds `enrichOutfitItems` matching. Filter all four load sites (lines ~933, ~2010, ~2046, ~2695 — grep `wardrobeItemsRef.current =`) through a single helper added near the ref declaration:

```ts
  const filterWardrobeByGender = useCallback((items: SavedWardrobeItem[]) => {
    if (!allowedGenders) return items;
    return items.filter(item => {
      const g = item.gender_target || 'unknown';
      return g === 'unknown' || allowedGenders.includes(g);
    });
  }, [allowedGenders]);
```

and wrap each assignment: `wardrobeItemsRef.current = filterWardrobeByGender(items);` (adapt each site's variable name; check `SavedWardrobeItem` is imported in this file — it is, via the modal usage; if not, import the type). Update enclosing useCallback dependency arrays where required by lint/tsc.

- [ ] **Step 5: Verify and commit**

Run: `npx tsc --noEmit` — zero errors mentioning GeminiChatScreen.
Run: `CI=true npx jest src/features/chat --runInBand --forceExit` — all pass.

```bash
git add src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): outfits respect profile gender across weekly, occasion and matching"
```

---

### Task 9: Composition contract in the pipeline prompts

**Files:**
- Modify: `src/services/weeklyPlanPipeline.ts` (stepSelection prompt ~line 135, CRITIQUE_SYSTEM ~line 45)

- [ ] **Step 1: Selection prompt gets the contract**

In `stepSelection`, the prompt currently says "Each day needs 3-5 items." Replace that sentence with:

```
Each day MUST follow this structure: exactly ONE top (or ONE dress instead of top+bottom), exactly ONE bottom, exactly ONE pair of footwear, at most ONE outerwear piece, and at most ONE bag. Never two bags, never two bottoms, never mix menswear and womenswear in the same outfit.
```

(Insert it into the existing template string in place of the old sentence; keep everything else.)

- [ ] **Step 2: Critique system gets two new rules**

In `CRITIQUE_SYSTEM`, after rule `5. ACCESSORY GAPS: ...`, add:

```
6. BROKEN COMPOSITION: A day with two or more bottoms, two or more bags, two or more pairs of shoes, or no top/dress is broken and MUST be corrected.
7. GENDER MIXING: Menswear and womenswear items combined in one outfit MUST be corrected to a single consistent gender.
```

- [ ] **Step 3: Extend the occasion instruction too**

In `src/features/chat/GeminiChatScreen.tsx`, the `sendOccasionRequest` Instructions string ("Build ONE complete head-to-toe outfit…") — append this sentence before the `Use [w:Item Name]…` sentence:

```
Use at most one bag and exactly one pair of footwear; never two bottoms.
```

- [ ] **Step 4: Verify and commit**

Run: `npx tsc --noEmit` — zero errors mentioning weeklyPlanPipeline or GeminiChatScreen.
Run: `CI=true npx jest src/features/chat --runInBand --forceExit` — all pass.

```bash
git add src/services/weeklyPlanPipeline.ts src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): composition and gender rules in weekly plan and occasion prompts"
```

---

## Phase D — Deterministic duplicate guard

### Task 10: validateOutfit detects duplicate slots (TDD)

**Files:**
- Modify: `src/features/chat/outfitValidator.ts`
- Modify: `src/features/planner/types.ts` (one field)
- Modify: `src/features/planner/components/OutfitCollage.tsx` (one nudge row)
- Modify: `src/features/chat/GeminiChatScreen.tsx` (5 validation call sites)
- Test: `src/features/chat/__tests__/outfitValidator.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/features/chat/__tests__/outfitValidator.test.ts` (reuse the existing `item()` factory in that file):

```ts
describe('duplicate slots', () => {
  it('flags two bottoms', () => {
    const result = validateOutfit([
      item('White tee'),
      item('Blue baggy jeans'),
      item('Black skinny jeans'),
      item('White sneakers'),
    ]);
    expect(result.duplicateSlots).toEqual(['2 bottoms']);
  });

  it('flags two bags', () => {
    const result = validateOutfit([
      item('White tee'),
      item('Blue jeans'),
      item('White sneakers'),
      item('Pink mini bag'),
      item('Chain handbag'),
    ]);
    expect(result.duplicateSlots).toEqual(['2 bags']);
  });

  it('does not flag a clean outfit', () => {
    const result = validateOutfit([
      item('White tee'),
      item('Blue jeans'),
      item('White sneakers'),
      item('Pink mini bag'),
    ]);
    expect(result.duplicateSlots).toEqual([]);
  });

  it('allows a layering second top but flags a third', () => {
    const result = validateOutfit([
      item('White tank top'),
      item('Flannel shirt'),
      item('Striped tee'),
      item('Blue jeans'),
      item('White sneakers'),
    ]);
    expect(result.duplicateSlots).toEqual(['3 tops']);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `CI=true npx jest outfitValidator --runInBand --forceExit`
Expected: FAIL — `duplicateSlots` undefined.

- [ ] **Step 3: Implement**

In `src/features/chat/outfitValidator.ts`, extend the interface and function:

```ts
export interface OutfitValidation {
  /** Human-readable missing slot names, e.g. ['bottoms', 'shoes'] */
  missingSlots: string[];
  /** e.g. "red + mustard" when two warm tones compete, else null */
  clashWarning: string | null;
  /** Over-filled slots, e.g. ['2 bottoms', '2 bags'] */
  duplicateSlots: string[];
}

const BAG_WORDS = /\b(bag|handbag|purse|tote|clutch)\b/i;

export function validateOutfit(items: OutfitItem[]): OutfitValidation {
  const inferred = items.map(item => inferCategory(item.name));
  const categories = new Set(inferred.filter(Boolean));

  const missingSlots: string[] = [];
  if (!categories.has('dresses')) {
    if (!categories.has('tops')) missingSlots.push('top');
    if (!categories.has('bottoms')) missingSlots.push('bottoms');
  }
  if (!categories.has('footwear')) missingSlots.push('shoes');

  // Duplicates: an outfit needs one of each slot, not a pile. A second top is
  // allowed (layering); a second bottom/shoe/dress/bag never is.
  const count = (cat: string) => inferred.filter(c => c === cat).length;
  const bagCount = items.filter(i => BAG_WORDS.test(i.name)).length;
  const duplicateSlots: string[] = [];
  if (count('bottoms') > 1) duplicateSlots.push(`${count('bottoms')} bottoms`);
  if (count('dresses') > 1) duplicateSlots.push(`${count('dresses')} dresses`);
  if (count('footwear') > 1) duplicateSlots.push(`${count('footwear')} pairs of shoes`);
  if (count('tops') > 2) duplicateSlots.push(`${count('tops')} tops`);
  if (bagCount > 1) duplicateSlots.push(`${bagCount} bags`);

  return {
    missingSlots,
    clashWarning: findOutfitColorClash(items.map(i => i.name)),
    duplicateSlots,
  };
}
```

(Note "2 pairs of shoes" vs the test's `'2 bottoms'` strings — tests assert bottoms/bags/tops exactly as written above; the footwear phrasing only appears in this code, no test asserts it. Keep them consistent with the code shown.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `CI=true npx jest outfitValidator --runInBand --forceExit`
Expected: PASS (9 tests: 5 existing + 4 new).

- [ ] **Step 5: Store and render the new field**

`src/features/planner/types.ts`, in `PlannedOutfit` after `clashWarning?: string;`:

```ts
  /** Over-filled slots (e.g. ['2 bags']) — set by outfitValidator */
  duplicateSlots?: string[];
```

`src/features/chat/GeminiChatScreen.tsx` — at ALL FIVE existing validation sites (grep `validateOutfit(`; three parse-time loops + `handleSwapOutfitItem` + `handleSwapSingleOutfitItem`), alongside the existing two assignments add the third with identical normalization:

```ts
                parsed.outfits[dk].duplicateSlots = validation.duplicateSlots.length ? validation.duplicateSlots : undefined;
```

(adapt the receiver per site: `outfit.duplicateSlots = ...` in the swap handlers / single-outfit path, the `outfitData` spread in `handleSwapSingleOutfitItem` gains `duplicateSlots: validation.duplicateSlots.length ? validation.duplicateSlots : undefined,`).

`src/features/planner/components/OutfitCollage.tsx` — after the existing `clashWarning` nudge block, add (same styles, already defined):

```tsx
      {outfit.duplicateSlots?.length ? (
        <View style={styles.validationRow}>
          <Text style={styles.validationText}>
            Too many: {outfit.duplicateSlots.join(', ')} — tap the card to swap one out
          </Text>
        </View>
      ) : null}
```

- [ ] **Step 6: Verify and commit**

Run: `npx tsc --noEmit` — zero errors in the four files.
Run: `CI=true npx jest src/features/chat --runInBand --forceExit` — all pass.

```bash
git add src/features/chat/outfitValidator.ts src/features/chat/__tests__/outfitValidator.test.ts src/features/planner/types.ts src/features/planner/components/OutfitCollage.tsx src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): duplicate-slot detection - no more two bags or three pants"
```

---

## Phase E — Real swap

### Task 11: Shared wardrobe-item category helper (TDD)

**Files:**
- Modify: `src/features/chat/categoryInference.ts`
- Test: `src/features/chat/__tests__/categoryInference.test.ts` (append; file exists)

- [ ] **Step 1: Write the failing tests**

Append to `src/features/chat/__tests__/categoryInference.test.ts`:

```ts
import { wardrobeItemCategory } from '../categoryInference';

describe('wardrobeItemCategory', () => {
  it('trusts a stored category_type', () => {
    expect(wardrobeItemCategory({ category_type: 'bottoms', name: 'Weird jacket name' })).toBe('bottoms');
  });

  it('ignores outfit_set and infers from name', () => {
    expect(wardrobeItemCategory({ category_type: 'outfit_set', name: 'Blue baggy jeans' })).toBe('bottoms');
  });

  it('infers from name when category_type missing', () => {
    expect(wardrobeItemCategory({ name: 'Chain handbag' })).toBe('accessories');
  });
});
```

(Check the existing import line in that test file and merge.)

- [ ] **Step 2: Run to verify failure**

Run: `CI=true npx jest categoryInference --runInBand --forceExit`
Expected: FAIL — not exported.

- [ ] **Step 3: Implement**

Append to `src/features/chat/categoryInference.ts`:

```ts
/**
 * Effective category of a stored wardrobe item: trust category_type when it is
 * a real garment category; 'outfit_set' rows and missing values fall back to
 * name inference. Single source of truth for matching AND swap filtering.
 */
export function wardrobeItemCategory(item: {
  category_type?: string | null;
  name: string;
}): WardrobeCategory | undefined {
  if (item.category_type && item.category_type !== 'outfit_set') {
    return item.category_type as WardrobeCategory;
  }
  return inferCategory(item.name);
}
```

- [ ] **Step 4: Run to verify pass, then reuse it in enrichPlanItems**

Run: `CI=true npx jest categoryInference --runInBand --forceExit` — PASS.

In `src/features/chat/enrichPlanItems.ts`, `findBestMatch` has this block (lines ~68-75):

```ts
      const storedCategory =
        wi.category_type && wi.category_type !== 'outfit_set'
          ? (wi.category_type as WardrobeCategory)
          : undefined;
      const wiCategory = storedCategory || inferCategory(wi.name);
```

Replace those five lines with:

```ts
      const wiCategory = wardrobeItemCategory(wi);
```

and update the import from `'./categoryInference'` to include `wardrobeItemCategory` (drop `WardrobeCategory` from the import if now unused — check remaining usages first).

Run: `CI=true npx jest enrichPlanItems --runInBand --forceExit` — all 12 existing tests still pass (behavior identical).

- [ ] **Step 5: Commit**

```bash
git add src/features/chat/categoryInference.ts src/features/chat/__tests__/categoryInference.test.ts src/features/chat/enrichPlanItems.ts
git commit -m "refactor(chat): single wardrobeItemCategory helper for matching and swap"
```

---

### Task 12: Fix the swap experience in OutfitEditModal

**Files:**
- Modify: `src/features/chat/components/OutfitEditModal.tsx`

- [ ] **Step 1: Correct category filtering, no silent fallback-to-everything**

Replace `getFilteredWardrobe` (lines ~125-130):

```ts
  // Filter wardrobe items by category when swapping. Uses the same category
  // logic as outfit matching (stored category, else name inference) and never
  // falls back to the full wardrobe — wrong-category swaps are worse than an
  // empty list with a clear message.
  const getFilteredWardrobe = useMemo(() => {
    return (categoryType?: string) => {
      if (!categoryType) return wardrobeItems;
      return wardrobeItems.filter(wi => wardrobeItemCategory(wi) === categoryType);
    };
  }, [wardrobeItems]);
```

Add `wardrobeItemCategory` to the existing `'../categoryInference'` import.

In the render body (~line 175), replace:

```ts
            const filtered = getFilteredWardrobe(category);
            // Fall back to full list if filtered is too small
            const candidates = filtered.length >= 2 ? filtered : wardrobeItems;
```

with:

```ts
            const candidates = getFilteredWardrobe(category);
```

In the wardrobe-replacement picker JSX (`isExpanded && !isSuggestion` block, ~line 304), the FlatList currently renders unconditionally. Guard it:

```tsx
                {isExpanded && !isSuggestion && (
                  <View style={styles.wardrobePicker}>
                    <Text style={styles.pickerLabel}>
                      Choose replacement{category ? ` (${category})` : ''}
                    </Text>
                    {candidates.length ? (
                      <FlatList
                        ... (existing FlatList unchanged) ...
                      />
                    ) : (
                      <Text style={styles.noResults}>
                        No {category ?? 'matching'} items in your wardrobe yet
                      </Text>
                    )}
                  </View>
                )}
```

(`styles.noResults` already exists — used by the search picker.)

- [ ] **Step 2: Suggestions get a wardrobe section above web results**

In the suggestion picker block (`isExpanded && isSuggestion`, ~line 260), ABOVE the existing "Search results" label and list, insert a wardrobe section using the same candidates:

```tsx
                {isExpanded && isSuggestion && (
                  <View style={styles.wardrobePicker}>
                    {candidates.length ? (
                      <>
                        <Text style={styles.pickerLabel}>From your wardrobe</Text>
                        <FlatList
                          data={candidates}
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          keyExtractor={wi => wi.id}
                          contentContainerStyle={styles.pickerList}
                          renderItem={({ item: wi }) => (
                            <TouchableOpacity
                              style={styles.pickerItem}
                              onPress={() => handleSelectReplacement(index, wi)}
                            >
                              <Image
                                source={{ uri: wi.flat_lay_url || wi.image_url }}
                                style={styles.pickerImage}
                              />
                              <Text style={styles.pickerName} numberOfLines={1}>{wi.name}</Text>
                            </TouchableOpacity>
                          )}
                        />
                      </>
                    ) : null}
                    <Text style={styles.pickerLabel}>
                      Search results for "{item.name}"
                    </Text>
                    ... (existing search results content unchanged) ...
                  </View>
                )}
```

(The `candidates` variable from Step 1 is computed per-item in the same map scope — it applies to suggestions too since `category = inferCategory(item.name)` already runs for every row.)

- [ ] **Step 3: Stop mislabeling web picks as wardrobe; link real wardrobe picks by id**

In `handleSelectSearchResult` (~line 96), change `source: 'wardrobe'` to `source: 'suggestion'` and add the url so Shop/Find keep working:

```ts
    onSwapItem(itemIndex, {
      id: `search-${result.id}-${Date.now()}`,
      name: result.title,
      image: result.image || undefined,
      brand: result.brand,
      price: result.price ? parseFloat(result.price.replace(/[^0-9.]/g, '')) || undefined : undefined,
      url: result.url,
      source: 'suggestion'
    });
```

In `handleSelectReplacement` (~line 132), add the wardrobe id linkage (field added to `OutfitItem` in the previous overhaul):

```ts
    onSwapItem(itemIndex, {
      id: `wardrobe-${wardrobeItem.id}-${Date.now()}`,
      name: wardrobeItem.name,
      image: wardrobeItem.flat_lay_url || wardrobeItem.image_url || undefined,
      brand: wardrobeItem.brand,
      price: wardrobeItem.price,
      wardrobeItemId: wardrobeItem.id,
      source: 'wardrobe'
    });
```

- [ ] **Step 4: Verify and commit**

Run: `npx tsc --noEmit` — zero errors mentioning OutfitEditModal.
Run: `CI=true npx jest src/features/chat --runInBand --forceExit` — all pass.

```bash
git add src/features/chat/components/OutfitEditModal.tsx
git commit -m "fix(chat): swap shows correct-category wardrobe items; suggestions swappable from wardrobe"
```

---

## Final Verification

- [ ] Full suite: `CI=true npx jest --runInBand --forceExit` — all green (~290 tests).
- [ ] `npx tsc --noEmit` — no NEW errors in any touched file.
- [ ] Manual smoke test on device (`npm run ios`):
  1. Open Wardrobe — cleanup banner appears (you have junk-named items); tap it; watch progress; items get readable names, categories, genders.
  2. Tap "Plan my weekly fits" — every outfit is single-gender matching your profile, exactly one bottom, at most one bag; junk names no longer appear in cards.
  3. Force a duplicate by swapping a second bag in — the "Too many: 2 bags" nudge appears.
  4. Tap Swap on a pants item — the picker shows ONLY bottoms from your wardrobe (or a clear empty message), never bags.
  5. Tap a suggestion's Find — a "From your wardrobe" row appears above web results; picking a wardrobe item marks it "From wardrobe"; picking a web result marks it "Suggestion".
  6. Saved plans reflect all of the above after reopening the conversation.

## Out of Scope (explicitly deferred)

- Editing item names manually in the wardrobe UI (rename flow) — separate feature.
- A server-side (Edge Function) batch cleanup — client-side batches of 30 suffice for current wardrobe sizes.
- Re-persisting weekly plans after background image enrichment (known limitation from the previous overhaul).
- Gender handling for 'non-binary'/'prefer-not-to-say' beyond "no filtering" (current personalization behavior is reused as-is).

---

## Addendum — Task 13: Brand extraction from item name/description

Added 2026-06-13 after the user observed "UNKNOWN BRAND" on a "Zara Women's Belted Midi Dress" — the brand sits in the name and description but no extraction path reads it.

**Root cause:** brand is resolved at `searchItemToWardrobeService.getWardrobeItems` (~line 982-984) from only two sources: a `tags` entry that isn't 'search'/'web'/'database', or `style_attributes.brand`. Search saves set `tags: ['search', item.source, item.brand].filter(Boolean)` — when the search result has no `brand` field (common for Google/SerpAPI), tags become `['search','web']` and both are filtered out → null. `style_attributes.brand` is only set on uploads (from `analysis.brandHints[0]`). So search items whose brand is only in the title/description get no brand.

**Fix:** a deterministic `extractBrandFromText(name, description?)` util (curated known-brand list + conservative leading-token heuristic) wired as the next fallback after tags/style_attributes in `getWardrobeItems`, and also persisted into `tags` at search-save time so it's durable.

**Files:**
- Create: `src/services/brandExtraction.ts`
- Create: `src/services/__tests__/brandExtraction.test.ts`
- Modify: `src/services/searchItemToWardrobeService.ts` (brand resolution ~984; search-save tags ~518)

- [ ] **Step 1: Write the failing tests**

Create `src/services/__tests__/brandExtraction.test.ts`:

```ts
import { extractBrandFromText } from '../brandExtraction';

describe('extractBrandFromText', () => {
  it('finds a known brand at the start of the name', () => {
    expect(extractBrandFromText("Zara Women's Belted Midi Dress")).toBe('Zara');
  });

  it('finds a known multi-word brand anywhere in the name', () => {
    expect(extractBrandFromText('Belted Midi Dress by Saint Laurent')).toBe('Saint Laurent');
  });

  it('is case-insensitive but returns canonical casing', () => {
    expect(extractBrandFromText('NIKE Air Max 90')).toBe('Nike');
    expect(extractBrandFromText('skims cotton rib tank')).toBe('SKIMS');
  });

  it('falls back to the name when not found there, then the description', () => {
    expect(extractBrandFromText('Belted Midi Dress', 'A taupe knit dress from Zara, midi length.')).toBe('Zara');
  });

  it('does not treat gender/garment words as brands', () => {
    expect(extractBrandFromText("Women's High-Rise Ponte Pants")).toBeNull();
    expect(extractBrandFromText('Black Crew Neck Tee')).toBeNull();
  });

  it('returns null when no brand is detectable', () => {
    expect(extractBrandFromText('Taupe Midi Dress')).toBeNull();
    expect(extractBrandFromText('')).toBeNull();
  });

  it('matches whole words only (no substring false positives)', () => {
    // "cosy" must not match the brand "COS"
    expect(extractBrandFromText('Cosy oversized knit')).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `CI=true npx jest brandExtraction --runInBand --forceExit`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `src/services/brandExtraction.ts`:

```ts
/**
 * Deterministic brand extraction from item name/description.
 * Search-saved items frequently carry the brand only in the title
 * ("Zara Women's Belted Midi Dress"); nothing else parses it out, so the UI
 * shows "Unknown Brand". This reads it deterministically, no API call.
 */

// Canonical casing on the right. Longest/multi-word brands first so
// "Saint Laurent" wins before any single-token heuristic. Extend as needed.
const KNOWN_BRANDS: string[] = [
  'Saint Laurent', 'Dolce & Gabbana', 'Dolce&Gabbana', 'Ralph Lauren',
  'Calvin Klein', 'Tommy Hilfiger', 'Marc Jacobs', 'Stella McCartney',
  'Bottega Veneta', 'Max Mara', 'Acne Studios',
  'Zara', 'Mango', 'Uniqlo', 'COS', 'H&M', 'SKIMS', 'Nike', 'Adidas',
  'Gucci', 'Prada', 'Dior', 'Chanel', 'Hermes', 'Hermès', 'Versace',
  'Balenciaga', 'Burberry', 'Fendi', 'Celine', 'Céline', 'Loewe',
  'Levi', "Levi's", 'Gap', 'Everlane', 'Reformation', 'Aritzia',
  'Lululemon', 'Patagonia', 'Carhartt', 'New Balance', 'Puma', 'Converse',
  'Vans', 'Timberland', 'Dr. Martens', 'Birkenstock', 'Ray-Ban',
  'Abercrombie', 'Hollister', 'Forever 21', 'Shein', 'ASOS', 'Boohoo',
  'Massimo Dutti', 'Bershka', 'Pull & Bear', 'Anthropologie', 'Madewell',
];

/** Canonical display name keyed by a normalized lookup token. */
const BRAND_LOOKUP: Array<{ pattern: RegExp; canonical: string }> = KNOWN_BRANDS.map(b => ({
  // Whole-token match, case-insensitive. Escape regex-special chars (& . ').
  pattern: new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'),
  canonical: b,
}));

function findKnownBrand(text: string): string | null {
  for (const { pattern, canonical } of BRAND_LOOKUP) {
    if (pattern.test(text)) return canonical;
  }
  return null;
}

/**
 * Extract a brand from an item name, then (optionally) its description.
 * Returns canonical casing, or null when nothing confident is found.
 * Only matches against the curated KNOWN_BRANDS list — no speculative
 * proper-noun guessing, to avoid turning "Women" or "Taupe" into a brand.
 */
export function extractBrandFromText(name: string, description?: string): string | null {
  const fromName = findKnownBrand(name || '');
  if (fromName) return fromName;
  if (description) {
    const fromDesc = findKnownBrand(description);
    if (fromDesc) return fromDesc;
  }
  return null;
}
```

NOTE for implementer: the test `'NIKE Air Max 90' → 'Nike'` and `'skims… → SKIMS'` require canonical casing from the list (they do — list has 'Nike' and 'SKIMS'). The `'Cosy oversized knit'` test requires `\bCOS\b` NOT to match "Cosy" — `\b` after "COS" in "Cosy" fails because 'y' is a word char, so no boundary; verify this holds (it does). `'Levi'` and `"Levi's"` both in list — order: put `"Levi's"` BEFORE `'Levi'` so the apostrophe form wins; adjust the array order if a test needs it (no test currently distinguishes, but keep longest-first discipline).

- [ ] **Step 4: Run tests to verify they pass**

Run: `CI=true npx jest brandExtraction --runInBand --forceExit`
Expected: PASS (7 tests). If a brand-casing test fails, fix the KNOWN_BRANDS entry's casing (the list is the source of truth for display casing).

- [ ] **Step 5: Wire into brand resolution (read path)**

In `src/services/searchItemToWardrobeService.ts`, `getWardrobeItems` (~line 982-984), the current resolution is:

```ts
          const brand = fashionItem.tags?.find((tag: string) =>
            tag && !['search', 'web', 'database'].includes(tag)
          ) || fashionItem.style_attributes?.brand || null;
```

Change to add the text fallback:

```ts
          const brand = fashionItem.tags?.find((tag: string) =>
            tag && !['search', 'web', 'database'].includes(tag)
          ) || fashionItem.style_attributes?.brand
            || extractBrandFromText(fashionItem.name || '', fashionItem.description || undefined)
            || null;
```

Add the import at the top: `import { extractBrandFromText } from './brandExtraction';`. Confirm `fashionItem.description` is selected in the `getWardrobeItems` query (read the select string ~line 935 — if `description` is NOT selected, add `description,` to the `fashion_items (...)` field list so the fallback can read it; report whether you needed to).

- [ ] **Step 6: Persist brand at search-save time (write path)**

In the search save path (~line 518), tags are built as:

```ts
        tags: ['search', item.source, item.brand].filter(Boolean),
```

So when `item.brand` is absent, derive it from the title before saving. Just above `fashionItemData`, add:

```ts
      const resolvedBrand = item.brand || extractBrandFromText(item.title) || undefined;
```

and change the tags line to use it:

```ts
        tags: ['search', item.source, resolvedBrand].filter(Boolean),
```

(Now a brand parsed from the title is stored in tags, so the read path finds it directly without re-parsing — and existing items still benefit via the Step 5 read fallback.)

- [ ] **Step 7: Verify and commit**

Run: `npx tsc --noEmit` — zero NEW errors mentioning brandExtraction or searchItemToWardrobeService (the latter has ~31 pre-existing Supabase-typing errors; add none).
Run: `CI=true npx jest src/services src/features/chat --runInBand --forceExit` — all pass.
Stage ONLY the three files (NEVER `git add -A` — the worktree has unrelated user changes):

```bash
git add src/services/brandExtraction.ts src/services/__tests__/brandExtraction.test.ts src/services/searchItemToWardrobeService.ts
git commit -m "feat(wardrobe): extract brand from item name/description when search omits it"
```

**Out of scope for this task:** backfilling brand onto already-saved rows in the DB (the read-path fallback covers display; persistence happens naturally as items re-save / get cleaned up). A vision-based brand backfill could be added to wardrobeCleanupService later if the curated list proves insufficient.

---

## Addendum — Tasks 14 & 15: Weekly plan reliability (enrichment budget + Step 2 prompt)

Added 2026-06-13 after the user observed (a) weekly-plan suggestions rendering as the "+" placeholder / search affordance instead of product images on later days, and (b) frequent "Pipeline Step 2 ... insufficient output, falling back" warnings.

### Task 14: Per-day enrichment budget (fixes starved suggestion images)

**Root cause:** `enrichWeeklyPlanSuggestions` (src/features/chat/enrichPlanItems.ts) caps total web searches at `maxSearches = 10` for the WHOLE week and spends them in date-sorted order. A 7-day plan has ~28 suggestions, so the budget is exhausted on the first 2-3 days and every later day gets zero image lookups → those `[s:]` items show the `+` placeholder (OutfitCollage.tsx:76). The 10-cap was sized for a single outfit and never re-evaluated when reused for full weeks.

**Fix:** switch from a tiny global cap to a per-day cap (so every day gets its core items pictured) with a generous global ceiling (so a runaway plan still can't hammer the search API). Default `perDay = 5` (a full outfit), global `maxSearches = 35` (covers 7 days × 5).

**Files:**
- Modify: `src/features/chat/enrichPlanItems.ts` (`enrichWeeklyPlanSuggestions` signature + loop)
- Test: `src/features/chat/__tests__/enrichPlanItems.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/features/chat/__tests__/enrichPlanItems.test.ts`. First check the existing imports/factories in that file and reuse them; these tests mock the search services so no network happens. Add at the top of the new describe block the mocks if not already present (the file already mocks GoogleSearchService/BraveSearchService for pickBestSearchResult tests — reuse that setup; if not, add):

```ts
import { enrichWeeklyPlanSuggestions } from '../enrichPlanItems';
import { googleSearchService } from '../../services/search/GoogleSearchService';

jest.mock('../../services/search/GoogleSearchService', () => ({
  googleSearchService: { searchFashionItems: jest.fn() },
}));
jest.mock('../../services/search/BraveSearchService', () => ({
  braveSearchService: { searchFashionItems: jest.fn() },
}));

describe('enrichWeeklyPlanSuggestions budget', () => {
  const mockSearch = googleSearchService.searchFashionItems as jest.Mock;

  beforeEach(() => {
    mockSearch.mockReset();
    // Every search returns one usable result with an image.
    mockSearch.mockResolvedValue([
      { id: 'r1', title: 'match', image: 'https://img/r1.jpg', brand: 'B', price: '$10', url: 'u' },
    ]);
  });

  const sugg = (name: string) => ({ id: name, name, source: 'suggestion' as const });
  const dayOutfit = (names: string[]) => ({ name: 'Look', items: names.map(sugg), createdAt: 0 });

  it('enriches items on every day, not just the earliest (per-day budget)', async () => {
    // 7 days x 4 suggestions = 28; old global cap of 10 starved later days.
    const outfits: Record<string, any> = {};
    for (let d = 0; d < 7; d++) {
      outfits[`2026-06-1${d}`] = dayOutfit([`a${d}`, `b${d}`, `c${d}`, `d${d}`]);
    }
    const result = await enrichWeeklyPlanSuggestions(outfits);
    // Every day should have at least its items enriched (all 4 have images).
    for (const dk of Object.keys(outfits)) {
      const imaged = result[dk].items.filter((i: any) => i.image).length;
      expect(imaged).toBeGreaterThan(0);
    }
  });

  it('caps searches per day at the perDay limit', async () => {
    const outfits = { '2026-06-10': dayOutfit(['a', 'b', 'c', 'd', 'e', 'f', 'g']) }; // 7 suggestions
    await enrichWeeklyPlanSuggestions(outfits, 5, 3); // perDay = 3
    expect(mockSearch).toHaveBeenCalledTimes(3);
  });

  it('respects the global ceiling across days', async () => {
    const outfits: Record<string, any> = {};
    for (let d = 0; d < 7; d++) outfits[`2026-06-1${d}`] = dayOutfit(['a', 'b', 'c', 'd', 'e']);
    await enrichWeeklyPlanSuggestions(outfits, 12, 5); // global 12, perDay 5
    expect(mockSearch).toHaveBeenCalledTimes(12);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `CI=true npx jest enrichPlanItems --runInBand --forceExit`
Expected: the per-day signature `enrichWeeklyPlanSuggestions(outfits, maxSearches, perDay)` doesn't exist yet → the `perDay` tests fail (3rd arg ignored, counts wrong).

- [ ] **Step 3: Implement the per-day budget**

Replace `enrichWeeklyPlanSuggestions` (currently `(outfits, maxSearches = 10)`) with:

```ts
export async function enrichWeeklyPlanSuggestions(
  outfits: Record<string, PlannedOutfit>,
  maxSearches = 35,   // global ceiling — covers ~7 days of full outfits
  perDay = 5          // each day gets a full outfit's worth of image lookups
): Promise<Record<string, PlannedOutfit>> {
  const result: Record<string, PlannedOutfit> = { ...outfits };
  let budget = maxSearches;

  for (const dateKey of Object.keys(result).sort()) {
    if (budget <= 0) break;
    const outfit = result[dateKey];
    const pending = outfit.items.filter(i => i.source === 'suggestion' && !i.image).length;
    if (pending === 0) continue;

    // Per-day cap keeps every day pictured; global budget still bounds the
    // total so a long plan can't exhaust the search quota.
    const slice = Math.min(pending, perDay, budget);
    budget -= slice;
    const enrichedItems = await enrichSuggestionItemsFromWeb(outfit.items, slice);
    result[dateKey] = { ...outfit, items: enrichedItems };
  }

  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `CI=true npx jest enrichPlanItems --runInBand --forceExit`
Expected: all pass (existing tests + 3 new). The 2 call sites in GeminiChatScreen (`enrichWeeklyPlanSuggestions(planRef.outfits)`) pass no extra args → use the new defaults (35/5) — no call-site change needed; confirm by grep that both calls use the single-arg form.

- [ ] **Step 5: Type check and commit**

```bash
npx tsc --noEmit   # zero errors mentioning enrichPlanItems
git add src/features/chat/enrichPlanItems.ts src/features/chat/__tests__/enrichPlanItems.test.ts
git commit -m "fix(chat): per-day weekly enrichment budget so every day gets product images"
```

### Task 15: Give Step 2 a format-enforcing system prompt + room to finish

**Root cause:** the Selection step (the one that must emit the full 7-day `[w:]`/`[s:]` plan) uses `EMMA_PERSONALITY` as its system prompt, which instructs "2–4 concise sentences, no walls of text, 2–6 items" — directly contradicting the 7-day × ~5-item structured output the task needs. Combined with a possibly-tight 4000-token ceiling, the model sometimes returns too short → fails `isWeeklyPlanResponse` → fallback to the inferior single-pass path.

**Fix:** add a dedicated `SELECTION_SYSTEM` that expects a long, rigidly-formatted multi-day plan, and raise the selection token ceiling. This is prompt engineering (model-variable), so keep it surgical; no behavior is unit-testable beyond "the constant exists and the call uses it", which we assert lightly.

**Files:**
- Modify: `src/services/weeklyPlanPipeline.ts`

- [ ] **Step 1: Add a dedicated selection system prompt**

In `src/services/weeklyPlanPipeline.ts`, replace `const SELECTION_SYSTEM = AIServiceConfig.PROMPTS.EMMA_PERSONALITY;` with a purpose-built prompt that still inherits the tagging rules but overrides the brevity persona:

```ts
const SELECTION_SYSTEM = `You are Gem, an expert fashion stylist building a COMPLETE multi-day outfit plan for the Glook app. This is a structured planning task, NOT a chat reply — a long, thorough, day-by-day response is REQUIRED and expected. Do not be brief.

OUTPUT FORMAT (strict — the app parses this):
- One block per day. Start each day with the day name followed by a colon, e.g. "Friday: ...". Cover EVERY day requested, in the exact order requested.
- Under each day, list the outfit items, each tagged: [w:Item Name] for the user's wardrobe items, [s:Item Description] for new suggestions. Plain untagged item names are NOT allowed.
- After each day's items, add one "Why it works:" line.
- Each day: exactly ONE top (or ONE dress instead of top+bottom), exactly ONE bottom, exactly ONE pair of footwear, at most ONE outerwear piece, at most ONE bag. Never two bottoms, never two bags, never mix menswear and womenswear in one outfit.

Produce the full plan for ALL requested days. Do not stop early, do not summarize, do not ask questions.`;
```

(Keep `STRATEGY_SYSTEM` and `CRITIQUE_SYSTEM` unchanged. `AIServiceConfig` may now be an unused import if it was only used here — check and remove the import if so, else leave it.)

- [ ] **Step 2: Raise the selection token ceiling**

In `stepSelection` (the `generateSingleTurn(prompt, SELECTION_SYSTEM, 4000)` call), raise the limit to give a 7-day plan room to finish:

```ts
    return this.gemini.generateSingleTurn(prompt, SELECTION_SYSTEM, 6000);
```

(Critique already uses 4000 and reviews an existing plan, leave it. Strategy is 800, leave it.)

- [ ] **Step 3: Type check, run chat tests, commit**

```bash
npx tsc --noEmit   # zero errors mentioning weeklyPlanPipeline (remove AIServiceConfig import only if now unused)
CI=true npx jest src/features/chat --runInBand --forceExit   # all pass (no behavior change to parsers)
git add src/services/weeklyPlanPipeline.ts
git commit -m "fix(chat): dedicated selection prompt and larger token budget to cut pipeline fallbacks"
```

**Note:** the real validation of Task 15 is observational — fewer "Step 2 ... falling back" warnings in practice. It cannot be unit-tested (model variability). The change is low-risk: it only alters a system-prompt string and a token number; parsers/validators are untouched, so existing tests still pass.

**Deferred (not in these tasks):** per-suggestion-tile loading spinner during enrichment (would require a stateful `enriching` flag threaded through mergeEnrichedOutfits + session persistence — higher risk than the marginal polish warrants; the generous per-day budget makes the placeholder window short).

---

## Fixed 2026-06-13 (commit 100b247)

**False "Still needs: bottoms" when jeans are present.** `inferCategory` bottoms regex matched `jeans` (plural) but not `jean` (singular); "Levi's Men's 578® Baggy Fit Jean" → no category → validateOutfit reported a missing bottom even though jeans were shown. Fixed: garment nouns made optionally plural (`jeans?`, `boots?`, `loafers?`, `trousers?`, `chinos?`, `skirts?`, `joggers?`, `sneakers?`, `sandals?`, `heels?`, `trainers?`). `flats`/`oxfords` deliberately kept plural-only to avoid the "Oxford Shirt"/"flat-front" adjective collision (footwear is checked before tops/bottoms, so a singular ambiguous word would steal the match). New singular-form tests in categoryInference.test.ts.

---

## Addendum — Task 16: Weekly plan starts from the next UNPLANNED date

Added 2026-06-13. User has outfits saved Jun 11–14; re-running "Plan my week" regenerates Jun 13–19 (today + 6) and OVERWRITES the already-saved Jun 13 & 14. It should skip the leading run of already-planned days and start at the first free date (Jun 15 here), planning a contiguous 7 days from there.

**Root cause:** both `getUpcomingWeekDates()` (weekParser.ts:181) and `getOrderedPlanDayNames()` (:262) hardcode `new Date()` as day 1, with no awareness of `usePlannerStore.getState().days` (saved outfits, keyed YYYY-MM-DD). `parseWeeklyPlan` maps day-index→date via `getUpcomingWeekDates`, and the pipeline prompt lists day names via `getOrderedPlanDayNames` — so the start date must thread through all three consistently.

**Design decision (A, chosen):** skip the leading contiguous run of already-planned dates starting today, then plan 7 days from the first unplanned date. NOT gap-filling scattered holes (interpretation B) — predictable, matches the user's stated intent, avoids a confusing scattered AI plan. If ALL of the next ~14 days are planned, fall back to starting today (don't loop forever / don't refuse).

**Files:**
- Modify: `src/features/chat/weeklyPlanParser.ts` (`getUpcomingWeekDates`, `getOrderedPlanDayNames` accept an optional start `Date`; add a pure `computePlanStartDate(plannedDateKeys, today?)`)
- Modify: `src/services/weeklyPlanPipeline.ts` (thread start date into prompts) — only if the day-name helper is called there
- Modify: `src/features/chat/GeminiChatScreen.tsx` (`startWeeklyPlanChat` computes start from planner store, passes it down)
- Test: `src/features/chat/__tests__/weeklyPlanParser.test.ts`

- [ ] **Step 1: Write failing tests for the start-date helper**

Append to `src/features/chat/__tests__/weeklyPlanParser.test.ts` (the file already uses fake timers — reuse that setup; set system time to a fixed date in each test). Add:

```ts
import { computePlanStartDate, getUpcomingWeekDates, getOrderedPlanDayNames } from '../weeklyPlanParser';

describe('computePlanStartDate', () => {
  // Helper: produce a YYYY-MM-DD key in local time
  const key = (y: number, m: number, d: number) =>
    `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  it('returns today when nothing is planned', () => {
    const today = new Date(2026, 5, 13); // Jun 13 2026
    const start = computePlanStartDate(new Set<string>(), today);
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(5);
    expect(start.getDate()).toBe(13);
  });

  it('skips a leading run of planned days', () => {
    const today = new Date(2026, 5, 13);
    const planned = new Set([key(2026, 6, 13), key(2026, 6, 14)]); // Jun 13, 14 planned
    const start = computePlanStartDate(planned, today);
    expect(start.getDate()).toBe(15); // first free date
  });

  it('does not skip a gap after an unplanned day', () => {
    const today = new Date(2026, 5, 13);
    // Jun 13 planned, 14 free, 15 planned → start at 14 (first free), not 16
    const planned = new Set([key(2026, 6, 13), key(2026, 6, 15)]);
    const start = computePlanStartDate(planned, today);
    expect(start.getDate()).toBe(14);
  });

  it('falls back to today when the next two weeks are all planned', () => {
    const today = new Date(2026, 5, 13);
    const planned = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const d = new Date(2026, 5, 13 + i);
      planned.add(key(d.getFullYear(), d.getMonth() + 1, d.getDate()));
    }
    const start = computePlanStartDate(planned, today);
    expect(start.getDate()).toBe(13); // gave up, defaults to today
  });
});

describe('getUpcomingWeekDates with a start date', () => {
  it('maps from the provided start date, not today', () => {
    const start = new Date(2026, 5, 15); // Jun 15 (Monday)
    const dates = getUpcomingWeekDates(start);
    // Jun 15 2026 is a Monday → dayIndex 0
    expect(dates[0]).toBe('2026-06-15');
  });
});

describe('getOrderedPlanDayNames with a start date', () => {
  it('starts the day-name list at the provided start date', () => {
    const start = new Date(2026, 5, 15); // Monday
    expect(getOrderedPlanDayNames(start)[0]).toBe('Monday');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `CI=true npx jest weeklyPlanParser --runInBand --forceExit`
Expected: FAIL — `computePlanStartDate` not exported; the optional-arg overloads ignored.

- [ ] **Step 3: Implement**

In `src/features/chat/weeklyPlanParser.ts`:

Add the start-date helper (near `getUpcomingWeekDates`):

```ts
/**
 * The date the weekly plan should begin: today, or the first day at/after
 * today that has no saved outfit. Skips a leading run of already-planned
 * days so re-planning never overwrites saved days. Gives up after 14 days
 * (everything planned) and returns today. Pure — exported for testing.
 *
 * @param plannedDateKeys set of YYYY-MM-DD keys that already have outfits
 */
export function computePlanStartDate(plannedDateKeys: Set<string>, today: Date = new Date()): Date {
  for (let i = 0; i < 14; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    if (!plannedDateKeys.has(`${y}-${m}-${day}`)) return d;
  }
  return new Date(today.getFullYear(), today.getMonth(), today.getDate());
}
```

Change `getUpcomingWeekDates` to accept an optional start date (default today — preserves existing callers):

```ts
export function getUpcomingWeekDates(startDate: Date = new Date()): Record<number, string> {
  const dates: Record<number, string> = {};
  for (let i = 0; i < 7; i++) {
    const date = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    const dayIndex = (date.getDay() + 6) % 7; // JS 0=Sunday → 0=Monday
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    dates[dayIndex] = `${year}-${month}-${day}`;
  }
  return dates;
}
```

Change `getOrderedPlanDayNames` similarly:

```ts
export function getOrderedPlanDayNames(startDate: Date = new Date()): string[] {
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const startJsDay = startDate.getDay();
  return Array.from({ length: 7 }, (_, i) => names[(startJsDay + i) % 7]);
}
```

CRITICAL: `parseWeeklyPlan` calls `getUpcomingWeekDates()` internally (~line 212) to map parsed day-blocks to dates. It must use the SAME start date, or the cards will be dated differently from what the prompt asked for. Change `parseWeeklyPlan(responseText)` to `parseWeeklyPlan(responseText, startDate: Date = new Date())` and pass `startDate` into its internal `getUpcomingWeekDates(startDate)` call. Update all `parseWeeklyPlan(` callers to pass the start date (grep — GeminiChatScreen has 2: the pipeline path ~2733 and the sendChatMessage path ~2036). Read each call site and thread the computed start date through.

- [ ] **Step 4: Run tests to verify they pass**

Run: `CI=true npx jest weeklyPlanParser --runInBand --forceExit`
Expected: PASS (existing + new). Existing tests that call the no-arg forms still work (defaults = today).

- [ ] **Step 5: Wire the start date in GeminiChatScreen + pipeline**

In `src/features/chat/GeminiChatScreen.tsx` `startWeeklyPlanChat`:
- Compute the start date once, before building the pipeline context:
```ts
  const plannedKeys = new Set(Object.keys(usePlannerStore.getState().days));
  const planStartDate = computePlanStartDate(plannedKeys);
```
(import `computePlanStartDate` from `'./weeklyPlanParser'` and `usePlannerStore` from `'../../lib/store/plannerStore'` — check if already imported.)
- The pipeline prompts derive day names via `getOrderedPlanDayNames()` inside `weeklyPlanPipeline.ts` (stepStrategy/stepSelection). Thread the start date through: add a `startDate` field to `PipelineContext`, set it from `planStartDate` in the context object built in `startWeeklyPlanChat`, and in `weeklyPlanPipeline.ts` pass `context.startDate` into both `getOrderedPlanDayNames(context.startDate)` calls. (Read the PipelineContext construction in startWeeklyPlanChat and the two getOrderedPlanDayNames call sites in the pipeline.)
- After the pipeline returns, the parse call must use the same start: `parseWeeklyPlan(finalText, planStartDate)`.
- ALSO update the `sendChatMessage` weekly path (~line 2036): it calls `parseWeeklyPlan(responseText)` for the fallback flow. Compute the same start date there (or pass it in) so the fallback path is consistent. Since `sendChatMessage` is generic, the simplest correct approach: compute `computePlanStartDate` at the top of the weekly branch (where `isWeeklyPlanResponse` is true) and pass it to `parseWeeklyPlan`.

- [ ] **Step 6: Type check, full chat tests, commit**

```bash
npx tsc --noEmit   # zero errors in weeklyPlanParser, weeklyPlanPipeline, GeminiChatScreen
CI=true npx jest src/features/chat --runInBand --forceExit   # all pass
git add src/features/chat/weeklyPlanParser.ts src/features/chat/__tests__/weeklyPlanParser.test.ts src/services/weeklyPlanPipeline.ts src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): weekly plan starts from the next unplanned date, never overwrites saved days"
```

**Deferred:** gap-filling scattered free days (interpretation B); a user-facing note like "Starting Jun 15 — your earlier days are already planned" (nice UX touch, add later if desired).

---

## Addendum — Task 17: Make Gem emit structured styling advice (reliable advice cards)

Added 2026-06-13. The user has an in-progress "advice cards" feature (adviceAnswerParser.ts + AdviceAnswerCards.tsx, currently uncommitted) that renders styling-advice replies as tidy cards (heading → "Label: value" rows, color swatches). PROBLEM: the parser only succeeds on rigidly-structured text, but Gem's system prompt (GEMINI_STYLIST/EMMA_PERSONALITY) tells it to be conversational — so most advice replies fall through to plain text, producing inconsistent cards-or-prose UX. Verified by probing the parser: conversational and bullet-sentence replies → plain text; only heading+Label:value layouts → cards.

**Decision (user-approved):** make Gem emit the structure on purpose (the pattern the app already uses for item tags and the attached-item format at GeminiChatScreen.tsx:1952), then make the parser deterministic for that format. NOT heuristic prose-parsing.

**Scope note:** This task assumes the user's advice files (adviceAnswerParser.ts, AdviceAnswerCards.tsx, the types.ts `adviceAnswer` field, and the GeminiChatScreen wiring) are present in the working tree (uncommitted). Step 0 verifies/commits them as the baseline first, so this task's changes are reviewable on top.

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx` (inject advice-format instruction for regular turns)
- Modify: `src/features/chat/adviceAnswerParser.ts` (make parsing robust for the instructed format)
- Test: `src/features/chat/__tests__/adviceAnswerParser.test.ts` (exists, uncommitted — extend)

- [ ] **Step 0: Baseline-commit the user's existing advice work**

The advice feature is uncommitted. First commit it AS-IS so Task 17's improvements are a clean reviewable diff. Verify it typechecks and the existing advice test passes first:
```bash
CI=true npx jest adviceAnswerParser --runInBand --forceExit   # existing test should pass
npx tsc --noEmit   # confirm no NEW errors from the advice files (types.ts adviceAnswer field, imports)
git add src/features/chat/adviceAnswerParser.ts src/features/chat/components/AdviceAnswerCards.tsx src/features/chat/__tests__/adviceAnswerParser.test.ts src/features/chat/types.ts src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): advice-answer cards for styling Q&A (baseline)"
```
NOTE: GeminiChatScreen.tsx still has OTHER uncommitted user changes? Re-check `git status` — if GeminiChatScreen has only the advice wiring uncommitted, the above is fine. If it has unrelated edits too, stage advice-only hunks (see how Task 16 was de-entangled). REPORT what you committed.

- [ ] **Step 1: Inject a structured-advice instruction for regular turns**

In `src/features/chat/GeminiChatScreen.tsx`, the `fullContext` array (~line 1947-1955) already conditionally injects a response-format instruction for attached items (line 1952). Add an analogous one for advice turns. The variable `expectedResponseKind` is in scope (computed ~line 1892). Add to the array (before `wardrobeSummary`):

```ts
        expectedResponseKind === 'regular'
          ? 'When giving styling advice with two or more distinct options/looks/palettes, format each as a short heading line ending with ":" (e.g. "Smart Casual Look:") followed by "Label: value" lines (e.g. "Top: white oxford shirt", "Bottom: navy chinos", "Shoes: brown loafers"). Use real color names where relevant. Keep a one-sentence intro before the options and an optional one-sentence closer. For a single quick answer, reply normally in 1-3 sentences.'
          : null,
```

(Only triggers for `regular` turns — outfit/weekly/search paths are untouched. The "two or more options" condition matches the parser's ≥2-cards requirement, and the single-answer escape hatch avoids forcing structure onto simple replies.)

- [ ] **Step 2: Write tests for the instructed format + robustness**

Read the existing `src/features/chat/__tests__/adviceAnswerParser.test.ts` first (it's the user's, uncommitted). Append tests asserting the parser reliably handles the instructed format and is resilient to common Gem variations:

```ts
import { parseAdviceAnswer } from '../adviceAnswerParser';

describe('parseAdviceAnswer — instructed format', () => {
  it('parses heading + Label: value options into cards', () => {
    const text = [
      'Here are two ways to wear it:',
      'Smart Casual Look:',
      'Top: white oxford shirt',
      'Bottom: navy chinos',
      'Shoes: brown loafers',
      'Weekend Look:',
      'Top: grey tee',
      'Bottom: dark jeans',
      'Shoes: white sneakers',
      'Both keep it polished but relaxed.',
    ].join('\n');
    const result = parseAdviceAnswer(text);
    expect(result).not.toBeNull();
    expect(result!.cards.map(c => c.title)).toEqual(['Smart Casual Look', 'Weekend Look']);
    expect(result!.cards[0].rows.map(r => r.label)).toEqual(['Top', 'Bottom', 'Shoes']);
    expect(result!.intro).toMatch(/two ways/i);
    expect(result!.outro).toMatch(/polished/i);
  });

  it('attaches color swatches to known color values', () => {
    const text = [
      'Two palettes:',
      'Cool Palette:',
      'Base: navy, grey',
      'Accent: white, light blue',
      'Warm Palette:',
      'Base: tan, cream',
      'Accent: burgundy, olive',
    ].join('\n');
    const result = parseAdviceAnswer(text)!;
    const navy = result.cards[0].rows[0].values.find(v => v.name.toLowerCase() === 'navy');
    expect(navy?.swatch).toBeTruthy();
  });

  it('returns null for a single conversational answer (no forced cards)', () => {
    expect(parseAdviceAnswer('Navy pairs really well with white and tan. Add brown shoes to finish.')).toBeNull();
  });

  it('returns null for one option only (needs 2+ to be card-worthy)', () => {
    const text = ['One idea:', 'Office Look:', 'Top: blazer', 'Bottom: trousers'].join('\n');
    expect(parseAdviceAnswer(text)).toBeNull();
  });
});
```

- [ ] **Step 3: Run tests; harden the parser only if needed**

Run: `CI=true npx jest adviceAnswerParser --runInBand --forceExit`
The instructed-format tests SHOULD largely pass already (the parser was built for this shape). If any fail, harden `adviceAnswerParser.ts` minimally to satisfy them — likely candidates:
- heading detection: ensure a heading line ending in ":" with a card-like word OR title-case is recognized (it is, via isLikelyHeading).
- Do NOT loosen the parser to accept prose (that reintroduces the unreliability). The single-answer and one-option tests MUST return null.
Keep changes surgical; the goal is reliability for the instructed format, not catching everything.

- [ ] **Step 4: Type check, full chat tests, commit**

```bash
npx tsc --noEmit   # zero errors in adviceAnswerParser, GeminiChatScreen
CI=true npx jest src/features/chat --runInBand --forceExit   # all pass
git add src/features/chat/GeminiChatScreen.tsx src/features/chat/adviceAnswerParser.ts src/features/chat/__tests__/adviceAnswerParser.test.ts
git commit -m "feat(chat): instruct Gem to emit structured advice so cards render reliably"
```

**Observability note:** like the weekly-plan prompt, the real proof is on-device — advice questions ("what goes with navy?", "how do I style a blazer?") should now reliably render as cards, not prose. The parser's null-fallback still protects against malformed output (shows plain text rather than broken cards), so the worst case is no worse than today.

**Deferred:** richer advice card types (e.g. do/don't lists, single-item deep-dives); expanding the color-swatch palette in adviceAnswerParser.ts as new color names appear.

---

## Addendum — Task 18: Let users ADD missing slots (fix the dead-end nudge)

Added 2026-06-13. The "Still needs: bottoms, shoes — tap the card to complete it" nudge sends the user into OutfitEditModal, but the modal has NO add-item affordance — only Swap (on existing items) and Find (web search for suggestions). So the instruction is a dead end: a 1-item "Tuesday Look" (just a tee) can't be completed.

**Root cause:** `validateOutfit` reports `missingSlots`, the OutfitCollage card renders the nudge, but OutfitEditModal neither shows the nudge nor offers a way to add an item for a missing slot. Swap replaces an existing item; nothing appends a new one.

**Design:** In OutfitEditModal, render one "Add {slot}" row per `outfit.missingSlots` entry. Tapping it opens the SAME wardrobe-picker + web-search UI used for swap/find, filtered to that slot's category, and the chosen item is APPENDED (not replacing). Reuse the existing swap handlers by appending: calling onSwapItem with `itemIndex === outfit.items.length` makes `items[itemIndex] = newItem` extend the array (the handlers already guard `if (originalItem)` so no stale recordSwap fires). Validation recomputes automatically in those handlers, so the nudge updates live as slots are filled.

**Separately note (NOT this task):** why a weekly day arrives with only 1 item is an upstream generation issue (Step-2 under-production / fallback — W15 territory) and/or wardrobe-match dropping items. Task 18 fixes the dead-end; the under-production is tracked separately.

**Files:**
- Modify: `src/features/chat/components/OutfitEditModal.tsx` (add-slot UI, category-filtered picker reusing existing pieces)
- Modify: `src/features/chat/GeminiChatScreen.tsx` ONLY IF the swap handlers need an append-safe tweak (verify they already are)
- Test: none feasible at unit level for the modal UI; rely on the append-handler being exercised by existing swap tests + manual device check. (If a small pure helper is extracted, test that.)

- [ ] **Step 1: Confirm append-safety of the swap handlers**

Read `handleSwapOutfitItem` (GeminiChatScreen.tsx ~1709) and `handleSwapSingleOutfitItem` (~1735). Both do `const items = [...outfit.items]; ... items[itemIndex] = newItem;` and guard `recordSwap` with `if (originalItem)`. So calling with `itemIndex === items.length` appends cleanly and skips recordSwap (originalItem is undefined). CONFIRM this is true by reading; no change needed if so. If either handler would break on an out-of-range index (e.g. reads items[itemIndex] before assignment without a guard), add a minimal guard. Report findings.

- [ ] **Step 2: Add the "Add {slot}" UI in OutfitEditModal**

In `src/features/chat/components/OutfitEditModal.tsx`:
- The modal already maps `outfit.items` to rows with swap/find pickers, and has `getFilteredWardrobe(category)` + `handleSelectReplacement` + the web-search `handleFindItem`/`handleSelectSearchResult`. Reuse them.
- After the items list (after the `outfit.items.map(...)` block, before the Save button), add a section that renders one row per missing slot:

```tsx
{outfit.missingSlots?.length ? (
  <View style={styles.addSection}>
    <Text style={styles.sectionTitle}>Complete the look</Text>
    {outfit.missingSlots.map((slot) => {
      const slotCategory = SLOT_TO_CATEGORY[slot]; // map nudge word → WardrobeCategory
      const addIndex = outfit.items.length; // appending
      const expanded = expandedAddSlot === slot;
      const candidates = getFilteredWardrobe(slotCategory);
      return (
        <View key={slot} style={styles.addRow}>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => setExpandedAddSlot(expanded ? null : slot)}
          >
            <Plus size={15} color={colors.primary} />
            <Text style={styles.addButtonText}>Add {slot}</Text>
          </TouchableOpacity>
          {expanded ? (
            candidates.length ? (
              <FlatList
                data={candidates}
                horizontal
                keyExtractor={(wi) => wi.id}
                renderItem={({ item: wi }) => (
                  <TouchableOpacity
                    style={styles.pickerItem}
                    onPress={() => { onSwapItem(addIndex, {
                      id: `wardrobe-${wi.id}-${Date.now()}`,
                      name: wi.name,
                      image: wi.flat_lay_url || wi.image_url || undefined,
                      brand: wi.brand,
                      price: wi.price,
                      wardrobeItemId: wi.id,
                      source: 'wardrobe',
                    }); setExpandedAddSlot(null); }}
                  >
                    <Image source={{ uri: wi.flat_lay_url || wi.image_url }} style={styles.pickerImage} />
                    <Text style={styles.pickerName} numberOfLines={1}>{wi.name}</Text>
                  </TouchableOpacity>
                )}
              />
            ) : (
              <TouchableOpacity style={styles.findFallback} onPress={() => onSearchForItem(`${slot}`)}>
                <Search size={14} color={colors.primary} />
                <Text style={styles.findFallbackText}>No {slot} in your wardrobe — search the web</Text>
              </TouchableOpacity>
            )
          ) : null}
        </View>
      );
    })}
  </View>
) : null}
```

- Add state near the other modal state: `const [expandedAddSlot, setExpandedAddSlot] = useState<string | null>(null);`
- Add a `SLOT_TO_CATEGORY` map near the top of the file (the nudge words come from validateOutfit's missingSlots: 'top', 'bottoms', 'shoes'):
```ts
const SLOT_TO_CATEGORY: Record<string, string> = {
  top: 'tops',
  bottoms: 'bottoms',
  shoes: 'footwear',
};
```
(Confirm the exact missingSlots strings by reading outfitValidator.ts — they are 'top', 'bottoms', 'shoes'. Map accordingly. If a slot has no mapping, skip rendering that row or fall back to web search with the raw word.)
- Add the styles (addSection/addRow/addButton/addButtonText/findFallback/findFallbackText) following the file's existing style conventions (reuse pickerItem/pickerImage/pickerName which already exist).
- IMPORTANT: the web-search fallback uses the existing `onSearchForItem` prop — but that triggers the suggestion "Find" flow which appends a [s:] suggestion via the message flow, NOT directly into this outfit. Verify what onSearchForItem actually does (read its wiring in GeminiChatScreen); if it doesn't add to THIS outfit, the cleaner fallback is to reuse handleFindItem/handleSelectSearchResult (the in-modal web search that DOES call onSwapItem) with the append index. Prefer that: wire the empty-wardrobe case to the in-modal search (handleFindItem) targeting addIndex, so a web pick appends to the outfit just like a wardrobe pick. Adapt to the real handlers; report what you used.

- [ ] **Step 3: Verify**

- `npx tsc --noEmit` — zero errors mentioning OutfitEditModal/GeminiChatScreen (ignore pre-existing).
- `CI=true npx jest src/features/chat --runInBand --forceExit` — all pass (existing swap tests still green; the append path shares their handler).
- Manual reasoning check: after adding a bottom, validateOutfit reruns in the swap handler → missingSlots drops 'bottoms' → that Add row disappears and the card nudge updates. Confirm by tracing the handler.

- [ ] **Step 4: Commit**

```bash
git add src/features/chat/components/OutfitEditModal.tsx
# (+ GeminiChatScreen.tsx only if a handler guard was added)
git commit -m "feat(chat): add missing-slot items from the outfit editor (fix dead-end nudge)"
```

**Deferred:** the upstream "weekly day generated with only 1 item" under-production (separate from this UI fix); a dedicated 'add accessory/outerwear' beyond the required slots.
