
# Small UI Flow Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the active Glook mobile surfaces feel consistent and functional across Discover loading, chat outfit item actions, trending pagination, likes, avatar fidelity, profile gallery performance, and the wardrobe tab icon.

**Architecture:** Stay inside the active app surface from `docs/ACTIVE_APP_CONTEXT.md`: `App.tsx`, `src/navigation/RootNavigator.tsx`, `src/navigation/TabNavigator.tsx`, and active screens/services. Use one shared loading/skeleton component for browse/profile states, keep regular chat streaming as typing dots only, and route product actions through existing `ProductPreviewModal`, `SearchScreen`, `favoritesService`, and Try On navigation patterns.

**Tech Stack:** Expo React Native, React Navigation, Supabase, Gemini Edge Function, Jest, existing app services.

---

## File Structure

- Modify: `src/components/ui/FashionLoader.tsx`
  - Add shared `ProductGridSkeleton` and `LoadingStateBlock` exports so Discover, Search, and Profile use one visual loading language.
- Modify: `src/components/screens/DiscoverScreen.tsx`
  - Show first-load and refresh loading states, swap Discover card Try On icon from `Sparkles` to `Shirt`, and preserve pull-to-refresh behavior.
- Modify: `src/components/ui/VisualResultCard.tsx`
  - Swap top-left Try On affordance from `Sparkles` to `Shirt`.
- Modify: `src/features/chat/GeminiChatScreen.tsx`
  - Gate the outfit-card skeleton so regular chats do not show it.
  - Make single outfit items clickable and open `ProductPreviewModal`.
  - Add actions for view, shop similar, shop, swap, and try on.
- Modify: `src/features/planner/components/OutfitCollage.tsx`
  - Make all visible outfit items tappable when `onItemPress` is provided, not only items with images.
- Modify: `src/components/screens/SearchScreen.tsx`
  - Add explicit "Show More" for trending mode and wire it to fetch another page/query batch.
  - Persist like button state to Supabase favorites instead of only local `savedItemsService`.
- Modify: `src/services/trendingItemsService.ts`
  - Add a paged fetch API for trending mode, including cache keys that do not poison the base trending cache.
- Modify: `src/services/favoritesService.ts`
  - Add helpers to upsert web/search products into `fashion_items` before creating `user_favorites`, so Profile liked items can render them.
- Modify: `src/components/screens/ProfileScreen.tsx`
  - Confirm liked items load from `collection_name='discovery'`.
  - Reduce slow completed-image load by removing duplicate network fetches, limiting selected fields, and making grid images progressive/cached.
- Modify: `src/components/tryOn/AvatarCreationFlow.tsx`
  - Improve capture/upload guidance and pass a higher-fidelity avatar request.
- Modify: `src/services/virtualTryOnService.ts`
  - Pass avatar fidelity options/prompt metadata to the active `gemini-virtual-tryon` Edge Function.
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts`
  - Strengthen `buildAvatarPrompt()` to preserve face, body, proportions, age, skin tone, hair, and facial structure, and avoid beauty/model drift.
- Create: `assets/navigation/wardrobe-icon.png`
  - Copy from `/Users/ifyodia/Downloads/E65DAD76-8CCD-4579-A608-E1BE55B9568B.png`.
- Modify: `src/navigation/TabNavigator.tsx`
  - Use the copied wardrobe image as the Wardrobe tab icon with tint/opacity treatment for active/inactive states.

---

## Strategic Order

1. First stabilize shared UI states: loaders, icons, and Discover first-load behavior.
2. Then fix chat outfit-card item actions because it depends on modal/action conventions.
3. Then fix trending pagination and likes because both touch product identity and persistence.
4. Then address avatar fidelity and profile gallery performance because these need service/backend validation.
5. Finish with the wardrobe nav icon asset because it is isolated and low risk.

---

### Task 1: Shared Loading State And Discover First Load

**Files:**
- Modify: `src/components/ui/FashionLoader.tsx`
- Modify: `src/components/screens/DiscoverScreen.tsx`
- Modify: `src/components/screens/SearchScreen.tsx`
- Modify: `src/components/screens/ProfileScreen.tsx`

- [ ] **Step 1: Add reusable loading components**

In `src/components/ui/FashionLoader.tsx`, export:

```tsx
export function ProductGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <View style={productGridSkeletonStyles.grid}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={`product-skeleton-${index}`} style={productGridSkeletonStyles.card}>
          <View style={productGridSkeletonStyles.imageBlock} />
          <View style={productGridSkeletonStyles.lineLarge} />
          <View style={productGridSkeletonStyles.lineSmall} />
        </View>
      ))}
    </View>
  );
}

