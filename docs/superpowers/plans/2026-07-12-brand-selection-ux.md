# Brand Selection UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the onboarding brands step load instantly (cache + prefetch) and make "N brands selected" tappable to reveal a removable chip row of selections.

**Architecture:** `brandsService.ts` gains a stale-while-revalidate cache (`getBrandsCached`) and a `prefetchBrands` warmer; `FEATURED_BRANDS` moves there. `BrandSelection.tsx` switches to the cached getter and adds a collapsible chip strip in the footer. `OnboardingFlow.tsx` fires the prefetch on mount.

**Tech Stack:** React Native 0.81 + Expo SDK 54, TypeScript, Jest (jest-expo; AsyncStorage globally mocked in jest.setup.js), expo-image, Supabase.

**Spec:** `docs/superpowers/specs/2026-07-12-brand-selection-ux-design.md`

## Global Constraints

- Branch: `feat/brand-selection-ux` (stacked on `feat/onboarding-style-assets`). Worktree contains unrelated dirty files — NEVER `git add -A` / `git add .` / `git commit -a`; stage only the exact paths named in each commit step.
- Do not modify the honeycomb/fisheye/gesture code in `BrandSelection.tsx` (the `HoneycombCluster`/`HoneycombItem` components, hex math, `HC` constants), `profileService.ts`, or navigation.
- `BrandSelection`'s external props contract is unchanged: `{ initialSelectedBrands?: string[]; onBrandsSelect: (brands: string[]) => void; onBack?; onSkip?; submitLabel? }`. Consumers `OnboardingFlow.tsx` and `SettingsModal.tsx` must keep working; only `OnboardingFlow.tsx` gets the one prefetch effect.
- Supabase mock convention: `jest.mock('../../supabase', ...)` with hand-rolled `from`/`select` jest.fn()s (see `src/services/__tests__/plannedOutfitService.test.ts` for the pattern).
- Commit messages end with: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`

---

### Task 1: brandsService cache + prefetch (TDD)

**Files:**
- Modify: `src/lib/services/brandsService.ts`
- Test: `src/lib/services/__tests__/brandsService.test.ts` (new; new directory is fine)

**Interfaces:**
- Consumes: existing `supabase` client (`../supabase`), `AsyncStorage`, expo-image `Image.prefetch`.
- Produces (Tasks 2–3 rely on these exact names):
  - `export const FEATURED_BRANDS: string[]` (the 31-name list currently at `BrandSelection.tsx:27-59`, moved verbatim)
  - `export async function getBrandsCached(): Promise<Brand[]>`
  - `export async function prefetchBrands(): Promise<void>`
  - `export function resetBrandsCacheForTests(): void`
  - `Brand` interface with `'Logo Filename'` and `'HTML Image Link'` now optional (`?:`).

- [ ] **Step 1: Write the failing test**

Create `src/lib/services/__tests__/brandsService.test.ts`:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockSelect = jest.fn();
const mockFrom = jest.fn((_table: string) => ({ select: mockSelect }));

jest.mock('../../supabase', () => ({
  supabase: {
    from: (table: string) => mockFrom(table),
  },
}));

const mockImagePrefetch = jest.fn(() => Promise.resolve(true));
jest.mock('expo-image', () => ({
  Image: { prefetch: (...args: unknown[]) => mockImagePrefetch(...args) },
}));

import {
  getBrandsCached,
  prefetchBrands,
  resetBrandsCacheForTests,
  FEATURED_BRANDS,
} from '../brandsService';

const BRANDS_CACHE_KEY = 'brands_cache_v1';

const sampleBrands = [
  { id: '1', 'Brand Name': 'Nike', 'Public URL': 'https://cdn.example/nike.png', category: 'sport' },
  { id: '2', 'Brand Name': 'Gucci', 'Public URL': 'https://cdn.example/gucci.png', category: 'luxury' },
];

const flushAsync = async () => {
  await new Promise((resolve) => setImmediate(resolve));
};

describe('brandsService cache', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetBrandsCacheForTests();
    await AsyncStorage.clear();
    mockSelect.mockResolvedValue({ data: sampleBrands, error: null });
  });

  it('fetches from the network once and memoizes in-session', async () => {
    const first = await getBrandsCached();
    const second = await getBrandsCached();

    expect(first).toEqual(sampleBrands);
    expect(second).toEqual(sampleBrands);
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });

  it('dedupes concurrent calls into one network request', async () => {
    const [a, b] = await Promise.all([getBrandsCached(), getBrandsCached()]);

    expect(a).toEqual(sampleBrands);
    expect(b).toEqual(sampleBrands);
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });

  it('serves a fresh AsyncStorage cache without any network call', async () => {
    await AsyncStorage.setItem(
      BRANDS_CACHE_KEY,
      JSON.stringify({ at: Date.now(), brands: sampleBrands })
    );

    const result = await getBrandsCached();
    await flushAsync();

    expect(result).toEqual(sampleBrands);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('serves a stale cache immediately and refreshes in the background', async () => {
    const staleAt = Date.now() - 25 * 60 * 60 * 1000; // 25h old (TTL is 24h)
    await AsyncStorage.setItem(
      BRANDS_CACHE_KEY,
      JSON.stringify({ at: staleAt, brands: sampleBrands })
    );
    const freshBrands = [
      { id: '3', 'Brand Name': 'Zara', 'Public URL': 'https://cdn.example/zara.png', category: 'fashion' },
    ];
    mockSelect.mockResolvedValue({ data: freshBrands, error: null });

    const result = await getBrandsCached();
    expect(result).toEqual(sampleBrands); // stale served instantly

    await flushAsync();
    expect(mockFrom).toHaveBeenCalledTimes(1); // background refresh fired

    const stored = JSON.parse((await AsyncStorage.getItem(BRANDS_CACHE_KEY)) as string);
    expect(stored.brands).toEqual(freshBrands);
  });

  it('persists network results to AsyncStorage', async () => {
    await getBrandsCached();
    await flushAsync();

    const stored = JSON.parse((await AsyncStorage.getItem(BRANDS_CACHE_KEY)) as string);
    expect(stored.brands).toEqual(sampleBrands);
    expect(typeof stored.at).toBe('number');
  });
});

describe('prefetchBrands', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetBrandsCacheForTests();
    await AsyncStorage.clear();
  });

  it('warms featured brand logo URLs via expo-image prefetch', async () => {
    const featured = FEATURED_BRANDS[0];
    mockSelect.mockResolvedValue({
      data: [
        { id: '9', 'Brand Name': featured, 'Public URL': 'https://cdn.example/featured.png', category: 'x' },
        { id: '10', 'Brand Name': 'Unfeatured Co', 'Public URL': 'https://cdn.example/other.png', category: 'x' },
      ],
      error: null,
    });

    await prefetchBrands();

    expect(mockImagePrefetch).toHaveBeenCalledTimes(1);
    const [urls] = mockImagePrefetch.mock.calls[0] as [string[]];
    expect(urls).toContain('https://cdn.example/featured.png');
    expect(urls).not.toContain('https://cdn.example/other.png');
  });

  it('never throws when the network fails', async () => {
    mockSelect.mockResolvedValue({ data: null, error: { message: 'down' } });

    await expect(prefetchBrands()).resolves.toBeUndefined();
    expect(mockImagePrefetch).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/lib/services/__tests__/brandsService.test.ts`
