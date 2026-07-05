# Wardrobe Brand Palette Design

## Goal

Remove pink, burgundy, brown, and blue decorative accents from the active Wardrobe experience. Use Glook's white-and-black identity with restrained silver-grey surfaces and borders.

## Palette

The Wardrobe surface will use one shared palette:

- `canvas`: `#FFFFFF`
- `surface`: `#F7F7F8`
- `surfaceMuted`: `#EFF0F2`
- `border`: `#D7D9DD`
- `borderStrong`: `#A9ADB4`
- `ink`: `#111111`
- `muted`: `#686D75`
- `subtle`: `#92969D`
- `silver`: `#B7BBC2`
- `white`: `#FFFFFF`

The palette will live in a Wardrobe-specific constants module so the screen, cards, controls, filters, and category editor cannot drift back to unrelated accent colors.

## Interaction States

- Active categories, selected cards, selected filter chips, Save buttons, and active Favorites use black with white content.
- Secondary and unselected surfaces use white or cool silver-grey.
- The selected category editor row uses a soft silver fill, black border, black icon, and black label.
- The `Current` badge uses a silver-grey fill with black text.
- Disabled actions use silver-grey rather than blue-grey.
- Loading indicators and retry actions use black or dark grey when they are not errors.

## Semantic Exceptions

Destructive actions, deletion confirmations, and genuine error messages remain red. Red is semantic safety feedback rather than decorative branding. Success and authentication behavior do not change.

## Scope

Update the active Wardrobe entrypoint and its direct components:

- `src/components/screens/WardrobeScreen.tsx`
- `src/components/ui/CategoryEditModal.tsx`
- `src/components/wardrobe/WardrobeControls.tsx`
- `src/components/wardrobe/WardrobeFilterSheet.tsx`
- `src/components/wardrobe/WardrobeItemCard.tsx`
- `src/components/wardrobe/WardrobeBulkActions.tsx` only where colors are non-destructive

No other app surface, navigation, business logic, database schema, or native configuration changes.

## Verification

- A source-level palette contract test verifies the shared token values and rejects the known pink, burgundy, brown, and blue decorative colors in active Wardrobe files.
- Existing wardrobe interaction tests remain green.
- An iOS JavaScript export confirms the React Native bundle compiles.
- Visual verification checks the category editor, filter sheet, item selection, Favorites, category rail, applied filters, and bulk-action surfaces.