export function LoadingStateBlock({
  message,
  skeletonCount = 6,
}: {
  message: string;
  skeletonCount?: number;
}) {
  return (
    <View>
      <View style={productGridSkeletonStyles.messageRow}>
        <FashionLoader size={40} />
        <Animated.Text style={productGridSkeletonStyles.messageText}>
          {message}
        </Animated.Text>
      </View>
      <ProductGridSkeleton count={skeletonCount} />
    </View>
  );
}
```

Add styles with neutral gray placeholders and no chat-specific copy.

- [ ] **Step 2: Use it in Discover**

In `src/components/screens/DiscoverScreen.tsx`:

```tsx
import { Camera, Search as SearchIcon, Shirt, Sparkles } from 'lucide-react-native';
import { LoadingStateBlock } from '../ui/FashionLoader';
```

Render the loading block inside the feed `ScrollView` when `loading && activeItems.length === 0`:

```tsx
{loading && activeItems.length === 0 ? (
  <LoadingStateBlock message="Loading fresh finds..." skeletonCount={6} />
) : activeItems.length > 0 ? (
  <View style={styles.masonryRow}>
    ...
  </View>
) : (
  <View style={styles.empty}>...</View>
)}
```

Keep `RefreshControl` for native refresh, but add a small skeleton/footer only when `refreshing && activeItems.length > 0` so first load and refresh use the same visual system.

- [ ] **Step 3: Update search/profile to import shared loading**

Replace local `SkeletonGrid` usage in `src/components/screens/SearchScreen.tsx` with `LoadingStateBlock`.

Replace Profile's spinner-only loading containers with `LoadingStateBlock` for Try On and Liked tabs.

- [ ] **Step 4: Run tests**

Run:

```bash
npm test -- --runInBand src/components/screens/__tests__/discoverMasonryLayout.test.ts
```

Expected: PASS.

---

### Task 2: Try On Icon Should Be Shirt, Not Magic

**Files:**
- Modify: `src/components/screens/DiscoverScreen.tsx`
- Modify: `src/components/ui/VisualResultCard.tsx`
- Optional: `src/components/ui/ProductPreviewModal.tsx`

- [ ] **Step 1: Discover card icon**

In `DiscoverMasonryCard`, replace:

```tsx
<Sparkles size={17} color={colors.text.primary} />
```

with:

```tsx
<Shirt size={17} color={colors.text.primary} />
```

- [ ] **Step 2: Search/trending card icon**

In `VisualResultCard`, replace the top-left Try On icon:

```tsx
<Sparkles size={16} color="#FFFFFF" />
```

with:

```tsx
<Shirt size={16} color="#FFFFFF" />
```

Keep `Sparkles` available only where the action means styling/magic rather than trying clothing on.

- [ ] **Step 3: Visual smoke check**

Run:

```bash
npm test -- --runInBand src/components/screens/__tests__/discoverMasonryLayout.test.ts
```

Expected: PASS.

---

### Task 3: Prevent Outfit Loading Skeleton In Regular Chats

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx`
- Modify: `src/features/chat/types.ts`

- [ ] **Step 1: Track whether a response expects outfit cards**

Add to `ChatMessage`:

```ts
expectedResponseKind?: 'regular' | 'outfit' | 'weekly_plan' | 'search';
```

When creating `streamingPlaceholder`, classify the user request:

```tsx
const expectsOutfitCard =
  /outfit|dress for|occasion|wear|look|fit|wedding|office|date|interview/i.test(trimmed);

const streamingPlaceholder: ChatMessage = {
  ...
  expectedResponseKind: expectsOutfitCard ? 'outfit' : autoSearch ? 'search' : 'regular',
};
```

- [ ] **Step 2: Gate the collage skeleton**

Where `ChatCollageSkeleton` is rendered, show it only when:

```tsx
streamingStatus && messages.some(
  msg => msg.id === streamingMessageIdRef.current && msg.expectedResponseKind === 'outfit'
)
```

For `regular` chats, keep only the typing indicator/dots and streamed text behavior.

- [ ] **Step 3: Add a focused test**

Create `src/features/chat/__tests__/loadingKind.test.ts` if no helper exists, and extract the classifier into a pure helper:

```ts
export function classifyExpectedResponseKind(text: string, autoSearch: boolean) {
  if (autoSearch) return 'search';
  return /outfit|dress for|occasion|wear|look|fit|wedding|office|date|interview/i.test(text)
    ? 'outfit'
    : 'regular';
}
```

Test:

```ts
expect(classifyExpectedResponseKind('Hi', false)).toBe('regular');
expect(classifyExpectedResponseKind('Help me put together a polished office outfit', false)).toBe('outfit');
expect(classifyExpectedResponseKind('Find black heels', true)).toBe('search');
```

- [ ] **Step 4: Run tests**

Run:

```bash
npm test -- --runInBand src/features/chat/__tests__/loadingKind.test.ts
```

Expected: PASS.

---

### Task 4: Clickable Occasion Outfit Items With Modal Actions

**Files:**
- Modify: `src/features/planner/components/OutfitCollage.tsx`
- Modify: `src/features/chat/GeminiChatScreen.tsx`
- Reuse: `src/components/ui/ProductPreviewModal.tsx`
- Reuse: `src/features/chat/components/OutfitEditModal.tsx`

- [ ] **Step 1: Make all outfit items pressable**

In `OutfitCollage`, change:

```tsx
if (onItemPress && item.image) {
```

to:

```tsx
if (onItemPress) {
```

This makes suggested text-only items clickable too.

- [ ] **Step 2: Add selected outfit item state in chat**

In `GeminiChatScreen`:

```tsx
const [selectedOutfitItem, setSelectedOutfitItem] = useState<{
  messageId: string;
  itemIndex: number;
  item: import('../planner/types').OutfitItem;
} | null>(null);
```

Pass `onItemPress` into the single `OutfitCollage`:

```tsx
onItemPress={(outfitItem, itemIndex) => {
  setSelectedOutfitItem({ messageId: item.id, itemIndex, item: outfitItem });
}}
```

- [ ] **Step 3: Open existing product modal**

Render `ProductPreviewModal` when `selectedOutfitItem` exists:

```tsx
{selectedOutfitItem ? (
  <ProductPreviewModal
    visible
    product={{
      id: selectedOutfitItem.item.id,
      title: selectedOutfitItem.item.name,
      image: selectedOutfitItem.item.image,
      url: selectedOutfitItem.item.url,
      source: selectedOutfitItem.item.source === 'wardrobe' ? 'wardrobe' : 'web',
    }}
    onClose={() => setSelectedOutfitItem(null)}
    onViewMoreLikeThis={(term) => {
      setSelectedOutfitItem(null);
      sendQuickMessage(`Show me similar options for ${term}`);
    }}
    onTryOn={() => {
      const itemForTryOn = selectedOutfitItem.item;
      setSelectedOutfitItem(null);
      handleTryOn({
        id: itemForTryOn.id,
        title: itemForTryOn.name,
        image: itemForTryOn.image,
        url: itemForTryOn.url,
        source: 'web',
      });
    }}
  />
) : null}
```

- [ ] **Step 4: Add swap action**

Add a bottom action in chat for `Swap` that closes the product modal and searches:

```tsx
sendQuickMessage(`Find a replacement for ${selectedOutfitItem.item.name}`);
```