Expected: FAIL — `getBrandsCached` / `resetBrandsCacheForTests` / `FEATURED_BRANDS` are not exported.

- [ ] **Step 3: Implement in brandsService.ts**

In `src/lib/services/brandsService.ts`:

(a) Add imports at the top (after the existing `supabase` import):

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as ExpoImage } from 'expo-image';
```

(b) In the `Brand` interface, change the two unused wide columns to optional:

```ts
  'Logo Filename'?: string | null;
  'HTML Image Link'?: string | null;
```

(c) Append this block at the end of the file:

```ts
// --- Cached access -----------------------------------------------------------
//
// The brand table is tiny (~250 rows) and changes rarely, but the onboarding
// brands step used to block on a full network round-trip every mount. This
// cache serves memory → AsyncStorage → network, revalidating stale storage in
// the background so the UI never waits twice.

// Featured allow-list controls which brands seed the honeycomb cluster (order
// matters — earlier brands land nearer the center) and which logos get
// prefetch-warmed. Moved here from BrandSelection so the prefetcher can use it.
export const FEATURED_BRANDS = [
  'The North Face',
  'Lululemon',
  'Balmain',
  'New Balance',
  'Gucci',
  'Aritzia',
  'Stüssy',
  'Nike',
  'Diesel',
  'Burberry',
  'Tory Burch',
  'Zara',
  'Adidas',
  'Uniqlo',
  'COS',
  'Mango',
  'Levi’s',
  'Reformation',
  'Everlane',
  'Patagonia',
  'Ralph Lauren',
  'Prada',
  'Acne Studios',
  'Carhartt',
  'Vans',
  'Converse',
  'Madewell',
  'Bottega',
  'Ganni',
  'Skims',
  'Alo',
];

