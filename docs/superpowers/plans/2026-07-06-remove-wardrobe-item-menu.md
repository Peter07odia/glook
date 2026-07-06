# Remove Wardrobe Per-Item Menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the duplicate three-dot category/delete workflow while preserving item details and Select-based bulk organization.

**Architecture:** Simplify the `WardrobeItemCard` contract by removing its options callback and button. Remove the now-unreachable per-item edit modal state and callbacks from `WardrobeScreen`; retain the shared modal component for any other callers.

**Tech Stack:** React Native, TypeScript, Jest source-contract tests

---

### Task 1: Remove the per-item options contract

**Files:**
- Modify: `src/components/wardrobe/WardrobeItemCard.tsx`
- Modify: `src/components/screens/WardrobeScreen.tsx`
- Test: `src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts`
- Test: `src/components/screens/__tests__/wardrobeSmartGridSource.test.ts`

- [ ] **Step 1: Add failing source assertions**

Update the card test to require removal of the options API and icon:

```ts
expect(source).not.toContain('MoreHorizontal');
expect(source).not.toContain('onOptionsPress');
```

Update the screen test to require removal of the per-item editor wiring while preserving bulk category changes:

```ts
expect(source).not.toContain('selectedItemForEdit');
expect(source).not.toContain('<CategoryEditModal');
expect(source).not.toContain('onOptionsPress=');
expect(source).toContain('wardrobeBulkService.moveCategory');
expect(source).toContain('<WardrobeBulkActions');
```

- [ ] **Step 2: Run tests and confirm the expected failure**

Run:

```bash
npx jest \
  src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts \
  src/components/screens/__tests__/wardrobeSmartGridSource.test.ts \
  --runInBand --runTestsByPath --forceExit
```

Expected: FAIL because `MoreHorizontal`, `onOptionsPress`, `selectedItemForEdit`, and `CategoryEditModal` still exist.

- [ ] **Step 3: Remove the card-level options UI**

In `WardrobeItemCard.tsx`:

```ts
// Remove MoreHorizontal from imports.
// Remove onOptionsPress from WardrobeItemCardProps.
// Remove onOptionsPress from parameter destructuring.
// Remove the options TouchableOpacity from copyRegion.
```

Keep `onPress`, `onLongPress`, and `onToggleSelection` unchanged.

- [ ] **Step 4: Remove unreachable screen wiring**

In `WardrobeScreen.tsx`, remove:

```ts
import { CategoryEditModal } from '../ui/CategoryEditModal';
const [selectedItemForEdit, setSelectedItemForEdit] = useState(...);
const [isEditModalVisible, setIsEditModalVisible] = useState(false);
const handleDeleteItem = useCallback(...);
onOptionsPress={...}
<CategoryEditModal ... />
```

Do not modify `handleMoveCategory`, `WardrobeBulkActions`, item detail taps, or long-press selection.

- [ ] **Step 5: Run focused and Wardrobe regression tests**

Run:

```bash
npx jest \
  src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts \
  src/components/screens/__tests__/wardrobeSmartGridSource.test.ts \
  src/components/wardrobe/__tests__/wardrobeBulkActionsSource.test.ts \
  src/services/__tests__/wardrobeBulkService.test.ts \
  src/components/wardrobe/__tests__/wardrobeBrandPaletteSource.test.ts \
  --runInBand --runTestsByPath --forceExit
```

Expected: all selected suites pass.

- [ ] **Step 6: Verify and commit**

Run:

```bash
git diff --check
npx expo export --platform ios --output-dir /tmp/glook-remove-wardrobe-item-menu
```

Then commit only the implementation and tests:

```bash
git add src/components/screens/WardrobeScreen.tsx \
  src/components/screens/__tests__/wardrobeSmartGridSource.test.ts \
  src/components/wardrobe/WardrobeItemCard.tsx \
  src/components/wardrobe/__tests__/wardrobeItemCardSource.test.ts
git commit -m "refactor(wardrobe): remove per-item category menu"
```