If richer swap UX is needed later, reuse `OutfitEditModal`; for this scope, a search-backed swap is the smallest reliable implementation.

- [ ] **Step 5: Verify manually**

Manual flow:

1. Open Chat.
2. Tap "Dress for an occasion".
3. Generate an outfit.
4. Tap any suggested item.
5. Confirm modal opens with View, Shop Similar/View More Like This, Buy Now/Shop, Swap, and Try On available where data supports them.

---

### Task 5: Trending Screen Show More From Chat Entry

**Files:**
- Modify: `src/services/trendingItemsService.ts`
- Modify: `src/components/screens/SearchScreen.tsx`

- [ ] **Step 1: Add paged trending fetch**

Add:

```ts
async getTrendingItemsPage(page: number, pageSize: number = 18): Promise<{
  items: SearchResult[];
  hasMore: boolean;
}> {
  const profile = useUserStore.getState().user;
  const queries = buildPersonalizedQueries(profile);
  const query = queries[page % queries.length];
  const startIndex = page * pageSize + 1;

  const response = await googleCustomSearchService.searchFashionItems(query, {
    limit: pageSize,
    cacheEnabled: true,
    personalization: profile ? buildPersonalizationProfile(profile) : null,
    surface: 'trending',
  });

  const cleaned = deduplicateByUrl(response.filter(item => !isNoiseResult(item)));
  return {
    items: cleaned,
    hasMore: cleaned.length >= Math.min(pageSize, 10),
  };
}
```

- [ ] **Step 2: Wire SearchScreen trending state**

Add:

```tsx
const [trendingPage, setTrendingPage] = useState(0);
const [hasMoreTrending, setHasMoreTrending] = useState(isTrending);
```

In initial trending load:

```tsx
setTrendingPage(0);
setHasMoreTrending(true);
```

Add:

```tsx
const handleLoadMoreTrending = async () => {
  if (isLoadingMore) return;
  setIsLoadingMore(true);
  try {
    const nextPage = trendingPage + 1;
    const response = await trendingItemsService.getTrendingItemsPage(nextPage);
    setSearchResults(prev => [...prev, ...response.items]);
    setTrendingPage(nextPage);
    setHasMoreTrending(response.hasMore);
  } finally {
    setIsLoadingMore(false);
  }
};
```

Use `isTrending ? handleLoadMoreTrending : handleLoadMore` and `isTrending ? hasMoreTrending : hasMoreResults` in the footer button.

- [ ] **Step 3: Manual verify**

Manual flow:

1. Chat -> "View trending outfits this week".
2. Scroll to bottom.
3. Tap "Show More".
4. Confirm new items append and existing scroll position is not reset.

---

### Task 6: Like Button Saves To Profile Liked Items

**Files:**
- Modify: `src/services/favoritesService.ts`
- Modify: `src/components/screens/SearchScreen.tsx`
- Modify: `src/components/screens/ProfileScreen.tsx`

- [ ] **Step 1: Add web favorite helper**

In `favoritesService`, add `toggleWebFavorite(userId, item)`:

```ts
async toggleWebFavorite(userId: string, item: {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  image?: string;
  url?: string;
}): Promise<{ success: boolean; liked: boolean; error?: string }> {
  const existing = await this.isFavorited(userId, item.id);
  if (existing) {
    const removed = await this.removeFavorite(userId, item.id);
    return { success: removed.success, liked: false, error: removed.error };
  }

  const { error: itemError } = await supabase
    .from('fashion_items')
    .upsert({
      id: item.id,
      name: item.title,
      price: item.price,
      images: item.image ? [item.image] : [],
      url: item.url,
    } as any, { onConflict: 'id' });

  if (itemError) return { success: false, liked: false, error: itemError.message };

  const added = await this.addFavorite(userId, item.id, 'discovery');
  return { success: added.success, liked: added.success, error: added.error };
}
```

Adjust field names if generated Supabase types show `fashion_items.url` is absent; use the active table schema during implementation.

