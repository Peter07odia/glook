# Wardrobe Smart Grid Design

**Date:** 2026-07-05  
**Status:** Approved design, awaiting written-spec review  
**Active surface:** `src/components/screens/WardrobeScreen.tsx`

## Objective

Redesign the active Wardrobe screen into a searchable, filterable Smart Grid that helps users browse and organize clothing quickly without copying the supplied reference or using a bare image-tile layout.

The grid remains visually useful for fashion, but each garment also exposes structured information. Multi-select is administrative only: it supports category changes, favorite changes, and deletion. It never builds an outfit or starts Try On.

## Product Principles

1. Images help recognition, but do not carry the entire interface.
2. Categories and search remain immediately available.
3. Bulk actions are limited to safe wardrobe administration.
4. Styling and Try On remain item-level actions.
5. Labels must reflect data the app actually records.
6. Existing upload, preparation, retry, item detail, and Try On behavior must remain intact.

## Screen Structure

### Header

The header contains:

- `My Wardrobe`
- Total item count
- Add Item action

Add Item moves out of the item grid. The header action opens the existing add-item flow and reuses its current processing pipeline.

### Search

A persistent search field sits below the title. Search matches normalized, case-insensitive values from:

- Item name
- Brand
- Primary and secondary colors
- Category
- Season
- Occasion

Results update while the user types. Search combines with the selected category and detailed filters.

### Categories

The horizontally scrolling category strip contains:

- All
- Sets
- Tops
- Bottoms
- Dresses
- Outerwear
- Shoes
- Accessories

These labels continue to use the active category definitions in `src/constants/wardrobeCategories.ts`. The existing footwear-to-shoes display mapping remains intact.

### Utility Row

The utility row contains:

- Current sort
- Filter action with an active-filter count
- Select action

Supported sorts are:

- Newest
- Oldest
- A-Z

The design does not include Recently Worn, Most Worn, Recently Tried On, or Most Tried On.

## Smart Grid

The wardrobe uses a two-column grid. Each garment card contains:

- Garment image or flat-lay image
- Item name
- Category
- Primary color when available
- Compact season and occasion tags when available
- Favorite indicator
- Preparation state when relevant

The visual treatment must not be a bare edge-to-edge image tile. The garment image has a defined visual region and the metadata has a separate readable region.

Missing metadata is omitted. The screen must not invent season, occasion, brand, or color labels.

Tapping a garment in normal browsing opens the existing item-detail experience. Try On remains accessible from that item-level flow.

## Search and Filters

The detailed filter sheet contains:

- Category
- Color
- Brand
- Favorites
- Season
- Occasion

Applied detailed filters appear as removable chips above the grid. Clear All removes detailed filters only; it does not change the search query, quick category, or sort. A no-results state may offer separate Clear Search and Clear Filters actions when those states are active.

Filter semantics:

- Filters combine with logical AND across groups.
- Multiple values within the same group combine with logical OR.
- Select All always applies to the currently visible search and filter result set.
- Closing the filter sheet without applying leaves the active filter state unchanged.

If no results match, the empty state explains that filters are active and offers Clear Filters. It must not imply that the wardrobe itself is empty.

## Selection Mode

Selection mode starts when the user taps Select or long-presses a garment.

While selection mode is active:

- Cards show selection circles.
- The header exposes Cancel and Select All.
- Normal card navigation is disabled.
- The bottom administrative action bar is visible when at least one item is selected.
- Search, categories, sort, and filters remain usable.

The action bar contains:

- Move Category
- Favorite or Unfavorite
- Delete

Selection mode never exposes Build Look or Try On.

### Select All

Select All selects only visible results after applying the current search, category, filters, and sort. If every visible result is already selected, the control becomes Deselect All.

When search, category, or detailed filters change during selection mode, items that are no longer visible are removed from the selection. This prevents a bulk category change or deletion from affecting garments the user cannot currently see. Changing sort order preserves the selection because it does not change the visible result set.

### Move Category

The user chooses one destination category for all selected items. After a successful update, items that no longer match the visible category or filters leave the grid immediately.

### Favorite and Unfavorite

If none of the selected items are favorites, the action reads Favorite. If all are favorites, it reads Unfavorite. For a mixed selection, the action opens a small choice between Favorite All and Unfavorite All.

Favorite is a property of an item already in the wardrobe. It does not change wardrobe membership and does not create a wishlist workflow.

### Delete

Delete always presents a destructive confirmation containing the selected item count. Confirming removes the user's wardrobe membership records only. It does not delete shared `fashion_items` records.

The UI waits for server confirmation before removing deleted items from local state. On a partial failure, successfully deleted items disappear and failed items remain selected with an actionable error message.

## Data Model and Normalization

The active wardrobe feed is loaded from Supabase through `searchItemToWardrobeService.getWardrobeItems` and the user's `user_favorites` rows whose `collection_name` is `wardrobe`.

The normalized Wardrobe view model must expose:

- Fashion item ID
- Wardrobe membership ID
- Name
- Brand
- Image URLs and preparation state
- Category
- Colors
- Seasons
- Occasions
- Created date
- Source type
- Favorite state
- Personal category override when present

Name, brand, colors, seasons, and occasions are derived from the existing `fashion_items` fields and active `style_attributes.ai_analysis` data. A personal category override takes precedence over the shared fashion-item category. Normalization happens before search, filtering, sorting, or rendering.

### Favorite Persistence

The current `user_favorites` row represents wardrobe membership, while the Wardrobe screen's favorite behavior is not implemented. Reusing `collection_name` for an in-wardrobe favorite would conflict with membership semantics.

