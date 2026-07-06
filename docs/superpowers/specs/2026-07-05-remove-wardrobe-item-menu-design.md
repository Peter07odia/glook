# Remove Wardrobe Per-Item Menu

## Goal

Make Select the only Wardrobe workflow for changing categories and deleting items.

## Design

- Remove the three-dot button from every `WardrobeItemCard`.
- Remove `onOptionsPress` from the card component contract.
- Remove the `CategoryEditModal` integration, selected-item edit state, and individual delete/category callbacks from `WardrobeScreen`.
- Keep normal item taps opening item details.
- Keep long-press entering selection mode.
- Keep Select, Select All, bulk Change Category, favorite actions, and bulk Delete unchanged.
- Do not delete the shared `CategoryEditModal` component because other active callers may still use it.

## Verification

- Source tests confirm cards no longer render `MoreHorizontal` or expose `onOptionsPress`.
- Wardrobe integration tests confirm no per-item category modal remains in `WardrobeScreen`.
- Existing bulk category/delete tests continue to pass.
- Existing item tap and long-press selection behavior remains covered.