- [ ] **Step 2: Use Supabase favorites in SearchScreen**

Replace `savedItemsService.toggleItemSaved(savedItem)` in `handleItemSave()` with:

```tsx
const result = await favoritesService.toggleWebFavorite(authUser.id, item);
if (result.success) {
  setSavedItemIds(prev => {
    const next = new Set(prev);
    if (result.liked) next.add(item.id);
    else next.delete(item.id);
    return next;
  });
}
```

Load initial `savedItemIds` from `favoritesService.getUserFavorites(authUser.id, 'discovery')`.

- [ ] **Step 3: Confirm Profile liked tab renders new likes**

Profile already calls:

```ts
favoritesService.getUserFavorites(authUser.id, 'discovery');
```

Fix any join alias mismatch between `fashion_item` and `fashion_items` if the returned data shape differs from `renderLikedItem`.

- [ ] **Step 4: Manual verify**

Manual flow:

1. Open Search or Trending.
2. Tap heart on an item.
3. Go to Profile -> Liked.
4. Confirm the same item appears.
5. Tap heart again and confirm it disappears after refresh.

---

### Task 7: Avatar Fidelity Improvements

**Files:**
- Modify: `src/components/tryOn/AvatarCreationFlow.tsx`
- Modify: `src/services/virtualTryOnService.ts`
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts`
- Modify/Test: `supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts` or add `avatar-prompt.test.ts`

- [ ] **Step 1: Stop over-cropping source uploads**

In `AvatarCreationFlow.pickImage`, change:

```tsx
allowsEditing: true,
aspect: [1, 1],
```

to:

```tsx
allowsEditing: false,
```

Rationale: square crop loses body information. Keep camera capture as a full body-oriented capture path if possible.

- [ ] **Step 2: Strengthen avatar prompt**

In `buildAvatarPrompt()` add explicit identity requirements:

```ts
10. FACE LOCK - Preserve facial structure, eye shape, nose shape, mouth shape, jawline, cheeks, complexion, and age appearance. Do not beautify, slim, age, de-age, or change ethnicity.
11. BODY LOCK - Preserve visible body proportions, build, shoulder width, torso length, waist/hip ratio, limb proportions, and posture cues from the source photo.
12. REALISM - If missing body areas must be inferred, infer conservatively from the visible person and avoid generic model proportions.
```

- [ ] **Step 3: Pass fidelity metadata**

In `virtualTryOnService.createGeminiAvatar`, include:

```ts
avatarFidelity: {
  preserveFace: true,
  preserveBody: true,
  avoidBeautification: true,
  conservativeBodyInference: true,
}
```

in the `create_avatar` request body. In the Edge Function, merge it into the prompt.

- [ ] **Step 4: Add prompt test**

Create a Deno/Jest test for `buildAvatarPrompt()` that expects:

```ts
expect(prompt).toContain('Preserve facial structure');
expect(prompt).toContain('Preserve visible body proportions');
expect(prompt).toContain('Do not beautify');
```

- [ ] **Step 5: Run Edge Function tests**

Run:

```bash
npm test -- --runInBand supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts
```

Expected: PASS. If `buildAvatarPrompt` remains local to `index.ts`, export it or add a small pure helper file so it is testable.

---

### Task 8: Profile Completed Images Load Performance

**Files:**
- Modify: `src/components/screens/ProfileScreen.tsx`
- Modify: `src/services/virtualTryOnService.ts`

- [ ] **Step 1: Remove duplicate load path**

`ProfileScreen.loadTryOnResults()` currently calls:

```ts
const rawResults = await virtualTryOnService.getTryOnResults();
const cleanupStats = await cleanupTryOnDatabase(rawResults);
const groupedResults = await virtualTryOnService.getProfileTryOnResults();
```

Change the regular initial load to call only:

```ts
const groupedResults = await virtualTryOnService.getProfileTryOnResults();
const cleanResults = deduplicateAndFilterResults(groupedResults);
setTryOnResults(cleanResults);
```

Move cleanup into pull-to-refresh or the existing timed cleanup, not every initial render.

- [ ] **Step 2: Limit profile result query fields**

In `virtualTryOnService.getProfileTryOnResults()`, make sure the underlying query selects only fields needed for the grid and modal:

```ts
id,user_id,avatar_id,clothing_item_data,result_image_url,result_video_url,processing_status,processing_metadata,created_at,updated_at
```

Keep variations enrichment lazy: grid should not wait for all variation rows before showing thumbnails.

- [ ] **Step 3: Make grid images progressive**

In `renderTryOnItem`, add `onLoadStart`, `onLoadEnd`, and `onError` to show `ImagePlaceholder` per-cell while the image loads, not a full-page loader.

- [ ] **Step 4: Manual benchmark**

Manual flow:

1. Profile -> Try On.
2. Cold launch with completed images.
3. Confirm grid appears before modal-level enrichment finishes.
4. Tap an item and confirm modal still refreshes richer data in background through `getProfileTryOnResult()`.

---

### Task 9: Wardrobe Bottom Nav Icon Asset

**Files:**
- Create: `assets/navigation/wardrobe-icon.png`
- Modify: `src/navigation/TabNavigator.tsx`

- [ ] **Step 1: Copy the user-provided asset**

Run:

```bash
mkdir -p assets/navigation
cp /Users/ifyodia/Downloads/E65DAD76-8CCD-4579-A608-E1BE55B9568B.png assets/navigation/wardrobe-icon.png
```

- [ ] **Step 2: Use image in TabNavigator**

Import:

```tsx
import { Animated, TouchableOpacity, View, Text, StyleSheet, Image } from 'react-native';
const wardrobeIcon = require('../../assets/navigation/wardrobe-icon.png');
```

Replace `Package` for Wardrobe:

```tsx
<Image
  source={wardrobeIcon}
  style={[
    styles.wardrobeIcon,
    { opacity: focused ? 1 : 0.58, tintColor: focused ? colors.primary : colors.text.secondary },
  ]}
  resizeMode="contain"
