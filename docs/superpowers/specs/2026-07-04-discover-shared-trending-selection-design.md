# Discover Shared Trending Selection

## Scope

Make only the Discover `trending` category use the same item selection as the Chat quick action's Trending screen. Preserve the Discover masonry card, layout, captions, likes, preview behavior, and every non-trending category.

This is a temporary screen-level composition. It does not merge `discoverFeedService` and `trendingItemsService` or redesign their longer-term ownership.

## Data Flow

When Discover loads, request the existing Discover feed and `trendingItemsService.getTrendingItems()` concurrently. If the shared trending result is non-empty, replace only the `trending` bucket in the Discover feed map. If it is empty or fails, retain the existing Discover `trending` bucket so the surface does not regress to an avoidable empty state.

When the active Discover category is `trending`, pull-to-refresh must call `trendingItemsService.refreshTrendingItems()` and update only the `trending` bucket. Pull-to-refresh for every other category continues to call `discoverFeedService.refreshCategory(activeCategory)`.

## UI Boundary

No Discover presentation code changes:

- Keep `DiscoverMasonryCard`.
- Keep natural-ratio masonry images.
- Keep the current caption and like-button behavior.
- Keep pagination and progressive reveal behavior.
- Keep Product Preview and Try On routing unchanged.

## Verification

- Add tests for replacing the Discover trending bucket when shared results exist.
- Add a test confirming the existing Discover trending bucket is retained when shared results are empty.
- Verify the screen loads and refreshes Trending through `trendingItemsService` while other categories remain on `discoverFeedService`.
- Run focused Discover tests and an iOS Expo bundle.