Add an `is_favorite` boolean to the wardrobe membership record, defaulting to false. Wardrobe reads and bulk mutations must scope every operation by both `user_id` and `collection_name = 'wardrobe'`.

### Category Persistence

The current category editor writes to the shared `fashion_items` record. That is not safe for personal wardrobe organization because the same catalog item can appear in more than one user's wardrobe.

Add a nullable `category_override` to the wardrobe membership record. Individual and bulk category changes write this override instead of changing shared fashion-item metadata. Wardrobe reads prefer the membership override and fall back to the fashion-item category when no override exists.

## Component Boundaries

`WardrobeScreen` remains the navigation entrypoint and owns screen-level orchestration. The redesign separates focused units:

- `WardrobeHeader`: title, count, Add Item, and selection header state
- `WardrobeSearchBar`: query entry and clearing
- `WardrobeCategoryStrip`: fast category navigation
- `WardrobeToolbar`: sort, filter count, and Select
- `WardrobeFilterSheet`: draft and applied detailed filters
- `WardrobeGrid`: grid rendering and empty/loading states
- `WardrobeItemCard`: normal, selected, processing, failed, and favorite presentation
- `WardrobeBulkActionBar`: category, favorite, and delete actions
- `WardrobeDeleteConfirmation`: destructive confirmation and progress
- `useWardrobeLibrary`: loading, normalized data, search, filters, sort, refresh, and mutations

The existing Add Item component and item-detail/category-edit experiences remain reusable dependencies rather than being rewritten as part of this design.

## Data Flow

1. The screen loads active wardrobe memberships and joined fashion-item data for the authenticated user.
2. The library layer normalizes raw records into one Wardrobe view model.
3. Search, category, detailed filters, and sorting derive a visible item list from normalized data.
4. The grid renders that derived list and selection state.
5. Bulk category and favorite mutations update the relevant Supabase records in batched operations.
6. Category and favorite changes update local normalized state optimistically, then roll back failed IDs if Supabase rejects any mutation.
7. Bulk deletion removes scoped wardrobe membership rows and then removes confirmed IDs locally.
8. Pull to refresh reconciles local state with Supabase.

## Loading, Empty, and Failure States

- Initial loading uses Smart Grid skeleton cards to avoid layout movement.
- Pull to refresh keeps the current search, filters, sort, and category.
- An empty wardrobe presents an Add Item action.
- No matching results presents Clear Filters.
- Items being prepared remain at the start of the grid with progress treatment.
- Failed preparation retains the existing Retry behavior.
- Category and favorite failures preserve the selected items and explain that no changes were saved.
- Delete failures preserve unsuccessful items and report the failed count.
- Authentication loss returns the screen to its signed-out-safe empty behavior without issuing mutations.

## Accessibility

- Search, filter, sort, Select, Select All, and bulk actions have explicit accessibility labels.
- Selection state is announced for each card.
- Touch targets are at least 44 by 44 points.
- Text supports dynamic type without hiding destructive confirmations or action labels.
- Color is not the only indication of selection, favorite state, preparation state, or errors.
- The bottom action bar respects the tab bar and safe-area inset.

## Verification Strategy

### Unit Tests

- Data normalization from existing wardrobe records
- Case-insensitive search across supported fields
- AND behavior across filter groups
- OR behavior within a filter group
- Newest, Oldest, and A-Z sorting
- Select All against only the visible result set
- Selection persistence when filters hide selected items
- Favorite action labeling for none, all, and mixed selections

### Service Tests

- Individual and bulk category updates write only the authenticated user's wardrobe membership
- Bulk favorite updates affect wardrobe memberships only
- Bulk deletion removes wardrobe memberships without deleting fashion items
- Partial failures return successful and failed IDs

### Screen Tests

- Add Item is available from the header and no add-item tile appears in the grid
- Normal card taps open item details
- Selection mode disables item navigation
- Bulk actions appear only with selected items
- Build Look and Try On never appear in selection mode
- Filter chips, Clear Filters, loading, empty, processing, retry, and error states render correctly

### Regression Checks

- Wardrobe load and pull to refresh
- Photo upload and item preparation
- Flat-lay retry
- Individual category editing
- Item-detail presentation
- Item-level Try On routing
- Bottom-tab and safe-area behavior on supported phone sizes

## Delivery Sequence

1. Add favorite and category-override persistence, then extend the active wardrobe query/view model.
2. Extract normalization, search, filter, sort, and selection logic with unit tests.
3. Build the header, category strip, toolbar, Smart Grid, and states.
4. Add the filter sheet and applied-filter chips.
5. Add selection mode and batched category, favorite, and delete operations.
6. Reconnect Add Item, item detail, preparation, retry, and Try On paths.
7. Run automated tests and device-level visual/accessibility checks.

## Non-Goals

- Wishlist or Closet/Wishlist tabs
- Outfit building from multi-select
- Try On from multi-select
- AI outfit suggestions from selected items
- Recently Worn, Most Worn, Recently Tried On, or Most Tried On sorting
- Wear tracking
- New wardrobe categories beyond the active category model
- Replacing the active item-upload or flat-lay processing pipeline
- Archive, n8n, or legacy provider work

## Acceptance Criteria

The design is complete when:

- The active Wardrobe screen uses the approved two-column Smart Grid.
- No Add Item tile appears inside the item grid.
- Search, categories, styling filters, and the three approved sorts work together.
- Selection is restricted to Move Category, Favorite/Unfavorite, and Delete.
- Select All applies to visible results.
- Item-level details and Try On continue working.
- Existing add, preparation, retry, and refresh behavior passes regression checks.
- Bulk operations are user-scoped and do not delete shared fashion-item records.
- Personal category organization does not mutate shared fashion-item records.
