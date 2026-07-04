# Wardrobe Category Filter and Icons

## Scope

Fix two inconsistencies in the active Wardrobe screen:

1. Items categorized as `outfit_set` can be selected in the category editor but have no matching Wardrobe filter.
2. Category rows use generic or misleading symbols instead of recognizable clothing icons.

The modal layout, scrolling behavior, deletion flow, and category persistence behavior are unchanged.

## Design

Add a `Sets` filter immediately after `All Items`. Its identifier remains `outfit_set`, matching the persisted `CategoryType`, so saving a set selects a visible, highlighted filter without translation.

Use `phosphor-react-native` for one consistent family of clothing-specific outline icons:

| Category | Icon |
| --- | --- |
| Sets | `Stack` |
| Tops | `TShirt` |
| Bottoms | `Pants` |
| Dresses | `Dress` |
| Outerwear | `CoatHanger` |
| Footwear | `Sneaker` |
| Accessories | `Handbag` |

Selected icons retain the existing pink color, and unselected icons retain the existing gray color. Sizes and category-row layout remain unchanged.

## Implementation Boundaries

- Add `phosphor-react-native` as an application dependency; its existing `react-native-svg` peer dependency is already present.
- Keep category persistence values unchanged.
- Do not change scrolling, modal height, footer actions, or deletion behavior.
- Do not add new product categories.

## Verification

- Add a regression test asserting that every editable category has a corresponding Wardrobe filter.
- Add a regression test asserting the approved category-to-icon mapping.
- Run the focused tests and TypeScript validation.

