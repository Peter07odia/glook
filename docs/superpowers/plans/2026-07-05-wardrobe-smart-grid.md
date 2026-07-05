# Wardrobe Smart Grid Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the active Wardrobe screen with the approved searchable, filterable Smart Grid and administrative-only multi-select workflow while preserving add-item, preparation, item-detail, and Try On behavior.

**Architecture:** Keep `WardrobeScreen` as the active navigation entrypoint, but move normalization and list derivation into a pure wardrobe feature module, Supabase mutations into a scoped bulk service, and visual units into focused wardrobe components. Extend the existing `user_favorites` wardrobe-membership row with `is_favorite` and `category_override` so personal organization never mutates a shared `fashion_items` record; do not create a wishlist model or delete shared records.

**Tech Stack:** React Native 0.81, Expo 54, TypeScript, React Navigation, Supabase PostgreSQL/JS, Jest with `jest-expo`, Lucide React Native.

---

## File Map

### Create

- `supabase/migrations/20260705120000_add_wardrobe_membership_favorite.sql` — persists favorite state and personal category overrides on wardrobe membership rows.
- `src/features/wardrobe/wardrobeLibrary.ts` — normalized view model, filters, sorting, and selection-safe list derivation.
- `src/features/wardrobe/__tests__/wardrobeLibrary.test.ts` — pure search/filter/sort tests.
- `src/services/wardrobeBulkService.ts` — user-scoped bulk category, favorite, and membership deletion operations.
- `src/services/__tests__/wardrobeBulkService.test.ts` — Supabase scope and partial-result tests.
- `src/components/wardrobe/WardrobeControls.tsx` — title, count, Add Item, search, categories, sort/filter/select controls.
- `src/components/wardrobe/WardrobeItemCard.tsx` — Smart Grid card and selection/preparation states.
- `src/components/wardrobe/WardrobeFilterSheet.tsx` — draft filters with Apply, Clear All, and cancel semantics.
- `src/components/wardrobe/WardrobeBulkActions.tsx` — bulk action bar, category chooser, favorite choice, and delete confirmation.
- `src/components/screens/__tests__/wardrobeSmartGridSource.test.ts` — screen wiring and regression contract.

### Modify

- `src/types/database.types.ts` — add `is_favorite` and `category_override` to generated `user_favorites` Row/Insert/Update shapes.
- `src/services/searchItemToWardrobeService.ts` — return membership ID, favorite state, and personal category override with wardrobe data.
- `src/components/ui/CategoryEditModal.tsx` — allow Wardrobe to persist a user-scoped category override while retaining the current fallback behavior.
- `src/components/ui/AddItemCard.tsx` — expose an imperative `openPicker()` method for the header action.
- `src/components/screens/WardrobeScreen.tsx` — replace the current inline category/grid UI with the Smart Grid composition and bulk workflow.
- `src/components/screens/__tests__/wardrobeScreenFallback.test.ts` — update the no-demo-data contract for the refactored screen.

### Additional test files to create

- `src/services/__tests__/searchItemToWardrobeFavoriteState.test.ts`
- `src/components/ui/__tests__/addItemCardHandleSource.test.ts`
- `src/components/wardrobe/__tests__/wardrobeControlsSource.test.ts`
- `src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts`
- `src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts`
- `src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts`

## Task 1: Persist and Load Wardrobe Membership Metadata

**Files:**

- Create: `supabase/migrations/20260705120000_add_wardrobe_membership_favorite.sql`
- Create: `src/services/__tests__/searchItemToWardrobeFavoriteState.test.ts`
- Modify: `src/types/database.types.ts:526-555`
- Modify: `src/services/searchItemToWardrobeService.ts:35-56`
- Modify: `src/services/searchItemToWardrobeService.ts:976-1090`

- [ ] **Step 1: Write the failing mapping test**

Create a mocked Supabase response containing membership metadata, then assert the favorite and user-specific category are returned:

```ts
jest.mock('../../lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../../lib/supabase';
import { searchItemToWardrobeService } from '../searchItemToWardrobeService';

describe('wardrobe membership favorite mapping', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns membership id and is_favorite from the wardrobe row', async () => {
    const order = jest.fn().mockResolvedValue({
      data: [{
        id: 'membership-1',
        is_favorite: true,
        category_override: 'bottoms',
        fashion_items: {
          id: 'item-1',
          name: 'Black Ribbed Tee',
          description: null,
          gender_target: 'unisex',
          price: null,
          images: ['https://example.com/tee.png'],
          flat_lay_url: null,
          flat_lay_processing_status: null,
          flat_lay_metadata: null,
          style_attributes: { source_type: 'user_upload' },
          created_at: '2026-07-05T12:00:00.000Z',
          category_id: 'category-1',
          categories: { name: 'tops' },
        },
      }],
      error: null,
    });
    const eqCollection = jest.fn().mockReturnValue({ order });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const select = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ select });

    const result = await searchItemToWardrobeService.getWardrobeItems('user-1');

    expect(result).toEqual([
      expect.objectContaining({
        id: 'item-1',
        membership_id: 'membership-1',
        is_favorite: true,
        category_type: 'bottoms',
      }),
    ]);
  });
});
```

- [ ] **Step 2: Run the focused test and confirm it fails**

Run:

```bash
npm test -- --runInBand src/services/__tests__/searchItemToWardrobeFavoriteState.test.ts
```

Expected: FAIL because membership metadata is not mapped and the personal category override is not applied.

- [ ] **Step 3: Add the database migration**

Create the migration with exactly this schema change:

```sql
alter table public.user_favorites
  add column if not exists is_favorite boolean not null default false,
  add column if not exists category_override text null;

alter table public.user_favorites
  drop constraint if exists user_favorites_category_override_check;

alter table public.user_favorites
  add constraint user_favorites_category_override_check
  check (
    category_override is null or category_override in (
      'outfit_set', 'tops', 'bottoms', 'outerwear', 'dresses', 'footwear', 'accessories'
    )
  );

create index if not exists idx_user_favorites_wardrobe_favorite
  on public.user_favorites (user_id, is_favorite)
  where collection_name = 'wardrobe';

create index if not exists idx_user_favorites_wardrobe_category_override
  on public.user_favorites (user_id, category_override)
  where collection_name = 'wardrobe' and category_override is not null;
```

Do not modify RLS policies; existing row ownership policies continue to govern the new column.

- [ ] **Step 4: Update generated TypeScript table shapes**

Add both membership fields to all three `user_favorites` shapes:

```ts
Row: {
  id: string
  user_id: string
  item_id: string
  collection_name: string
  notes: string | null
  is_favorite: boolean
  category_override: string | null
  created_at: string
}
Insert: {
  id?: string
  user_id: string
  item_id: string
  collection_name?: string
  notes?: string | null
  is_favorite?: boolean
  category_override?: string | null
  created_at?: string
}
Update: {
  id?: string
  user_id?: string
  item_id?: string
  collection_name?: string
  notes?: string | null
  is_favorite?: boolean
  category_override?: string | null
  created_at?: string
}
```

- [ ] **Step 5: Extend the wardrobe service result**

Add fields to `SavedWardrobeItem`:

```ts
membership_id: string;
is_favorite: boolean;
category_override?: 'outfit_set' | 'tops' | 'bottoms' | 'outerwear' | 'dresses' | 'footwear' | 'accessories' | null;
```

Add `is_favorite` to the outer `user_favorites` select and map the row:

```ts
.select(`
  id,
  is_favorite,
  category_override,
  fashion_items (
    id,
    name,
    description,
    gender_target,
    price,
    images,
    flat_lay_url,
    flat_lay_processing_status,
    flat_lay_metadata,
    style_attributes,
    created_at,
    category_id,
    categories (name)
  )
`)
```

```ts
return {
  id: fashionItem.id,
  membership_id: item.id,
  is_favorite: item.is_favorite === true,
  name: fashionItem.name,
  image_url: fashionItem.images?.[0] || '',
  flat_lay_url: fashionItem.flat_lay_url,
  flat_lay_processing_status: fashionItem.flat_lay_processing_status,
  safety_status: normalizeItemSafetyStatus(
    fashionItem.style_attributes?.safety?.status || fashionItem.flat_lay_metadata?.safety?.status,
  ),
  safety_reason: fashionItem.style_attributes?.safety?.reason || fashionItem.flat_lay_metadata?.safety?.reason || null,
  safety_metadata: fashionItem.style_attributes?.safety || fashionItem.flat_lay_metadata?.safety || null,
  safety_checked_at: fashionItem.style_attributes?.safety?.checkedAt || fashionItem.flat_lay_metadata?.safety?.checkedAt || null,
  price: fashionItem.price,
  brand,
  original_url: fashionItem.style_attributes?.original_url,
  source_type: fashionItem.style_attributes?.source_type || 'search',
  category_type: this.normalizeWardrobeCategoryType(item.category_override) || categoryType,
  category_override: item.category_override || null,
  gender_target: fashionItem.gender_target || 'unknown',
  supabase_category_name: supabaseCategoryName,
  categorization_confidence: categorizationConfidence,
  ai_analysis: aiAnalysis,
  style_attributes: fashionItem.style_attributes || null,
  created_at: fashionItem.created_at,
};
```

- [ ] **Step 6: Run the focused test and typecheck**

Run:

```bash
npm test -- --runInBand src/services/__tests__/searchItemToWardrobeFavoriteState.test.ts
npm run typecheck
```

Expected: focused test PASS; TypeScript exits 0.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260705120000_add_wardrobe_membership_favorite.sql src/types/database.types.ts src/services/searchItemToWardrobeService.ts src/services/__tests__/searchItemToWardrobeFavoriteState.test.ts
git commit -m "feat(wardrobe): persist membership metadata"
```

## Task 2: Add the Normalized Wardrobe Library

**Files:**

- Create: `src/features/wardrobe/wardrobeLibrary.ts`
- Create: `src/features/wardrobe/__tests__/wardrobeLibrary.test.ts`

- [ ] **Step 1: Write failing tests for normalization and list derivation**

Cover search, cross-group AND, within-group OR, sorts, and missing metadata:

```ts
import {
  createEmptyWardrobeFilters,
  deriveVisibleWardrobeItems,
  normalizeWardrobeItem,
  type WardrobeItemViewModel,
} from '../wardrobeLibrary';

const items: WardrobeItemViewModel[] = [
  {
    id: '1', membershipId: 'm1', name: 'Black Ribbed Tee', brand: 'Glook',
    imageUri: 'tee.png', originalImageUri: 'tee.png', flatLayImageUri: null,
    flatLayStatus: null, safetyStatus: null, sourceType: 'user_upload',
    category: 'tops', colors: ['black'], seasons: ['fall', 'winter'],
    occasions: ['casual'], createdAt: '2026-07-05T12:00:00.000Z',
    isFavorite: true, raw: {} as any,
  },
  {
    id: '2', membershipId: 'm2', name: 'Blue Office Trouser', brand: 'North',
    imageUri: 'trouser.png', originalImageUri: 'trouser.png', flatLayImageUri: null,
    flatLayStatus: null, safetyStatus: null, sourceType: 'search',
    category: 'bottoms', colors: ['blue'], seasons: ['spring'],
    occasions: ['work'], createdAt: '2026-07-01T12:00:00.000Z',
    isFavorite: false, raw: {} as any,
  },
];