const BRANDS_CACHE_KEY = 'brands_cache_v1';
const BRANDS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// Only the columns the brand picker actually renders.
const BRAND_PICKER_COLUMNS = 'id, "Brand Name", "Public URL", category';

interface BrandsCacheEnvelope {
  at: number;
  brands: Brand[];
}

let memoryBrands: Brand[] | null = null;
let inflightBrands: Promise<Brand[]> | null = null;

export function resetBrandsCacheForTests(): void {
  memoryBrands = null;
  inflightBrands = null;
}

async function fetchBrandsForPicker(): Promise<Brand[]> {
  const { data, error } = await supabase
    .from('brand')
    .select(BRAND_PICKER_COLUMNS);

  if (error) {
    throw new Error(`Failed to fetch brands: ${error.message}`);
  }

  return (data as unknown as Brand[]) || [];
}

async function persistBrandsCache(brands: Brand[]): Promise<void> {
  try {
    const envelope: BrandsCacheEnvelope = { at: Date.now(), brands };
    await AsyncStorage.setItem(BRANDS_CACHE_KEY, JSON.stringify(envelope));
  } catch {
    // Cache persistence is best-effort; the in-memory copy still works.
  }
}

async function refreshBrandsInBackground(): Promise<void> {
  try {
    const fresh = await fetchBrandsForPicker();
    if (fresh.length) {
      memoryBrands = fresh;
      await persistBrandsCache(fresh);
    }
  } catch {
    // Background refresh failures are silent — stale data keeps serving.
  }
}

/**
 * Brand list with memory → AsyncStorage → network fallback and
 * stale-while-revalidate refresh. Never waits on the network when any cached
 * copy exists.
 */
export async function getBrandsCached(): Promise<Brand[]> {
  if (memoryBrands && memoryBrands.length) {
    return memoryBrands;
  }
  if (inflightBrands) {
    return inflightBrands;
  }

  inflightBrands = (async () => {
    try {
      try {
        const raw = await AsyncStorage.getItem(BRANDS_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as BrandsCacheEnvelope;
          if (Array.isArray(parsed.brands) && parsed.brands.length) {
            memoryBrands = parsed.brands;
            if (Date.now() - parsed.at > BRANDS_CACHE_TTL_MS) {
              void refreshBrandsInBackground();
            }
            return parsed.brands;
          }
        }
      } catch {
        // Corrupt/unreadable cache — fall through to the network.
      }

      const fresh = await fetchBrandsForPicker();
      if (fresh.length) {
        memoryBrands = fresh;
        void persistBrandsCache(fresh);
      }
      return fresh;
    } finally {
      inflightBrands = null;
    }
  })();

  return inflightBrands;
}

/**
 * Fire-and-forget warmer: loads the brand list into cache and prefetches the
 * featured brands' logo images so the picker renders instantly. Best-effort —
 * all failures are swallowed.
 */