/>
```

Add:

```tsx
wardrobeIcon: {
  width: 26,
  height: 26,
}
```

If tinting the PNG makes the dark stroked icon unreadable, use opacity only and export a transparent monochrome variant later.

- [ ] **Step 3: Manual verify**

Open the app and verify the Wardrobe tab icon is centered, visible in active/inactive states, and does not increase tab bar height.

---

## Verification Checklist

- [ ] `npm test -- --runInBand src/components/screens/__tests__/discoverMasonryLayout.test.ts`
- [ ] `npm test -- --runInBand src/features/chat/__tests__/loadingKind.test.ts`
- [ ] `npm test -- --runInBand supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`
- [ ] Manual: Discover cold load shows skeleton, not blank.
- [ ] Manual: Pull-to-refresh Discover shows consistent loading.
- [ ] Manual: Regular "Hi" chat shows typing/streaming only, not outfit skeleton.
- [ ] Manual: Occasion outfit item tap opens modal.
- [ ] Manual: Item modal supports view/shop similar/shop/swap/try on.
- [ ] Manual: Trending from chat shows "Show More" at bottom and appends items.
- [ ] Manual: Liked item appears in Profile -> Liked.
- [ ] Manual: Avatar generation source photo is not square-cropped and prompt preserves face/body.
- [ ] Manual: Profile completed images show progressively without waiting on duplicate cleanup/enrichment calls.
- [ ] Manual: Wardrobe tab uses the provided wardrobe icon asset.

## Risk Notes

- The favorites task depends on the actual `fashion_items` schema. Verify columns before implementing the `upsert`; if web product fields are missing, store raw product metadata in an existing JSON column or add a migration deliberately.
- The avatar fidelity task can improve prompt and source handling, but exact resemblance depends on Gemini image generation behavior. Treat this as prompt/source quality improvement plus validation, not a deterministic guarantee.
- The Profile performance task should avoid removing cleanup entirely. Move it off the initial critical path instead.