describe('wardrobeLibrary', () => {
  it('normalizes AI metadata without inventing missing tags', () => {
    const result = normalizeWardrobeItem({
      id: '1', membership_id: 'm1', name: 'Tee', image_url: 'tee.png',
      source_type: 'user_upload', category_type: 'tops', is_favorite: false,
      ai_analysis: { colors: { primary: 'Black' }, seasons: ['fall'], occasions: ['casual'] },
    } as any);
    expect(result.colors).toEqual(['black']);
    expect(result.seasons).toEqual(['fall']);
    expect(result.occasions).toEqual(['casual']);
    expect(result.brand).toBe('Unknown Brand');
  });

  it('combines search, category, and filter groups', () => {
    const filters = { ...createEmptyWardrobeFilters(), colors: ['black'], seasons: ['winter'] };
    expect(deriveVisibleWardrobeItems(items, {
      query: 'glook', category: 'tops', filters, sort: 'newest',
    }).map(item => item.id)).toEqual(['1']);
  });

  it('uses OR within one filter group', () => {
    const filters = { ...createEmptyWardrobeFilters(), colors: ['black', 'blue'] };
    expect(deriveVisibleWardrobeItems(items, {
      query: '', category: 'all', filters, sort: 'a-z',
    }).map(item => item.id)).toEqual(['1', '2']);
  });

  it('applies the detailed category filter independently of the quick category', () => {
    const filters = { ...createEmptyWardrobeFilters(), categories: ['bottoms'] };
    expect(deriveVisibleWardrobeItems(items, {
      query: '', category: 'all', filters, sort: 'newest',
    }).map(item => item.id)).toEqual(['2']);
  });

  it('sorts newest, oldest, and a-z', () => {
    const filters = createEmptyWardrobeFilters();
    expect(deriveVisibleWardrobeItems(items, { query: '', category: 'all', filters, sort: 'newest' }).map(i => i.id)).toEqual(['1', '2']);
    expect(deriveVisibleWardrobeItems(items, { query: '', category: 'all', filters, sort: 'oldest' }).map(i => i.id)).toEqual(['2', '1']);
    expect(deriveVisibleWardrobeItems(items, { query: '', category: 'all', filters, sort: 'a-z' }).map(i => i.id)).toEqual(['1', '2']);
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
npm test -- --runInBand src/features/wardrobe/__tests__/wardrobeLibrary.test.ts
```

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the domain types and normalization**

Define these exact public contracts:

```ts
import type { SavedWardrobeItem } from '../../services/searchItemToWardrobeService';

export type WardrobeSort = 'newest' | 'oldest' | 'a-z';

export interface WardrobeFilters {
  categories: string[];
  colors: string[];
  brands: string[];
  favoritesOnly: boolean;
  seasons: string[];
  occasions: string[];
}

export interface WardrobeItemViewModel {
  id: string;
  membershipId: string;
  name: string;
  brand: string;
  imageUri: string;
  originalImageUri: string | null;
  flatLayImageUri: string | null;
  flatLayStatus: 'pending' | 'processing' | 'completed' | 'failed' | null;
  safetyStatus: string | null;
  sourceType: 'search' | 'user_upload' | 'discover_extraction';
  category: string;
  colors: string[];
  seasons: string[];
  occasions: string[];
  createdAt: string;
  isFavorite: boolean;
  raw: SavedWardrobeItem;
}

export const createEmptyWardrobeFilters = (): WardrobeFilters => ({
  categories: [], colors: [], brands: [], favoritesOnly: false, seasons: [], occasions: [],
});
```

Implement `normalizeWardrobeItem(item)` using `flat_lay_url || image_url` for uploads and `image_url || flat_lay_url` for search items, lowercase/deduplicated metadata arrays, and an empty string only when both image URLs are absent. Normalize `footwear` to the UI category ID `shoes`; use `uncategorized` only when no persisted category exists. Read color, season, and occasion values from `ai_analysis`; do not infer new values from names.

- [ ] **Step 4: Implement deterministic list derivation**

Use one pure function:

```ts
export function deriveVisibleWardrobeItems(
  items: WardrobeItemViewModel[],
  state: { query: string; category: string; filters: WardrobeFilters; sort: WardrobeSort },
): WardrobeItemViewModel[] {
  const query = state.query.trim().toLowerCase();
  const matchesAny = (values: string[], selected: string[]) =>
    selected.length === 0 || selected.some(value => values.includes(value.toLowerCase()));

  return items
    .filter(item => state.category === 'all' || item.category === state.category || (state.category === 'shoes' && item.category === 'footwear'))
    .filter(item => !query || [item.name, item.brand, item.category, ...item.colors, ...item.seasons, ...item.occasions]
      .some(value => value.toLowerCase().includes(query)))
    .filter(item => matchesAny([item.category], state.filters.categories))
    .filter(item => matchesAny(item.colors, state.filters.colors))
    .filter(item => matchesAny([item.brand.toLowerCase()], state.filters.brands.map(value => value.toLowerCase())))
    .filter(item => matchesAny(item.seasons, state.filters.seasons))
    .filter(item => matchesAny(item.occasions, state.filters.occasions))
    .filter(item => !state.filters.favoritesOnly || item.isFavorite)
    .sort((left, right) => {
      if (state.sort === 'a-z') return left.name.localeCompare(right.name);
      const delta = new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
      return state.sort === 'oldest' ? delta : -delta;
    });
}
```

- [ ] **Step 5: Run tests and typecheck**

```bash
npm test -- --runInBand src/features/wardrobe/__tests__/wardrobeLibrary.test.ts
npm run typecheck
```

Expected: PASS and exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/features/wardrobe/wardrobeLibrary.ts src/features/wardrobe/__tests__/wardrobeLibrary.test.ts
git commit -m "feat(wardrobe): add smart grid list model"
```

## Task 3: Add User-Scoped Bulk Wardrobe Mutations

**Files:**

- Create: `src/services/wardrobeBulkService.ts`
- Create: `src/services/__tests__/wardrobeBulkService.test.ts`

- [ ] **Step 1: Write failing service tests**

Test that favorite and delete calls include all three guards and that missing returned IDs become failures:

```ts
jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }));

import { supabase } from '../../lib/supabase';
import { wardrobeBulkService } from '../wardrobeBulkService';

describe('wardrobeBulkService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('favorites only scoped wardrobe memberships and reports missing ids', async () => {
    const select = jest.fn().mockResolvedValue({ data: [{ item_id: 'item-1' }], error: null });
    const inItems = jest.fn().mockReturnValue({ select });
    const eqCollection = jest.fn().mockReturnValue({ in: inItems });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const update = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    const result = await wardrobeBulkService.setFavorite('user-1', ['item-1', 'item-2'], true);

    expect(update).toHaveBeenCalledWith({ is_favorite: true });
    expect(eqUser).toHaveBeenCalledWith('user_id', 'user-1');
    expect(eqCollection).toHaveBeenCalledWith('collection_name', 'wardrobe');
    expect(result).toEqual({ succeededIds: ['item-1'], failedIds: ['item-2'], error: undefined });
  });

  it('deletes memberships without deleting fashion_items', async () => {
    const select = jest.fn().mockResolvedValue({ data: [{ item_id: 'item-1' }], error: null });
    const inItems = jest.fn().mockReturnValue({ select });
    const eqCollection = jest.fn().mockReturnValue({ in: inItems });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const remove = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ delete: remove });

    await wardrobeBulkService.removeMemberships('user-1', ['item-1']);

    expect(supabase.from).toHaveBeenCalledWith('user_favorites');
    expect(remove).toHaveBeenCalled();
    expect(supabase.from).not.toHaveBeenCalledWith('fashion_items');
  });

  it('stores category organization on the membership row', async () => {
    const select = jest.fn().mockResolvedValue({ data: [{ item_id: 'item-1' }], error: null });
    const inItems = jest.fn().mockReturnValue({ select });
    const eqCollection = jest.fn().mockReturnValue({ in: inItems });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const update = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    await wardrobeBulkService.moveCategory('user-1', ['item-1'], 'bottoms');

    expect(update).toHaveBeenCalledWith({ category_override: 'bottoms' });
    expect(supabase.from).toHaveBeenCalledWith('user_favorites');
    expect(supabase.from).not.toHaveBeenCalledWith('fashion_items');
  });
});
```

- [ ] **Step 2: Run tests and confirm failure**

```bash
npm test -- --runInBand src/services/__tests__/wardrobeBulkService.test.ts
```

Expected: FAIL because the service does not exist.

- [ ] **Step 3: Implement the result contract and membership mutations**

```ts
import { supabase } from '../lib/supabase';
import type { CategoryType } from './itemCategorizationService';

export interface WardrobeBulkResult {
  succeededIds: string[];
  failedIds: string[];
  error?: string;
}

const toResult = (requestedIds: string[], rows: Array<{ item_id: string }> | null, error?: string): WardrobeBulkResult => {
  const succeededIds = rows?.map(row => row.item_id) ?? [];
  const succeeded = new Set(succeededIds);
  return { succeededIds, failedIds: requestedIds.filter(id => !succeeded.has(id)), error };
};

export const wardrobeBulkService = {
  async setFavorite(userId: string, itemIds: string[], value: boolean): Promise<WardrobeBulkResult> {
    const { data, error } = await supabase.from('user_favorites')
      .update({ is_favorite: value })
      .eq('user_id', userId)
      .eq('collection_name', 'wardrobe')
      .in('item_id', itemIds)
      .select('item_id');
    return toResult(itemIds, data, error?.message);
  },

  async moveCategory(userId: string, itemIds: string[], category: CategoryType): Promise<WardrobeBulkResult> {
    const { data, error } = await supabase.from('user_favorites')
      .update({ category_override: category })
      .eq('user_id', userId)
      .eq('collection_name', 'wardrobe')
      .in('item_id', itemIds)
      .select('item_id');
    return toResult(itemIds, data, error?.message);
  },

  async removeMemberships(userId: string, itemIds: string[]): Promise<WardrobeBulkResult> {
    const { data, error } = await supabase.from('user_favorites')
      .delete()
      .eq('user_id', userId)
      .eq('collection_name', 'wardrobe')
      .in('item_id', itemIds)
      .select('item_id');
    return toResult(itemIds, data, error?.message);
  },
};
```

- [ ] **Step 4: Add a database-error test**

Mock the final query with `{ data: null, error: { message: 'permission denied' } }` and assert the result is:

```ts
{
  succeededIds: [],
  failedIds: ['item-1', 'item-2'],
  error: 'permission denied',
}
```

- [ ] **Step 5: Run service tests and typecheck**

```bash
npm test -- --runInBand src/services/__tests__/wardrobeBulkService.test.ts
npm run typecheck
```

Expected: PASS and exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/services/wardrobeBulkService.ts src/services/__tests__/wardrobeBulkService.test.ts
git commit -m "feat(wardrobe): add scoped bulk mutations"
```

## Task 4: Move Add Item Behind the Header Action

**Files:**

- Modify: `src/components/ui/AddItemCard.tsx:20-165`
- Create: `src/components/ui/__tests__/addItemCardHandleSource.test.ts`

- [ ] **Step 1: Write a failing source-contract test**

```ts
import fs from 'fs';
import path from 'path';

describe('AddItemCard imperative API', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'AddItemCard.tsx'), 'utf8');

  it('exposes the same picker flow to non-tile controls', () => {
    expect(source).toContain('openPicker: () => void');
    expect(source).toContain('openPicker: handleAddItemPress');
  });
});
```

- [ ] **Step 2: Run the test and confirm failure**

```bash
npm test -- --runInBand src/components/ui/__tests__/addItemCardHandleSource.test.ts
```

Expected: FAIL because `openPicker` is absent.

- [ ] **Step 3: Expose the existing picker through the ref**

Change the handle and move `useImperativeHandle` below `handleAddItemPress`:

```ts
export interface AddItemCardHandle {
  retryPipeline: (asset: ImagePicker.ImagePickerAsset, tempId: string) => void;
  openPicker: () => void;
}
```

```ts
useImperativeHandle(ref, () => ({
  retryPipeline(asset: ImagePicker.ImagePickerAsset, tempId: string) {
    runPipeline(asset, tempId);
  },
  openPicker: handleAddItemPress,
}), [handleAddItemPress, runPipeline]);
```

Keep the existing tile render temporarily. Task 8 will render it off-layout as the pipeline host and invoke `openPicker()` from the header.

- [ ] **Step 4: Run the focused test and typecheck**

```bash
npm test -- --runInBand src/components/ui/__tests__/addItemCardHandleSource.test.ts
npm run typecheck
```

Expected: PASS and exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/AddItemCard.tsx src/components/ui/__tests__/addItemCardHandleSource.test.ts
git commit -m "refactor(wardrobe): expose add item picker action"
```

## Task 5: Build Wardrobe Header and Browsing Controls

**Files:**

- Create: `src/components/wardrobe/WardrobeControls.tsx`
- Create: `src/components/wardrobe/__tests__/wardrobeControlsSource.test.ts`

- [ ] **Step 1: Write the failing control contract test**

```ts
import fs from 'fs';
import path from 'path';

describe('WardrobeControls', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeControls.tsx'), 'utf8');

  it('contains approved actions and only approved sorts', () => {
    expect(source).toContain('My Wardrobe');
    expect(source).toContain('Search item, color, brand, or style');
    expect(source).toContain("'newest'");
    expect(source).toContain("'oldest'");
    expect(source).toContain("'a-z'");
    expect(source).not.toContain('Most Worn');
    expect(source).not.toContain('Build Look');
  });
});
```

- [ ] **Step 2: Run the test and confirm failure**

```bash
npm test -- --runInBand src/components/wardrobe/__tests__/wardrobeControlsSource.test.ts
```

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the exact public control contract**

```ts
import type { WardrobeSort } from '../../features/wardrobe/wardrobeLibrary';

export interface WardrobeControlsProps {
  totalCount: number;
  query: string;
  category: string;
  activeFilterCount: number;
  sort: WardrobeSort;
  selecting: boolean;
  allVisibleSelected: boolean;
  onQueryChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onSortChange: (value: WardrobeSort) => void;
  onOpenFilters: () => void;
  onAddItem: () => void;
  onStartSelection: () => void;
  onCancelSelection: () => void;
  onToggleSelectAll: () => void;
}
```

Render:

1. Title, `totalCount` label, and a 44-point Add button.
2. A controlled `TextInput` with the approved placeholder.
3. `WARDROBE_FILTERS` in a horizontal `ScrollView`.
4. Sort menu with Newest, Oldest, A-Z only.
5. Filter button with count badge.
6. Select in normal mode; Cancel and Select All/Deselect All in selection mode.

Use `colors`, `Search`, `SlidersHorizontal`, `Plus`, and `CheckSquare` from the current design system. Every action receives an explicit `accessibilityLabel`.

- [ ] **Step 4: Run the control test and typecheck**

```bash
npm test -- --runInBand src/components/wardrobe/__tests__/wardrobeControlsSource.test.ts
npm run typecheck
```

Expected: PASS and exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/wardrobe/WardrobeControls.tsx src/components/wardrobe/__tests__/wardrobeControlsSource.test.ts
git commit -m "feat(wardrobe): add smart grid browsing controls"
```

## Task 6: Build the Smart Grid Card and Grid States

**Files:**

- Create: `src/components/wardrobe/WardrobeItemCard.tsx`
- Create: `src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts`

- [ ] **Step 1: Write the failing card contract test**

```ts
import fs from 'fs';
import path from 'path';

describe('WardrobeItemCard', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeItemCard.tsx'), 'utf8');

  it('supports metadata, selection, favorite, and preparation states', () => {
    expect(source).toContain('item.colors[0]');
    expect(source).toContain('item.seasons.slice(0, 1)');
    expect(source).toContain('item.occasions.slice(0, 1)');
    expect(source).toContain('accessibilityState={{ selected }}');
    expect(source).toContain("flatLayStatus === 'failed'");
    expect(source).toContain('onRetryPreparation');
  });
});
```

- [ ] **Step 2: Run the test and confirm failure**

```bash
npm test -- --runInBand src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts
```

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the card interface and interaction rules**

```ts
export interface WardrobeItemCardProps {
  item: WardrobeItemViewModel;
  selecting: boolean;
  selected: boolean;
  onPress: (item: WardrobeItemViewModel) => void;
  onLongPress: (item: WardrobeItemViewModel) => void;
  onToggleSelection: (itemId: string) => void;
  onRetryPreparation: (item: WardrobeItemViewModel) => void;
}
```

Normal press calls `onPress(item)`. Long press starts selection and selects the item. In selection mode, press calls `onToggleSelection(item.id)` and never opens details.

Use a two-part card:

- Image region with `resizeMode="contain"`, source/favorite indicator, selection circle, and preparation overlay.
- Metadata region with one-line name, category plus primary color, and at most one season and one occasion tag.

Use `minHeight: 44` for actionable overlays, a 12-point card radius, and a visible check icon plus border for selection so color is not the only cue.

- [ ] **Step 4: Run the card test and typecheck**

```bash
npm test -- --runInBand src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts
npm run typecheck
```

Expected: PASS and exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/wardrobe/WardrobeItemCard.tsx src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts
git commit -m "feat(wardrobe): add smart grid item card"
```

