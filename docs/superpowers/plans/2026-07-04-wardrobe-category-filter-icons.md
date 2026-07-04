# Wardrobe Category Filter and Icons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give `outfit_set` items a visible Wardrobe filter and replace misleading category symbols with accurate clothing icons.

**Architecture:** Define category labels and icon keys once in a pure shared constants module, derive the Wardrobe filters from that data, and map icon keys to Phosphor React Native components inside the modal. This removes the duplicated category lists that allowed the editor and filter bar to drift apart while keeping rendering concerns in the UI component.

**Tech Stack:** React Native, Expo, TypeScript, Jest, `phosphor-react-native`, `react-native-svg`

---

### Task 1: Shared Wardrobe category model

**Files:**
- Create: `src/constants/wardrobeCategories.ts`
- Create: `src/constants/__tests__/wardrobeCategories.test.ts`

- [ ] **Step 1: Write the failing category consistency tests**

```ts
import {
  WARDROBE_CATEGORY_OPTIONS,
  WARDROBE_FILTERS,
} from '../wardrobeCategories';

describe('wardrobe category configuration', () => {
  it('provides a visible filter for every editable category', () => {
    const filterIds = new Set(WARDROBE_FILTERS.map((filter) => filter.id));

    expect(
      WARDROBE_CATEGORY_OPTIONS.every((category) => filterIds.has(category.type))
    ).toBe(true);
    expect(WARDROBE_FILTERS[1]).toEqual({ id: 'outfit_set', label: 'Sets' });
  });

  it('uses the approved clothing icon for every category', () => {
    expect(
      Object.fromEntries(
        WARDROBE_CATEGORY_OPTIONS.map(({ type, icon }) => [type, icon])
      )
    ).toEqual({
      outfit_set: 'stack',
      tops: 't-shirt',
      bottoms: 'pants',
      dresses: 'dress',
      outerwear: 'coat-hanger',
      footwear: 'sneaker',
      accessories: 'handbag',
    });
  });
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `npm test -- --runInBand src/constants/__tests__/wardrobeCategories.test.ts`

Expected: FAIL because `../wardrobeCategories` does not exist.

- [ ] **Step 3: Add the pure shared category configuration**

```ts
import type { CategoryType } from '../services/itemCategorizationService';

export type WardrobeCategoryIcon =
  | 'stack'
  | 't-shirt'
  | 'pants'
  | 'dress'
  | 'coat-hanger'
  | 'sneaker'
  | 'handbag';

export interface WardrobeCategoryOption {
  type: CategoryType;
  label: string;
  icon: WardrobeCategoryIcon;
  description: string;
}

export const WARDROBE_CATEGORY_OPTIONS: WardrobeCategoryOption[] = [
  {
    type: 'outfit_set',
    label: 'Sets',
    icon: 'stack',
    description: 'Coordinated tops and bottoms sold together',
  },
  {
    type: 'tops',
    label: 'Tops',
    icon: 't-shirt',
    description: 'Shirts, t-shirts, blouses, sweaters',
  },
  {
    type: 'bottoms',
    label: 'Bottoms',
    icon: 'pants',
    description: 'Pants, jeans, skirts, shorts',
  },
  {
    type: 'dresses',
    label: 'Dresses',
    icon: 'dress',
    description: 'One-piece dresses and gowns',
  },
  {
    type: 'outerwear',
    label: 'Outerwear',
    icon: 'coat-hanger',
    description: 'Jackets, coats, blazers, cardigans',
  },
  {
    type: 'footwear',
    label: 'Footwear',
    icon: 'sneaker',
    description: 'Shoes, boots, sneakers, sandals',
  },
  {
    type: 'accessories',
    label: 'Accessories',
    icon: 'handbag',
    description: 'Bags, belts, jewelry, hats, scarves',
  },
];

export const WARDROBE_FILTERS = [
  { id: 'all', label: 'All Items' },
  ...WARDROBE_CATEGORY_OPTIONS.map(({ type, label }) => ({ id: type, label })),
];
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `npm test -- --runInBand src/constants/__tests__/wardrobeCategories.test.ts`

Expected: PASS with 2 tests.

- [ ] **Step 5: Commit the shared category model**

```bash
git add src/constants/wardrobeCategories.ts src/constants/__tests__/wardrobeCategories.test.ts
git commit -m "fix: align wardrobe category filters"
```

### Task 2: Accurate category icons and shared filters

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src/components/ui/CategoryEditModal.tsx`
- Modify: `src/components/screens/WardrobeScreen.tsx`

- [ ] **Step 1: Install the approved icon family**

Run: `npm install phosphor-react-native@3.0.6`

Expected: `package.json` and `package-lock.json` record version `^3.0.6`; npm exits successfully with no peer-dependency error.

- [ ] **Step 2: Render Phosphor icons from the shared configuration**

In `src/components/ui/CategoryEditModal.tsx`, remove the local `CategoryOption` interface and `CATEGORY_OPTIONS` array. Import the shared types/data and the approved icon components:

```ts
import {
  CoatHanger,
  Dress,
  Handbag,
  Pants,
  Sneaker,
  Stack,
  TShirt,
  type Icon,
} from 'phosphor-react-native';
import {
  WARDROBE_CATEGORY_OPTIONS,
  type WardrobeCategoryIcon,
} from '../../constants/wardrobeCategories';

const CATEGORY_ICONS: Record<WardrobeCategoryIcon, Icon> = {
  stack: Stack,
  't-shirt': TShirt,
  pants: Pants,
  dress: Dress,
  'coat-hanger': CoatHanger,
  sneaker: Sneaker,
  handbag: Handbag,
};
```

Change the category loop to `WARDROBE_CATEGORY_OPTIONS.map`, resolve `const CategoryIcon = CATEGORY_ICONS[option.icon]`, and render:

```tsx
<CategoryIcon
  size={28}
  color={isSelected ? '#FF6B9D' : '#666'}
  weight="regular"
/>
```

Keep `Ionicons` for the close, selected-checkmark, alert, warning, and trash action symbols.

- [ ] **Step 3: Render filters from the shared configuration**

In `src/components/screens/WardrobeScreen.tsx`, import `WARDROBE_FILTERS`, delete the local `defaultCategories` array, and assign:

```ts
const categoryOptions = WARDROBE_FILTERS;
```

The existing save handler already sets `selectedCategory` to `outfit_set`, so no behavior change is needed there.

- [ ] **Step 4: Run focused tests and TypeScript validation**

Run: `npm test -- --runInBand src/constants/__tests__/wardrobeCategories.test.ts src/components/screens/__tests__/wardrobeScreenFallback.test.ts`

Expected: PASS.

Run: `npm run typecheck`

Expected: exit 0 with no TypeScript errors.

- [ ] **Step 5: Inspect the diff for scope and formatting**

Run: `git diff --check && git diff -- src/constants/wardrobeCategories.ts src/constants/__tests__/wardrobeCategories.test.ts src/components/ui/CategoryEditModal.tsx src/components/screens/WardrobeScreen.tsx package.json package-lock.json`

Expected: no whitespace errors; only the approved filter, shared configuration, icon mapping, dependency, and tests are changed.

- [ ] **Step 6: Commit the UI integration**

```bash
git add package.json package-lock.json src/components/ui/CategoryEditModal.tsx src/components/screens/WardrobeScreen.tsx
git commit -m "fix: use accurate wardrobe category icons"
```

