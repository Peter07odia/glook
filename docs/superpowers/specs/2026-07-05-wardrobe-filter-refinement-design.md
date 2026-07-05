# Wardrobe Filter Refinement Design

## Goal

Make the wardrobe filter sheet easier to scan by collapsing detailed filter groups and reducing noisy AI-generated color and occasion values into stable user-facing families.

## Interaction Design

- Keep Favorites as a visible quick toggle because it is a single high-frequency action.
- Render Category, Color, Brand, Season, and Occasion as accordion rows.
- Start every accordion row collapsed each time the sheet opens.
- Show a downward chevron when collapsed and an upward chevron when expanded.
- Show a compact selected-count badge beside a heading when that group has active filters.
- Preserve draft behavior: changes apply only after tapping **Apply Filters**; closing the sheet discards draft changes.
- **Clear All** clears all selections without expanding sections.

## Canonical Color Families

Expose at most these families, only when represented in the wardrobe:

- Black
- White
- Grey
- Beige
- Brown
- Blue
- Green
- Red
- Pink
- Yellow
- Orange
- Purple
- Metallic

Map common variants into those families. Examples: `light blue` and `navy` become `blue`; `light grey` becomes `grey`; `tan`, `wheat`, and `camel` become `beige`; `gold`, `silver`, and `metallic` become `metallic`; `sail` becomes `white`. Unrecognized decorative descriptions such as trim details do not become standalone filter options.

## Canonical Occasion Groups

Expose at most these groups, only when represented in the wardrobe:

- Casual
- Work
- Formal
- Party
- Travel
- Outdoor
- Workout

Map common variants into those groups. Examples: `daily`, `everyday`, `weekend`, `loungewear`, `lounging`, `street style`, and `streetwear` become `casual`; `business` becomes `work`; `wedding` and `evening` become `formal`; `date` becomes `party`; `beach` and `vacation` become `travel`.

## Data Flow

Canonicalization belongs in `wardrobeLibrary`, not the presentation component. Each normalized wardrobe item carries canonical color and occasion arrays. Filter options are then derived from those arrays, and selected filters continue to use exact matching against the normalized item values. Search also includes the normalized values.

This keeps the filter sheet presentation-only and ensures that selecting a family such as Blue matches items originally tagged as Navy or Light Blue.

## Scope

No database migration or native rebuild is required. The change is limited to wardrobe metadata normalization, filtering behavior, the filter-sheet accordion UI, and focused tests.

## Verification

- Unit tests cover representative color and occasion mappings, unknown-value removal, deduplication, and family-based filtering.
- Component source tests cover collapsed accordion state, selected-count badges, chevrons, draft reset, and the persistent Favorites quick toggle.
- The existing wardrobe-focused test suite must remain green.
- An iOS JavaScript export verifies that the merged React Native bundle compiles.