## Task 7: Build the Styling Filter Sheet

**Files:**

- Create: `src/components/wardrobe/WardrobeFilterSheet.tsx`
- Create: `src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts`

- [ ] **Step 1: Write a failing source-contract test**

```ts
import fs from 'fs';
import path from 'path';

describe('WardrobeFilterSheet', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeFilterSheet.tsx'), 'utf8');

  it('supports the approved filter groups and draft semantics', () => {
    expect(source).toContain('Category');
    expect(source).toContain('Color');
    expect(source).toContain('Brand');
    expect(source).toContain('Favorites');
    expect(source).toContain('Season');
    expect(source).toContain('Occasion');
    expect(source).toContain('onApply(draft)');
    expect(source).toContain('createEmptyWardrobeFilters()');
  });
});
```

- [ ] **Step 2: Run the test and confirm failure**

```bash
npm test -- --runInBand src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts
```

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the filter sheet contract**

```ts
export interface WardrobeFilterSheetProps {
  visible: boolean;
  applied: WardrobeFilters;
  available: {
    categories: string[];
    colors: string[];
    brands: string[];
    seasons: string[];
    occasions: string[];
  };
  onClose: () => void;
  onApply: (filters: WardrobeFilters) => void;
}
```

On `visible` becoming true, copy `applied` into local `draft`. Toggling controls changes `draft` only. Apply calls `onApply(draft)` then `onClose()`. Clear All sets `draft` to `createEmptyWardrobeFilters()` but does not change query, quick category, or sort. Closing without Apply discards the draft.