export async function prefetchBrands(): Promise<void> {
  try {
    const brands = await getBrandsCached();
    if (!brands.length) {
      return;
    }

    const byName = new Map<string, Brand>();
    brands.forEach((brand) => {
      const name = brand['Brand Name'];
      if (name) byName.set(name, brand);
    });

    const logoUrls = FEATURED_BRANDS
      .map((name) => byName.get(name)?.['Public URL'])
      .filter((url): url is string => Boolean(url));

    if (logoUrls.length) {
      await ExpoImage.prefetch(logoUrls);
    }
  } catch {
    // Prefetch is an optimization; never surface errors.
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/lib/services/__tests__/brandsService.test.ts`
Expected: PASS (7 tests)

- [ ] **Step 5: Typecheck and commit**

Run: `cd /Users/ifyodia/colorsoflife && npx tsc --noEmit` — no NEW errors in `brandsService.ts` (pre-existing errors exist in unrelated files).

```bash
cd /Users/ifyodia/colorsoflife
git add src/lib/services/brandsService.ts src/lib/services/__tests__/brandsService.test.ts
git commit -m "feat(brands): cached brand list with stale-while-revalidate + logo prefetch

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: BrandSelection — cached fetch + selected-brands chip row

**Files:**
- Modify: `src/components/onboarding/BrandSelection.tsx`
- Test: `src/components/onboarding/__tests__/brandSelectionFooter.test.ts` (new)

**Interfaces:**
- Consumes: `getBrandsCached`, `FEATURED_BRANDS` from `../../lib/services/brandsService` (Task 1).
- Produces: no interface changes — props contract unchanged.

- [ ] **Step 1: Write the failing test**

Create `src/components/onboarding/__tests__/brandSelectionFooter.test.ts` (source-level, matching the repo convention in `settingsPreferencesOnboardingScreens.test.ts`):

```ts
import fs from 'fs';
import path from 'path';

describe('BrandSelection footer + data loading', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'BrandSelection.tsx'),
    'utf8'
  );

  it('loads brands through the cached getter, not the raw fetch', () => {
    expect(source).toContain('getBrandsCached');
    expect(source).not.toContain('fetchBrands(');
  });

  it('imports the featured list from the service instead of a local copy', () => {
    expect(source).toContain('FEATURED_BRANDS');
    expect(source).toContain("from '../../lib/services/brandsService'");
    expect(source).not.toContain('const FEATURED_BRANDS');
  });

  it('renders a removable chip strip for selected brands', () => {
    expect(source).toContain('showSelected');
    expect(source).toContain('chipRow');
    expect(source).toContain('accessibilityLabel={`Remove ${name}`}');
  });

  it('starts expanded only when initial selections exist', () => {
    expect(source).toContain(
      'useState<boolean>((initialSelectedBrands ?? []).length > 0)'
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding/__tests__/brandSelectionFooter.test.ts`
Expected: FAIL on all 4 tests.

- [ ] **Step 3: Edit BrandSelection.tsx**

Apply these exact changes:

(a) Extend the react-native import (line 2-8) with `ScrollView` and `TouchableOpacity`:

```ts
import {
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
```

(b) Replace the service import (line 22):

```ts
import {
  getBrandsCached,
  FEATURED_BRANDS,
  Brand,
} from '../../lib/services/brandsService';
```

(c) Delete the entire local `FEATURED_BRANDS` array (lines 25-59 including the comment above it — the comment moves to the service in Task 1).

(d) In the component body, add the expand state right after the `selectedBrands` state declaration:

```ts
  // Chip strip visibility: starts expanded when arriving with saved picks
  // (the "what did I select before?" moment), collapsed during fresh runs.
  const [showSelected, setShowSelected] = useState<boolean>((initialSelectedBrands ?? []).length > 0);
```

(e) In the `loadBrands` effect, replace `const fetchedBrands = await fetchBrands();` with:

```ts
        const fetchedBrands = await getBrandsCached();
```

(f) Replace the entire `const footer = (...)` block with:

```tsx
  const footer = (
    <View style={styles.footerContent}>
      {canContinue && showSelected ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {selectedBrands.map((name) => (
            <TouchableOpacity
              key={name}
              style={styles.chip}
              onPress={() => toggleBrand(name)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${name}`}
            >
              <Text style={styles.chipText} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.chipRemove}>×</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
      {canContinue ? (
        <Text
          style={styles.footerText}
          onPress={() => setShowSelected((current) => !current)}
          suppressHighlighting
          accessibilityRole="button"
          accessibilityLabel={
            showSelected ? 'Hide selected brands' : 'Show selected brands'
          }
        >
          {`${selectedBrands.length} brand${
            selectedBrands.length === 1 ? '' : 's'
          } selected ${showSelected ? '▴' : '▾'}`}
        </Text>
      ) : (
        <Text style={styles.footerText}>
          Optional — drag around and tap any you love.
        </Text>
      )}
      <Animated.View
        style={[
          styles.primaryButton,
          !canContinue && styles.primaryButtonDisabled,
        ]}
      >
        <Text
          accessibilityRole="button"
          onPress={() => canContinue && onBrandsSelect(selectedBrands)}
          suppressHighlighting
          style={[
            styles.primaryButtonText,
            !canContinue && styles.primaryButtonTextDisabled,
          ]}
        >
          {submitLabel}
        </Text>
      </Animated.View>
    </View>
  );
