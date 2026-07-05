# Wardrobe Filter Refinement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace noisy wardrobe filter metadata with canonical color and occasion families and make detailed filter groups collapsed accordions with selected counts.

**Architecture:** Canonicalization lives in `wardrobeLibrary.ts`, so normalized item view models, option derivation, searching, and filtering all use the same values. `WardrobeFilterSheet.tsx` remains presentation-only and owns temporary accordion expansion state that resets whenever the modal opens.

**Tech Stack:** TypeScript, React Native, Jest, Expo, lucide-react-native.

---

## File Structure

- Modify `src/features/wardrobe/wardrobeLibrary.ts` to map raw AI metadata into curated user-facing families.
- Modify `src/features/wardrobe/__tests__/wardrobeLibrary.test.ts` to prove mapping, deduplication, omission, and filtering behavior.
- Modify `src/components/wardrobe/WardrobeFilterSheet.tsx` to render collapsed accordion groups and selected-count badges.
- Modify `src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts` to lock the accordion and quick-favorite contracts.

### Task 1: Canonical Color and Occasion Families

**Files:**
- Modify: `src/features/wardrobe/wardrobeLibrary.ts`
- Test: `src/features/wardrobe/__tests__/wardrobeLibrary.test.ts`

- [ ] **Step 1: Write failing normalization tests**

Add tests that normalize representative raw metadata and prove normalized families drive filtering:

```ts
it('collapses noisy colors into basic families and drops unknown descriptions', () => {
  const result = normalizeWardrobeItem({
    id: 'colors', membership_id: 'm-colors', name: 'Color test', image_url: 'item.png',
    source_type: 'search', category_type: 'tops', is_favorite: false,
    ai_analysis: {
      colors: {
        primary: 'Light Blue',
        secondary: 'Wheat',
        accents: ['Silver (zipper and pocket trim)', 'Gum', 'Navy'],
      },
    },
  } as any);

  expect(result.colors).toEqual(['blue', 'beige', 'metallic']);
});

it('collapses occasion variants into practical groups', () => {
  const result = normalizeWardrobeItem({
    id: 'occasions', membership_id: 'm-occasions', name: 'Occasion test', image_url: 'item.png',
    source_type: 'search', category_type: 'tops', is_favorite: false,
    ai_analysis: {
      occasions: ['Daily', 'Streetwear', 'Business', 'Wedding', 'Vacation', 'Date'],
    },
  } as any);

  expect(result.occasions).toEqual(['casual', 'work', 'formal', 'travel', 'party']);
});

it('filters a navy item through the blue family', () => {
  const navyItem = normalizeWardrobeItem({
    id: 'navy', membership_id: 'm-navy', name: 'Navy jacket', image_url: 'item.png',
    source_type: 'search', category_type: 'outerwear', is_favorite: false,
    ai_analysis: { colors: { primary: 'Navy' } },
  } as any);
  const filters = { ...createEmptyWardrobeFilters(), colors: ['blue'] };

  expect(deriveVisibleWardrobeItems([navyItem], {
    query: '', category: 'all', filters, sort: 'newest',
  }).map(item => item.id)).toEqual(['navy']);
});
```

- [ ] **Step 2: Run the normalization tests and confirm RED**

Run:

```bash
npx jest src/features/wardrobe/__tests__/wardrobeLibrary.test.ts --runInBand --forceExit
```

Expected: FAIL because raw values such as `light blue`, `wheat`, and `daily` are still returned.

- [ ] **Step 3: Implement canonical family mapping**

Add ordered family matchers and reuse the existing deduplication helper:

```ts
const canonicalizeValues = (
  values: unknown[],
  canonicalize: (value: string) => string | null,
): string[] => [
  ...new Set(
    normalizeValues(values)
      .map(canonicalize)
      .filter((value): value is string => Boolean(value)),
  ),
];

const canonicalColor = (value: string): string | null => {
  if (/black/.test(value)) return 'black';
  if (/white|sail/.test(value)) return 'white';
  if (/grey|gray/.test(value)) return 'grey';
  if (/beige|tan|wheat|camel|cream/.test(value)) return 'beige';
  if (/brown/.test(value)) return 'brown';
  if (/blue|navy|denim/.test(value)) return 'blue';
  if (/green|olive/.test(value)) return 'green';
  if (/red|burgundy|maroon/.test(value)) return 'red';
  if (/pink|rose/.test(value)) return 'pink';
  if (/yellow|mustard/.test(value)) return 'yellow';
  if (/orange|rust/.test(value)) return 'orange';
  if (/purple|violet|lavender/.test(value)) return 'purple';
  if (/metallic|gold|silver/.test(value)) return 'metallic';
  return null;
};

const canonicalOccasion = (value: string): string | null => {
  if (/casual|daily|everyday|weekend|lounge|street/.test(value)) return 'casual';
  if (/work|business|office|professional/.test(value)) return 'work';
  if (/formal|wedding|evening|black tie/.test(value)) return 'formal';
  if (/party|date|night out/.test(value)) return 'party';
  if (/travel|vacation|beach|resort/.test(value)) return 'travel';
  if (/outdoor|hiking/.test(value)) return 'outdoor';
  if (/workout|gym|active|athletic|sport/.test(value)) return 'workout';
  return null;
};
```