Render the sheet with React Native `Modal`, a scrollable body, one section per approved filter group, and fixed Cancel/Apply actions above the safe-area inset.

- [ ] **Step 4: Run the filter test and typecheck**

```bash
npm test -- --runInBand src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts
npm run typecheck
```

Expected: PASS and exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/wardrobe/WardrobeFilterSheet.tsx src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts
git commit -m "feat(wardrobe): add styling filter sheet"
```

## Task 8: Build Administrative Bulk Actions

**Files:**

- Create: `src/components/wardrobe/WardrobeBulkActions.tsx`
- Create: `src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts`

- [ ] **Step 1: Write the failing action-contract test**

```ts
import fs from 'fs';
import path from 'path';

describe('WardrobeBulkActions', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeBulkActions.tsx'), 'utf8');

  it('contains only administrative actions', () => {
    expect(source).toContain('Move Category');
    expect(source).toContain('Favorite');
    expect(source).toContain('Unfavorite');
    expect(source).toContain('Delete');
    expect(source).not.toContain('Build Look');
    expect(source).not.toContain('Try On');
  });

  it('confirms deletion with the selection count', () => {
    expect(source).toContain('selectedCount');
    expect(source).toContain('Remove ${selectedCount}');
  });
});
```

- [ ] **Step 2: Run the test and confirm failure**

```bash
npm test -- --runInBand src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts
```

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the action interface**

```ts
export type BulkFavoriteMode = 'favorite' | 'unfavorite' | 'mixed';

