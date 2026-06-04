# Loading State Design

## Scope

This spec covers the first implementation slice from `docs/superpowers/plans/2026-05-31-small-ui-flow-fixes.md`: consistent loading states across active browse/profile surfaces and the chat loading bug.

Active app context only:

- `src/components/screens/DiscoverScreen.tsx`
- `src/components/screens/SearchScreen.tsx`
- `src/components/screens/ProfileScreen.tsx`
- `src/features/chat/GeminiChatScreen.tsx`
- `src/components/screens/VirtualChangingRoomScreen.tsx`
- `src/components/tryOn/AvatarCreationFlow.tsx`
- `src/components/ui/FashionLoader.tsx`

## User Decision

Use the quiet skeleton direction.

The important rule is: **the skeleton should look like what is about to be displayed.** Do not show one generic loader everywhere.

Use short loading text for full first-load states. Use visual-only or existing native refresh affordances for refresh/load-more states where content is already visible.

The spinner itself should be consistent across the app. The current app mixes raw `ActivityIndicator`, `FashionLoader`, and custom spinner views. This slice should introduce one reusable spinner primitive and use it in the loading surfaces touched by this work.

## Surface Behavior

### Discover

Cold first load:

- Show a neutral masonry-style skeleton because the final Discover layout is a two-column masonry feed.
- Include a small loader and short copy: `Loading fresh finds...`
- Do not show a blank feed while initial data is loading.

Pull-to-refresh after items already exist:

- Keep existing product cards visible.
- Use the native `RefreshControl` spinner.
- Do not replace the feed with the full skeleton.

Empty state:

- Show the existing empty state only after loading finishes and the active category has no items.

### Search And Trending

First search/trending load:

- Show a two-column product-card skeleton because the final Search/Trending screen renders a two-column product grid.
- Search copy: `Finding the best items for you...`
- Trending copy: `Loading trending items...`

Load more:

- Keep existing results visible.
- Show a compact inline footer loader only.
- Do not replace existing results with a full skeleton.

### Profile

Try On tab first load:

- Show a three-column thumbnail skeleton matching the final Profile Try On grid item shape.
- Copy: `Loading your looks...`

Liked tab first load:

- Show the same three-column square thumbnail skeleton because liked items also render as grid thumbnails.
- Copy: `Loading liked items...`

After grid data is present:

- Prefer per-image placeholders over a blocking full-screen loader.
- Completed try-on images should appear progressively as they load.

### Chat

Regular chat:

- Do not show the outfit-card skeleton for normal messages like `Hi`, general questions, or regular text chat.
- Use the existing typing indicator/streaming behavior.

Outfit/occasion chat:

- Keep the outfit-card skeleton only when the user request is expected to produce an outfit card, for example office outfit, wedding outfit, dress for an occasion, weekly fit planning, or similar styling requests.

Search chat:

- Do not show outfit-card skeleton for direct product searches.
- Search results should appear using existing result-card behavior.

### Try On, Pose, Scene, And Color Changes

These states should not use feed/product skeletons.

Initial try-on generation:

- Keep the existing full try-on generation/loading modal pattern.
- Replace raw spinners inside that modal with the shared app spinner where practical.

Pose, scene, and color changes:

- Keep the current completed try-on image visible.
- Show a canvas overlay loader on top of the current image.
- The overlay should use the shared app spinner.
- Keep the status copy specific to the action:
  - `Changing pose...`
  - `Changing scene...`
  - `Updating color...`
- Show loading feedback on the selected control where the existing control component supports it.
- Do not blank the canvas while generating a variation.

### Avatar Creation

Avatar creation should not use product/feed skeletons.

Current behavior with a spinner is acceptable, but the spinner should be the same shared spinner used elsewhere.

Processing screen:

- Keep the existing avatar creation processing screen structure.
- Replace raw `ActivityIndicator` with the shared app spinner.
- Keep progress text and progress bar.
- Use status copy that reinforces fidelity:
  - `Reading your photo...`
  - `Preserving face and body details...`
  - `Creating your avatar...`
  - `Finalizing...`

