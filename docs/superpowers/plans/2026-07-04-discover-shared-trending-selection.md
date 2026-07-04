# Discover Shared Trending Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Discover's Trending category use the same selected items and refresh path as Chat's Trending action while leaving the Discover masonry UI and other category feeds unchanged.

**Architecture:** Add a small pure screen-state helper that replaces only the `trending` bucket when shared items are available and identifies the category that uses the shared selector. `DiscoverScreen` continues loading its existing feed map, requests shared Trending items concurrently, composes the two at the screen boundary, and routes only Trending refreshes to `trendingItemsService`.

**Tech Stack:** React Native, TypeScript, Jest, existing `discoverFeedService`, existing `trendingItemsService`

---

### Task 1: Shared Trending composition helper

**Files:**
- Create: `src/components/screens/discoverTrendingSelection.ts`
- Create: `src/components/screens/__tests__/discoverTrendingSelection.test.ts`

- [ ] **Step 1: Write the failing selection tests**

```ts
import type { SearchResult } from '../../../services/search';
import type { DiscoverCategory } from '../../../services/discoverFeedService';
import {
  applySharedTrendingSelection,
  usesSharedTrendingSelection,
} from '../discoverTrendingSelection';

const item = (id: string): SearchResult => ({
  id,
  title: id,
  brand: 'Brand',
  image: `https://images.example/${id}.jpg`,
  url: `https://store.example/${id}`,
});

const feed = {
  trending: [item('discover-trending')],
  'for you': [item('for-you')],
  tops: [],
  shirts: [],
  trousers: [],
  jeans: [],
  hoodies: [],
  jackets: [],
  outerwear: [],
  coats: [],
  shoes: [],
  jumpsuits: [],
  sets: [],
  dresses: [],
  skirts: [],
} satisfies Record<DiscoverCategory, SearchResult[]>;

describe('Discover shared Trending selection', () => {
  it('replaces only the Trending bucket when shared items exist', () => {
    const shared = [item('shared-1'), item('shared-2')];
    const result = applySharedTrendingSelection(feed, shared);

    expect(result.trending).toEqual(shared);
    expect(result['for you']).toBe(feed['for you']);
  });

  it('retains the Discover Trending bucket when shared results are empty', () => {
    expect(applySharedTrendingSelection(feed, [])).toBe(feed);
  });

  it('routes only the Trending category to the shared selector', () => {
    expect(usesSharedTrendingSelection('trending')).toBe(true);
    expect(usesSharedTrendingSelection('for you')).toBe(false);
    expect(usesSharedTrendingSelection('tops')).toBe(false);
  });
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `npm test -- --runInBand src/components/screens/__tests__/discoverTrendingSelection.test.ts`

Expected: FAIL because `../discoverTrendingSelection` does not exist.

- [ ] **Step 3: Implement the pure selection helper**

```ts
import type { SearchResult } from '../../services/search';
import type { DiscoverCategory } from '../../services/discoverFeedService';

export type DiscoverFeedMap = Record<DiscoverCategory, SearchResult[]>;

export function applySharedTrendingSelection(
  feed: DiscoverFeedMap,
  sharedTrending: SearchResult[],
): DiscoverFeedMap {
  if (sharedTrending.length === 0) return feed;
  return { ...feed, trending: sharedTrending };
}

export function usesSharedTrendingSelection(category: DiscoverCategory): boolean {
  return category === 'trending';
}
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `npm test -- --runInBand src/components/screens/__tests__/discoverTrendingSelection.test.ts`

Expected: PASS with 3 tests.

- [ ] **Step 5: Commit the helper and tests**

```bash
git add src/components/screens/discoverTrendingSelection.ts src/components/screens/__tests__/discoverTrendingSelection.test.ts
git commit -m "test: define shared Discover trending selection"
```

### Task 2: Route Discover Trending through the shared service

**Files:**
- Modify: `src/components/screens/DiscoverScreen.tsx:38-48`
- Modify: `src/components/screens/DiscoverScreen.tsx:117-156`

- [ ] **Step 1: Import the shared selector and Trending service**

Add these imports to `DiscoverScreen.tsx`:

```ts
import { trendingItemsService } from '../../services/trendingItemsService';
import {
  applySharedTrendingSelection,
  usesSharedTrendingSelection,
} from './discoverTrendingSelection';
```

- [ ] **Step 2: Compose shared Trending into the initial feed load**

Replace `loadFeed` with concurrent, failure-tolerant loading:

```ts
const loadFeed = useCallback(async (force = false) => {
  try {
    const [discoverResult, trendingResult] = await Promise.allSettled([
      force ? discoverFeedService.refreshFeed() : discoverFeedService.getFeed(),
      force
        ? trendingItemsService.refreshTrendingItems()
        : trendingItemsService.getTrendingItems(),
    ]);

    if (discoverResult.status === 'rejected') throw discoverResult.reason;

    const sharedTrending =
      trendingResult.status === 'fulfilled' ? trendingResult.value : [];
    setFeed(applySharedTrendingSelection(discoverResult.value, sharedTrending));
  } catch (err) {
    console.warn('DiscoverScreen: feed load failed', err);
  }
}, []);
```

This preserves the existing Discover Trending bucket whenever shared Trending is empty or rejects.

- [ ] **Step 3: Route only Trending pull-to-refresh through the shared service**

Replace `handleRefresh` with:

```ts
const handleRefresh = useCallback(async () => {
  setRefreshing(true);
  try {
    if (usesSharedTrendingSelection(activeCategory)) {
      const items = await trendingItemsService.refreshTrendingItems();
      setFeed((current) => applySharedTrendingSelection(current, items));
    } else {
      const items = await discoverFeedService.refreshCategory(activeCategory);
      setFeed((current) => ({
        ...current,
        [activeCategory]: items as FeedItem[],
      }));
    }
    setVisibleCount(PAGE_SIZE);
  } catch (err) {
    console.warn('DiscoverScreen: category refresh failed', err);
  } finally {
    setRefreshing(false);
  }
}, [activeCategory]);
```

- [ ] **Step 4: Run focused Discover tests**

Run: `npm test -- --runInBand src/components/screens/__tests__/discoverTrendingSelection.test.ts src/components/screens/__tests__/discoverMasonryLayout.test.ts src/services/__tests__/discoverFeedService.test.ts`

Expected: PASS. Existing masonry tests prove the card layout remains unchanged; the new tests prove only Trending selection is replaced.

- [ ] **Step 5: Verify the iOS JavaScript bundle and scoped diff**

Run: `rm -rf /tmp/glook-discover-trending-export && npx expo export --platform ios --output-dir /tmp/glook-discover-trending-export --clear`

Expected: iOS bundle and export complete successfully.

Run: `git diff --check && git diff -- src/components/screens/DiscoverScreen.tsx src/components/screens/discoverTrendingSelection.ts src/components/screens/__tests__/discoverTrendingSelection.test.ts`

Expected: no whitespace errors; no changes inside `DiscoverMasonryCard` or its styles.

- [ ] **Step 6: Commit the screen integration**

```bash
git add src/components/screens/DiscoverScreen.tsx
git commit -m "fix: share trending selection with Discover"
```