export interface WardrobeBulkActionsProps {
  selectedCount: number;
  favoriteMode: BulkFavoriteMode;
  busyAction: 'category' | 'favorite' | 'delete' | null;
  error: string | null;
  onMoveCategory: (category: CategoryType) => void;
  onSetFavorite: (value: boolean) => void;
  onDelete: () => void;
  onDismissError: () => void;
}
```

The fixed bottom bar shows count, Move Category, the computed favorite label, and Delete. Move Category opens a category modal using `WARDROBE_CATEGORY_OPTIONS`. Mixed favorite state opens a two-choice modal for Favorite All and Unfavorite All. Delete opens a destructive confirmation whose title is ``Remove ${selectedCount} items?`` and whose body states that shared catalog records are not deleted.

Disable all actions while `busyAction` is non-null and place the bar above the bottom tab plus safe-area inset.

- [ ] **Step 4: Run the action test and typecheck**

```bash
npm test -- --runInBand src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts
npm run typecheck
```

Expected: PASS and exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/wardrobe/WardrobeBulkActions.tsx src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts
git commit -m "feat(wardrobe): add administrative bulk actions"
```

## Task 9: Integrate the Smart Grid into the Active Wardrobe Screen

**Files:**

- Create: `src/components/screens/__tests__/wardrobeSmartGridSource.test.ts`
- Modify: `src/components/ui/CategoryEditModal.tsx:28-105`
- Modify: `src/components/screens/WardrobeScreen.tsx:1-1080`
- Modify: `src/components/screens/__tests__/wardrobeScreenFallback.test.ts`

- [ ] **Step 1: Write the failing integration source test**

```ts
import fs from 'fs';
import path from 'path';

describe('WardrobeScreen Smart Grid integration', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'WardrobeScreen.tsx'), 'utf8');

  it('uses the approved Smart Grid pieces', () => {
    expect(source).toContain('<WardrobeControls');
    expect(source).toContain('<WardrobeItemCard');
    expect(source).toContain('<WardrobeFilterSheet');
    expect(source).toContain('<WardrobeBulkActions');
    expect(source).toContain('numColumns={2}');
  });

  it('does not render AddItemCard as a grid tile', () => {
    expect(source).toContain('addItemCardRef.current?.openPicker()');
    expect(source).not.toContain('style={styles.addItemTile}');
  });

  it('keeps styling out of selection mode', () => {
    expect(source).not.toContain('handleSelectedItemsTryOn');
    expect(source).not.toContain('handleBuildLook');
  });
});
```

- [ ] **Step 2: Run the integration test and confirm failure**

```bash
npm test -- --runInBand src/components/screens/__tests__/wardrobeSmartGridSource.test.ts
```

Expected: FAIL because the screen still uses the inline grid.

- [ ] **Step 3: Replace ad hoc item formatting with normalized models**