```

(g) Add chip styles to the StyleSheet (next to `footerContent`):

```ts
  chipRow: {
    gap: 8,
    paddingHorizontal: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    backgroundColor: onboardingTheme.surface,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
    maxWidth: 160,
  },
  chipText: {
    color: onboardingTheme.text,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  chipRemove: {
    color: onboardingTheme.muted,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 16,
  },
```

- [ ] **Step 4: Run tests and typecheck**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding src/lib/services/__tests__/brandsService.test.ts && npx tsc --noEmit`
Expected: all PASS; no NEW tsc errors in touched files.

- [ ] **Step 5: Commit**

```bash
cd /Users/ifyodia/colorsoflife
git add src/components/onboarding/BrandSelection.tsx src/components/onboarding/__tests__/brandSelectionFooter.test.ts
git commit -m "feat(brands): tappable selected-brands chip row + cached brand loading

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: OnboardingFlow prefetch + full verification

**Files:**
- Modify: `src/components/onboarding/OnboardingFlow.tsx`
- Test: `src/components/onboarding/__tests__/brandSelectionFooter.test.ts` (append one test)

**Interfaces:**
- Consumes: `prefetchBrands` from Task 1.
- Produces: nothing new.

- [ ] **Step 1: Append the failing test**

Append to `src/components/onboarding/__tests__/brandSelectionFooter.test.ts`, inside the top-level `describe`:

```ts
  it('OnboardingFlow prefetches brands at mount so step 4 opens instantly', () => {
    const flowSource = fs.readFileSync(
      path.join(__dirname, '..', 'OnboardingFlow.tsx'),
      'utf8'
    );
    expect(flowSource).toContain('prefetchBrands');
    expect(flowSource).toContain("from '../../lib/services/brandsService'");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding/__tests__/brandSelectionFooter.test.ts`
Expected: FAIL on the new test only.

- [ ] **Step 3: Edit OnboardingFlow.tsx**

(a) Add the import after the existing `discoverFeedService` import (line 22):

```ts
import { prefetchBrands } from '../../lib/services/brandsService';
```

(b) Add this effect inside the component, immediately before the `hydrateFromProfile` useEffect (line ~91):

```ts
  // Warm the brand list + featured logos while the user walks steps 1-3, so
  // the brands step renders instantly when they reach it.
  useEffect(() => {
    void prefetchBrands();
  }, []);
```

- [ ] **Step 4: Run tests and typecheck**

Run: `cd /Users/ifyodia/colorsoflife && npx jest src/components/onboarding src/components/ui src/lib/services/__tests__/brandsService.test.ts && npx tsc --noEmit`
Expected: all PASS; no NEW tsc errors in touched files.

- [ ] **Step 5: Commit**

```bash
cd /Users/ifyodia/colorsoflife
git add src/components/onboarding/OnboardingFlow.tsx src/components/onboarding/__tests__/brandSelectionFooter.test.ts
git commit -m "feat(onboarding): prefetch brands at flow start

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Manual verification (post-implementation, on device/simulator)

1. Fresh onboarding: by the time you reach step 4, brands render with no
   "Loading brands..." flash; featured logos appear immediately.
2. Select 4 brands → tap "4 brands selected ▾" → chip strip appears; tap a
   chip → brand unchecks in both strip and cluster; count updates.
3. Re-enter brand editing from Settings with saved brands → strip starts
   expanded.
4. Kill and relaunch the app → brands step (via Settings) opens instantly
   from AsyncStorage cache.