Avatar tile loading:

- Keep the compact spinner inside the avatar tile when an avatar slot is loading.
- Use the shared spinner style.
- Do not introduce a product/grid skeleton.

## Component Design

Add reusable loading primitives in `src/components/ui/FashionLoader.tsx`.

### `AppSpinner`

Purpose:

- One consistent spinner for the whole app.
- Wrap the existing `FashionLoader` look or replace it with the desired final spinner style.

Props:

- `size?: number`
- `color?: string`

Use in touched loading states instead of raw `ActivityIndicator` or local custom spinner views.

Out of this first slice, the app may still have old `ActivityIndicator` calls in unrelated auth/payment/settings surfaces. Track those as follow-up unless they are in files already touched for this loading work.

### `LoadingStateBlock`

Purpose:

- A small centered loader with optional text above a skeleton layout.

Props:

- `message?: string`
- `children: React.ReactNode`

Use when a full first-load surface needs a status line plus a skeleton that matches the final content.

### `DiscoverMasonrySkeleton`

Purpose:

- Two-column staggered blocks matching Discover masonry proportions.

Use in:

- `DiscoverScreen` cold first load only.

### `ProductGridSkeleton`

Purpose:

- Two-column product card placeholders matching Search/Trending card shape.

Use in:

- `SearchScreen` initial search and initial trending load.

### `ProfileThumbnailGridSkeleton`

Purpose:

- Three-column thumbnail placeholders matching Profile Try On/Liked grid.

Use in:

- `ProfileScreen` Try On and Liked first loads.

## Chat Classification

Add a small pure helper in `src/features/chat/GeminiChatScreen.tsx` or a nearby chat utility file:

```ts
export type ExpectedResponseKind = 'regular' | 'outfit' | 'weekly_plan' | 'search';

export function classifyExpectedResponseKind(text: string, autoSearch: boolean): ExpectedResponseKind {
  if (autoSearch) return 'search';
  if (/weekly|week.*fit|plan.*week/i.test(text)) return 'weekly_plan';
  if (/outfit|dress for|occasion|wear|look|fit|wedding|office|date|interview|party|event/i.test(text)) {
    return 'outfit';
  }
  return 'regular';
}
```

Use this classification when creating the streaming placeholder. Render `ChatCollageSkeleton` only for `outfit` or `weekly_plan`.

## Testing

Add focused unit coverage for chat classification:

- `Hi` returns `regular`.
- `Help me put together a polished office outfit` returns `outfit`.
- `Plan my weekly fits` returns `weekly_plan`.
- `Find black heels` with `autoSearch=true` returns `search`.

Run existing layout test:

- `npm test -- --runInBand src/components/screens/__tests__/discoverMasonryLayout.test.ts`

Run new chat test:

- `npm test -- --runInBand src/features/chat/__tests__/loadingKind.test.ts`

## Acceptance Criteria

- Discover cold load displays a masonry skeleton that resembles the Discover feed.
- Discover pull-to-refresh does not hide existing content.
- Search/Trending initial load displays a two-column product skeleton.
- Profile Try On/Liked loading displays a three-column thumbnail skeleton.
- Regular chat no longer shows the outfit-card skeleton.
- Outfit/occasion chat still shows an outfit-card skeleton while Gem prepares an outfit response.
- Try-on pose/scene/color variation loading keeps the current image visible and uses a canvas overlay loader.
- Avatar creation keeps the current spinner/progress pattern but uses the shared spinner.
- The touched surfaces use one shared app spinner primitive.
- Loading states use short copy only for full first-load states.

## Out Of Scope

- Trending "Show More" pagination.
- Liked-item Supabase persistence.
- Clickable outfit item modal.
- Avatar fidelity changes.
- Profile query performance optimization beyond the loading presentation.
- Wardrobe tab icon.
- Replacing every spinner in unrelated auth, payments, settings, or legacy surfaces.