After `getWardrobeItems`, normalize once:

```ts
const loadedItems = await searchItemToWardrobeService.getWardrobeItems(authUser.id);
setWardrobeItems(loadedItems.map(normalizeWardrobeItem));
```

Change screen state to:

```ts
const [wardrobeItems, setWardrobeItems] = useState<WardrobeItemViewModel[]>([]);
const [query, setQuery] = useState('');
const [selectedCategory, setSelectedCategory] = useState('all');
const [filters, setFilters] = useState(createEmptyWardrobeFilters);
const [sort, setSort] = useState<WardrobeSort>('newest');
const [filterSheetVisible, setFilterSheetVisible] = useState(false);
const [selecting, setSelecting] = useState(false);
const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
const [busyAction, setBusyAction] = useState<'category' | 'favorite' | 'delete' | null>(null);
const [bulkError, setBulkError] = useState<string | null>(null);
```

- [ ] **Step 4: Derive visible results and safe selection**

```ts
const visibleItems = useMemo(() => deriveVisibleWardrobeItems(wardrobeItems, {
  query, category: selectedCategory, filters, sort,
}), [filters, query, selectedCategory, sort, wardrobeItems]);

const visibleIds = useMemo(() => new Set(visibleItems.map(item => item.id)), [visibleItems]);

useEffect(() => {
  setSelectedIds(previous => new Set([...previous].filter(id => visibleIds.has(id))));
}, [query, selectedCategory, filters, visibleIds]);
```

Do not include `sort` in the selection-pruning effect.

- [ ] **Step 5: Wire selection behavior**

Implement:

```ts
const toggleSelection = (itemId: string) => setSelectedIds(previous => {
  const next = new Set(previous);
  next.has(itemId) ? next.delete(itemId) : next.add(itemId);
  return next;
});

const toggleSelectAll = () => setSelectedIds(previous => {
  const allVisibleSelected = visibleItems.length > 0 && visibleItems.every(item => previous.has(item.id));
  return allVisibleSelected ? new Set() : new Set(visibleItems.map(item => item.id));
});

const cancelSelection = () => {
  setSelecting(false);
  setSelectedIds(new Set());
  setBulkError(null);
};
```

Long press enters selection mode and selects that garment. Normal press in selection mode toggles selection. Normal press outside selection mode opens the existing product modal.

- [ ] **Step 6: Wire optimistic category and favorite mutations**

For each operation:

1. Save a snapshot of selected items.
2. Update matching local items immediately.
3. Call `wardrobeBulkService`.
4. Roll back only IDs in `failedIds`.
5. Keep failed IDs selected and show a count-specific error.
6. Remove successful IDs from selection.

Use the existing footwear/shoes normalization for category state. For favorite mode, derive:

```ts
const selectedItems = wardrobeItems.filter(item => selectedIds.has(item.id));
const favoriteMode = selectedItems.every(item => item.isFavorite)
  ? 'unfavorite'
  : selectedItems.every(item => !item.isFavorite)
    ? 'favorite'
    : 'mixed';
```

- [ ] **Step 7: Wire confirmed deletion**

Do not remove local items until `removeMemberships` returns. Remove `succeededIds`, retain and select `failedIds`, and show `Could not remove N items. Try again.` when failures remain.

- [ ] **Step 8: Route individual category edits through the membership override**

Add an optional persistence callback to `CategoryEditModalProps`:

```ts
onPersistCategory?: (newCategory: CategoryType) => Promise<{ success: boolean; error?: string }>;
```

In `handleSave`, choose the callback when provided and retain the current service as a fallback for other callers:

```ts
const result = onPersistCategory
  ? await onPersistCategory(selectedCategory)
  : await itemCategorizationService.manuallyUpdateCategory(itemId, selectedCategory, userId);
```

From `WardrobeScreen`, pass:

```tsx
onPersistCategory={async (newCategory) => {
  if (!authUser?.id || !selectedItemForEdit) {
    return { success: false, error: 'Sign in again to organize this item.' };
  }
  const result = await wardrobeBulkService.moveCategory(
    authUser.id,
    [selectedItemForEdit.id],
    newCategory,
  );
  return {
    success: result.succeededIds.includes(selectedItemForEdit.id),
    error: result.error,
  };
}}
```

This preserves the existing modal while preventing Wardrobe organization from changing shared catalog metadata.

- [ ] **Step 9: Replace the ScrollView grid with a two-column FlatList**

Render `WardrobeControls` as the fixed list header area and `FlatList` for items:

```tsx
<FlatList
  data={visibleItems}
  keyExtractor={item => item.id}
  numColumns={2}
  columnWrapperStyle={styles.gridRow}
  contentContainerStyle={styles.gridContent}
  renderItem={({ item }) => (
    <WardrobeItemCard
      item={item}
      selecting={selecting}
      selected={selectedIds.has(item.id)}
      onPress={handleItemPress}
      onLongPress={(selectedItem) => {
        setSelecting(true);
        setSelectedIds(new Set([selectedItem.id]));
      }}
      onToggleSelection={toggleSelection}
      onRetryPreparation={handleRetryStoredPreparation}
    />
  )}
  refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
  ListEmptyComponent={renderEmptyState()}
  ListFooterComponent={<View style={{ height: Math.max(insets.bottom, 16) + 100 }} />}
/>
```

Render `WardrobeControls` outside the `FlatList`. Render pending cards in the `FlatList`'s `ListHeaderComponent` using a two-column wrapping row, preserving the existing retry and dismiss callbacks. This keeps pending items above persisted results without mixing temporary picker assets into the persisted view-model type.

- [ ] **Step 10: Keep AddItemCard as a hidden pipeline host**

Render it with `style={styles.pipelineHost}` where `pipelineHost` is absolute, one point square, and transparent. Set `pointerEvents="none"` on its wrapper. Header Add Item calls `addItemCardRef.current?.openPicker()`.