Use `canonicalizeValues` for `colors` and `occasions` inside `normalizeWardrobeItem`.

- [ ] **Step 4: Run the library test and confirm GREEN**

Run the Task 1 Jest command again.

Expected: all `wardrobeLibrary` tests pass.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/features/wardrobe/wardrobeLibrary.ts src/features/wardrobe/__tests__/wardrobeLibrary.test.ts
git commit -m "feat(wardrobe): normalize filter metadata families"
```

### Task 2: Collapsible Filter Groups

**Files:**
- Modify: `src/components/wardrobe/WardrobeFilterSheet.tsx`
- Test: `src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts`

- [ ] **Step 1: Write failing accordion contract tests**

Extend the source contract test:

```ts
it('starts detailed groups collapsed and exposes expansion controls', () => {
  expect(source).toContain('const [expandedGroups, setExpandedGroups]');
  expect(source).toContain('setExpandedGroups(new Set())');
  expect(source).toContain('accessibilityState={{ expanded }}');
  expect(source).toContain('ChevronDown');
  expect(source).toContain('ChevronUp');
});

it('shows selected counts while favorites stays immediately visible', () => {
  expect(source).toContain('selected.length > 0');
  expect(source).toContain('styles.selectedCount');
  expect(source).toContain('Favorites only');
});
```

- [ ] **Step 2: Run the component test and confirm RED**

Run:

```bash
npx jest src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts --runInBand --forceExit
```

Expected: FAIL because expansion state, chevrons, and count badges do not exist.

- [ ] **Step 3: Implement accordion state and headers**

Import `ChevronDown` and `ChevronUp`. Add `expandedGroups` to the sheet, reset it in the existing visible effect, and add a toggle helper:

```ts
const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());

useEffect(() => {
  if (visible) {
    setDraft(cloneFilters(applied));
    setExpandedGroups(new Set());
  }
}, [applied, visible]);

const toggleGroup = (title: string) => {
  setExpandedGroups(current => {
    const next = new Set(current);
    if (next.has(title)) next.delete(title);
    else next.add(title);
    return next;
  });
};
```

Update `FilterGroup` to accept `expanded` and `onToggleExpanded`. Render a full-width accessible header containing title, a badge when `selected.length > 0`, and the correct chevron. Render chips only when `expanded` is true.

- [ ] **Step 4: Pass expansion state to all five detailed groups**

For each group, use the title as the expansion key:

```tsx
<FilterGroup
  title="Color"
  values={available.colors}
  selected={draft.colors}
  expanded={expandedGroups.has('Color')}
  onToggleExpanded={() => toggleGroup('Color')}
  onToggle={value => toggleArrayValue('colors', value)}
/>
```

Apply the same pattern to Category, Brand, Season, and Occasion. Keep Favorites outside `FilterGroup`.

- [ ] **Step 5: Add compact accordion styles**

Add styles for `groupHeader`, `groupTitleRow`, and `selectedCount`, and remove the title's fixed bottom margin so collapsed rows remain compact.

- [ ] **Step 6: Run the component test and confirm GREEN**

Run the Task 2 Jest command again.

Expected: all `WardrobeFilterSheet` tests pass.

- [ ] **Step 7: Commit Task 2**

```bash
git add src/components/wardrobe/WardrobeFilterSheet.tsx src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts
git commit -m "feat(wardrobe): collapse detailed filter groups"
```

### Task 3: Integrated Verification

**Files:**
- Verify only; no production files should change.

- [ ] **Step 1: Run the complete wardrobe-focused suite**

Run:

```bash
npx jest \
src/components/screens/__tests__/wardrobeScreenFallback.test.ts \
src/components/screens/__tests__/wardrobeSmartGridSource.test.ts \
src/components/ui/__tests__/addItemCardHandleSource.test.ts \
src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts \
src/components/wardrobe/__tests__/wardrobeControlsSource.test.ts \
src/components/wardrobe/__tests__/wardrobeFilterSheetSource.test.ts \
src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts \
src/features/wardrobe/__tests__/wardrobeLibrary.test.ts \
src/services/__tests__/searchItemToWardrobeFavoriteState.test.ts \
src/services/__tests__/wardrobeBulkService.test.ts \
--runInBand --runTestsByPath --forceExit
```

Expected: all wardrobe suites and tests pass.

- [ ] **Step 2: Export the iOS JavaScript bundle**

Run:

```bash
npx expo export --platform ios --output-dir /tmp/glook-wardrobe-filter-refinement
```

Expected: command exits successfully and reports the exported iOS bundle.

- [ ] **Step 3: Review repository scope**

Run:

```bash
git status --short
git log -3 --oneline
```

Expected: only the pre-existing reverse-image-search changes remain uncommitted; wardrobe refinement changes are committed.