This preserves one implementation of permissions, picker, upload, save, and preparation while removing the tile from the grid.

- [ ] **Step 11: Wire filters and empty states**

Build available category, color, brand, season, and occasion values from normalized items with sorted unique arrays. Render applied-filter chips above the list. Clear All changes only `filters`. Empty states are:

- No wardrobe items: `Add your first item` calling `openPicker()`.
- Active query/filters/category with no result: `No matching items`, plus Clear Search and/or Clear Filters actions.
- Initial load: two-column skeleton cards.

- [ ] **Step 12: Preserve item detail mapping**

Build `ProductPreviewModal` input from `item.raw`, `item.imageUri`, and normalized metadata. Keep `hideBuyNowButton`, `hideAddToWardrobeButton`, and `hidePrice`. Preserve individual category edit/delete through `CategoryEditModal`; after either succeeds, call `loadItems()`.

- [ ] **Step 13: Update the fallback regression test**

Replace its assertion for `const displayItems = wardrobeItems;` with:

```ts
expect(screenSource).toContain('deriveVisibleWardrobeItems');
expect(screenSource).toContain('loadedItems.map(normalizeWardrobeItem)');
```

Keep all assertions that reject demo/sample wardrobe items.

- [ ] **Step 14: Run focused screen tests and typecheck**

```bash
npm test -- --runInBand src/components/screens/__tests__/wardrobeSmartGridSource.test.ts src/components/screens/__tests__/wardrobeScreenFallback.test.ts
npm run typecheck
```

Expected: tests PASS and TypeScript exits 0.

- [ ] **Step 15: Commit**

```bash
git add src/components/ui/CategoryEditModal.tsx src/components/screens/WardrobeScreen.tsx src/components/screens/__tests__/wardrobeSmartGridSource.test.ts src/components/screens/__tests__/wardrobeScreenFallback.test.ts
git commit -m "feat(wardrobe): integrate smart grid experience"
```

## Task 10: Run Full Verification and Device QA

**Files:**

- Modify only files needed to correct failures found by these checks.

- [ ] **Step 1: Run the complete wardrobe test set**

```bash
npm test -- --runInBand \
  src/features/wardrobe/__tests__/wardrobeLibrary.test.ts \
  src/services/__tests__/searchItemToWardrobeFavoriteState.test.ts \
  src/services/__tests__/wardrobeBulkService.test.ts \
  src/components/ui/__tests__/addItemCardHandleSource.test.ts \
  src/components/wardrobe/__tests__/wardrobeControlsSource.test.ts \
  src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts \
  src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts \
  src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts \
  src/components/screens/__tests__/wardrobeSmartGridSource.test.ts \
  src/components/screens/__tests__/wardrobeScreenFallback.test.ts
```

Expected: all tests PASS.

- [ ] **Step 2: Run repository-level static verification**

```bash
npm run typecheck
npm test -- --runInBand
git diff --check
```

Expected: TypeScript exits 0, full Jest suite passes, and `git diff --check` prints no errors.

- [ ] **Step 3: Apply the migration in the target Supabase environment**

Use the repository's normal Supabase migration workflow. Verify:

```sql
select column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'user_favorites'
  and column_name in ('is_favorite', 'category_override')
order by column_name;
```

Expected: `category_override` is nullable text and `is_favorite` is boolean with default false.

- [ ] **Step 4: Run the app and verify the complete wardrobe flow**

On an authenticated test account:

1. Open Wardrobe and confirm no Add Item tile is in the grid.
2. Add an item from the header and confirm pending, completion, and preparation states.
3. Search by name, brand, and color.
4. Combine category, color, season, and occasion filters.
5. Verify Newest, Oldest, and A-Z.
6. Enter selection mode by Select and long press.
7. Verify Select All affects visible results only.
8. Change filters and confirm hidden items are deselected.
9. Bulk move category, favorite/unfavorite, and delete.
10. Confirm no selection UI offers Build Look or Try On.
11. Open one item and start Try On through the existing item-level flow.
12. Check loading, empty, no-match, preparation failure, and retry states.

- [ ] **Step 5: Check accessibility and phone layouts**

Verify on one small phone and one large phone:

- 44-point targets for header, filter, selection, and bulk actions.
- Dynamic type does not hide confirmation actions.
- Screen reader announces selected/unselected and favorite state.
- Grid remains two columns without clipped metadata.
- Bulk bar clears the bottom tab and safe-area inset.

- [ ] **Step 6: Commit verification fixes**

If verification required changes:

```bash
git add src/features/wardrobe/wardrobeLibrary.ts src/services/searchItemToWardrobeService.ts src/services/wardrobeBulkService.ts src/components/ui/AddItemCard.tsx src/components/ui/CategoryEditModal.tsx src/components/wardrobe/WardrobeControls.tsx src/components/wardrobe/WardrobeItemCard.tsx src/components/wardrobe/WardrobeFilterSheet.tsx src/components/wardrobe/WardrobeBulkActions.tsx src/components/screens/WardrobeScreen.tsx
git commit -m "fix(wardrobe): address smart grid verification"
```

If no files changed, do not create an empty commit.

## Completion Criteria

- The migration is applied; favorite state and category overrides persist per wardrobe membership.
- The active Wardrobe screen renders the approved two-column Smart Grid.
- Search, quick categories, styling filters, and three approved sorts combine correctly.
- Selection exposes only Move Category, Favorite/Unfavorite, and Delete.
- Select All and filter changes cannot act on hidden garments.
- Add Item, preparation, retry, item details, category editing, and item-level Try On still work.
- Bulk mutations are scoped by user and `collection_name = 'wardrobe'`.
- Shared `fashion_items` records are never deleted by wardrobe bulk deletion.
- Focused tests, full Jest, typecheck, diff check, and device QA pass.
