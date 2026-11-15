# Active App Context

This document is the source of truth for what counts as current Glook app context. Agents and maintainers should consult this file before using repo content to answer questions, plan work, or debug behavior.

## Active App Surface

The active mobile app starts at `App.tsx` and routes through `src/navigation/RootNavigator.tsx` and `src/navigation/TabNavigator.tsx`.

Active user-facing surfaces:

| Feature | Active entrypoint | Provider/service | Env vars | Tests | Status | Action |
|---|---|---|---|---|---|---|
| Launch, splash, value intro | `App.tsx`, `SplashScreen`, `ValueIntroFlow` | AsyncStorage, app state | `EXPO_PUBLIC_ENABLE_VERBOSE_LOGS`, `EXPO_PUBLIC_ENABLE_PIPELINE_LOGS` | App launch smoke test | active | Keep |
| Auth and onboarding | `AuthScreen`, `AuthStateHandler`, `OnboardingFlow` | Supabase Auth, Google Sign-In, Apple Sign-In | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, `EXPO_PUBLIC_APP_SCHEME` | Auth/onboarding smoke test | active | Keep |
| Chat / Gem stylist | `AIChatStylistScreen`, `aiStylistService`, `LocalEmmaService`, `gemMemoryService` | `gemini-chat` Edge Function (authenticated proxy, SSE streaming, daily cap), wardrobe context, `weather-forecast` Edge Function, search services, `gem_memory` table | Supabase vars only on-device; `GEMINI_API_KEY` and `WEATHER_API_KEY` are server-side | Chat smoke test + `scripts/chat-proxy-e2e.mjs` | active | Keep |
| Search | `SearchScreen`, `src/services/search/*`, `fashion-search` Edge Function | HasData or SerpAPI selected server-side; legacy Brave callers route through the same Edge Function | Supabase vars only on-device; `HASDATA_API_KEY` and `SERP_API_KEYS` are server-side | `tests/test-fashion-search.js` | active | Keep |
| Discover and clothing hotspots | `DiscoverScreen`, `useCatalogDiscovery`, `catalogBrowseService`, `ProductPreviewModal` | Supabase public catalog Storage; separate search/inspection uses `fashion-search`, `image_hotspots`, `garment-detection` | Supabase vars on-device; `GEMINI_API_KEY` and optional `GEMINI_DETECTION_MODEL` server-side | Discover feed, hotspot queue, detection deadline tests | active | Keep |
| Try On | `VirtualChangingRoomScreen`, `virtualTryOnService` | Supabase, `gemini-virtual-tryon` Edge Function | Supabase vars, Gemini Edge Function secret | Try-on smoke test | active | Keep |
| Avatar creation | `AvatarCreationFlow`, `virtualTryOnService`, `supabaseEdgeFunctionService` | OpenAI GPT Image 2 generation and Gemini source analysis through the `gemini-virtual-tryon` Edge Function; Supabase Storage | Supabase vars, `OPENAI_API_KEY`, Gemini Edge Function secret | Avatar creation smoke test | active | Keep |
| Flat-lay conversion | `searchItemToWardrobeService`, `item-flat-lay-conversion` Edge Function | Supabase, Gemini | Supabase vars, Gemini Edge Function secret | `tests/test-flat-lay-preview.js` | active | Keep |
| Wardrobe | `WardrobeScreen`, wardrobe/search/favorites services | Supabase tables/storage | Supabase vars | Wardrobe save/load smoke test | active | Keep |
| Profile and settings | `ProfileScreen`, settings/subscription/notification modals | Supabase, payments, account deletion, Expo Push notifications | Supabase vars, payment vars, EAS project ID | Profile smoke test | active | Keep |
| Subscriptions and purchases | `SubscriptionModal`, `useAppleIAP`, `validate-apple-receipt`, `validate-google-play-purchase` | Apple IAP, Google Play Billing, Supabase Edge Functions | Store public config, Apple shared secret server-side, Google Play service account server-side | Payment smoke test | active | Keep |
| Video generation | `virtualTryOnService.generateVideoForResult`, `veo-video-generation` Edge Function | Google Veo via Gemini API | `EXPO_PUBLIC_VIDEO_GENERATION_PROVIDER=veo` optional, `GEMINI_API_KEY` server-side | Video smoke test | active | Keep |
| Tutorial overlays | `FeatureTutorial`, tutorial hooks/components | Local app state | None | UI smoke test | active | Keep |

## Diagnostic Logging

Routine diagnostics are off by default. `EXPO_PUBLIC_ENABLE_VERBOSE_LOGS=true` enables detailed development logs; `EXPO_PUBLIC_ENABLE_PIPELINE_LOGS=true` enables wardrobe pipeline summaries. Warnings and errors remain enabled. Routine logger messages do not write to local log history unless verbose logging is enabled.

## Launch display

App.tsx explicitly dismisses the native launch image when the React root lays out, preventing it from covering the intro or signed-in app after a reload. The custom splash video and saved launch routing remain in place.

## Native Liquid Glass

The main tabs use `LiquidGlassProvider` and `LiquidGlassSurface` from `src/components/ui/LiquidGlass.tsx`, with `FloatingGlassTabBar` as the live navigation adapter. On compatible iOS 26+ binaries compiled with Xcode 26+, `expo-glass-effect` renders Apple's native `UIGlassEffect`. Following the user's reference, the bottom navigation is now a floating 64-point capsule with 16-point side margins, a soft shadow, and a native gray glass highlight behind the selected tab. It sits low: on iOS its bottom gap is max(8, bottom safe inset minus 16), or 18 points on the current iPhone simulator; Android retains its bottom system inset. Its width is capped at 560 points on larger screens. The five existing tabs, labels, icons and Profile badge remain. Scrollable content can pass behind the glass and around the capsule. The navigation height context reports the bar plus its bottom gap so Discover and Profile end-of-scroll clearance includes the complete floating footprint; Wardrobe retains its existing clearance.

Dragging horizontally across the bar moves the glass highlight with the finger and previews the tab under it. Releasing switches once to that tab through the normal `tabPress` event and a parameter-preserving navigation action. Interrupted drags and prevented tab presses restore the current highlight. Taps and long presses remain available individually, including accessible selected states. Reduce Motion preserves direct finger tracking and uses immediate settling. The older simulator binary initially displayed a solid white bar because it lacked `ExpoGlassEffect`; a JavaScript reload alone cannot enable the native material. The running iPhone simulator was upgraded to the native build containing the module.

The existing Try On wardrobe, avatar settings, reset, prepared-item save, Try On and View Progress controls use the same native material through `LiquidGlassButton`, retaining their existing handlers and visibility conditions. Action buttons use a dark glass tint with white content. No simulated blur is used for these controls. Native module availability, compiler support and the runtime glass API are checked before loading the native view. Android, older iOS/native binaries and Reduce Transparency use solid backgrounds. Reduce Motion disables native interactive glass effects and the Try On tab pulse; backgrounding stops the pulse. Glass surfaces and their parents must retain full opacity. Adding the module requires a new native build; a JavaScript reload cannot add it to an existing installed app. SDK 54's default EAS iOS build image uses Xcode 26.

## Try-On Loading UI

`TryOnLoadingExperience` renders `TryOnLoadingOverlay` directly over the avatar/result image inside the active Try On canvas, using the same image frame and corner radius. It does not open a native modal or cover the bottom navigation or surrounding controls. During generation, the bottom clothing tray is hidden; `TryOnLoadingStatus` shows one selected clothing photo beside its matching loading phrase, swiping both together about every five seconds. The photo and phrase share the same app-side selection; these are estimated loading messages, not per-garment backend progress events. A separate footer at the bottom of the image area, above the bottom navigation, holds this carousel and the numeric percentage below a fine dot field whose curved pulse travels left to right with subtle horizontal drift. Reduced motion disables swipes and holds a still dot frame. `tryOnLoadingModel` and `useTryOnLoadingPresentation` retain the message timing while spreading the percentage movement across the usual wait: roughly 90 percent at 30 seconds, then a slower advance on long waits. The displayed percentage starts at 0 and remains below 100 until the saved result image has downloaded successfully. The overlay then fades out over 0.6 seconds to reveal the ready photo, and the editing tray returns. Slow waits switch to calm messaging after 45 seconds and a still background state after 150 seconds. Minimizing or switching tabs leaves the same generation running and its result remains available in Profile; animation pauses when the screen is hidden.

The vector asset is `assets/animations/tryon-loading.json`, generated by `scripts/build-tryon-loading-animation.cjs`, with `intro`, `loop`, `loop_slow`, and `finish` markers. A fixed frame is used for reduced motion; the native progress bar and text are separate from the animation.

Color changes (including individual outfit layers), pose changes, location/scene changes, and Bring to Life video generation use that same canvas loading experience through `useCanvasActionLoading`. Each action supplies its own copy and selected clothing/current-look image. Video uses a longer estimated timeline, and reaches completion only after `InlineCanvasVideo` reports its first frame ready to display. Image changes wait for the new photo to download before the finish fade. Minimized image changes can be restored with View Progress; dismissing video progress stops the foreground observer while leaving the backend job and its Profile result intact. Resetting or opening a different look invalidates pending loading callbacks so old operations cannot overwrite it. Existing billing, generation endpoints, and video polling/recovery behavior remain in their existing services.

## Active Backend

Discover opens on For You and every visible category, including Trending, reads the current sourced adult catalog through `useCatalogDiscovery` and `catalogBrowseService`. The public `discover-catalog` Storage manifest points to immutable category pages and a complete browse index split into bounded download parts. The index supports global filters and progressive 20-item reveal; full source galleries and descriptions hydrate from immutable product pages when opened or saved. The index is cached on disk, rather than storing several megabytes in AsyncStorage. Page failures remain retryable. Existing keyword/reverse-image search retains its providers.

Pull-to-refresh in recommended For You also changes the selection when the published catalog is unchanged. `freshForYouItems` prioritizes newly published products, then products not already revealed during the current Discover visit, then older selections, placing the current selection last. Products keep their actual photos, prices, currencies and links. Refresh checks the latest manifest, restarts the reveal at 20, and keeps the refreshed ordering stable while scrolling for more. Department, brand, color, style and price filters stay selected. Explicit Recently added sorting stays chronological, and other category ordering is retained. Refresh failures preserve the current feed and pagination for retry; overlapping pulls share their request. A forced catalog check waits for an ordinary in-flight cached load before checking again. This is app-side selection rotation plus a publication check, not a new retailer collection schedule.

The latest catalog publication on 15 November 2026 is snapshot `20261115170004487`: 6,409 market-specific offers (4,812 clothing, 836 accessories, 761 footwear). Default browsing includes both markets, deduplicates regional offers, and preserves actual USD/CAD price labels. Fashion Nova has 170 offers; its CAD prices are not relabeled as USD. Shoes and accessories have dedicated tabs and are excluded from clothing For You. Filters are opened by an icon replacing the camera at the right of the Discover search bar. There are no overview market buttons, Selected styles text, or photo-count badges. The filter sheet uses collapsed drawers for department, actually available brands, source color families, source style attributes, price brackets and recommended/recently-added ordering. Footwear also has a Shoe type drawer populated from available source types. Profile gender supplies the initial department after profile hydration; an explicit user department selection takes precedence. Reset restores the profile department, so women’s browsing does not silently switch to a mixed department. Price brackets are Under $50, $50–$100, $100–$250, $250–$500 and $500+, applied to each offer’s listed amount. There are no market/currency selectors in the sheet. Products keep their real currency labels. Colors/styles that cannot be supported by source metadata are not invented.

Trending now uses only sourced clothing with explicit retailer bestseller, trending, popular or viral tags. The current snapshot has 410 qualifying clothing offers from MESHKI, Oh Polly, Fashion Nova, River Island and Steve Madden. The additional brands have verified membership in their official retailer bestseller collections, recorded in catalog.trendSources. Brand alternation exposes the five-brand mix before repeating a brand. It is labeled Retailer bestsellers & trending picks; collection recency alone does not qualify, and no app-wide popularity or sales claim is made. The old search inventory is no longer a Discover Trending fallback.

Retail previews share Gallery Index: complete source photos with horizontal paging/fullscreen zoom, existing compact logo-only header (text fallback), thumbnails, actual price/currency, exact shopping URL and collapsed source details. Add to Wardrobe sits in the scrollable content, followed by Similar styles; Try On and Shop remain fixed at the bottom. Cross-brand recommendations return up to 30 actual matches, allowing multiple relevant items per other brand. They match product type and department, reject conflicting known dress lengths, and rank selected source color before shared source style. Brands alternate within each match tier. The horizontal rail is virtualized; full galleries still hydrate only on selection. Mixed tiers are labeled Matching colors first, then similar styles; a style-only fallback is labeled Closest styles in other colors. No unrelated filler is added to reach 30. Unsupported matches are hidden. Selecting a recommendation hydrates its full source gallery and opens that item with the correct actions. Discover, Search, Chat and liked-product previews use the same component. Source gallery, currency and catalog metadata are retained through likes and Profile. Lifestyle inspection and wardrobe editing keep their separate modes.

Color choices appear as a compact overlapping stack inside the source photo at its bottom-left corner, immediately above the thumbnail rail. The selected color is in front; tapping the stack expands the choices. The swatches float directly over the source photo, with no surrounding pill, background, border or container shadow. Choosing any color, including the current color, collapses it again. A different color loads its real full source product, with a disabled busy stack during hydration. `ProductColorPicker` uses verified `catalog.colorFamilyId` links from the current browse index, constrained to the same market, currency and department. Selecting a color hydrates that offer's full gallery and opens it with its own price, exact shopping URL, like, wardrobe and Try On actions. Single-color or unsupported products have no picker. Official source hex values are used when available; simple color names use display swatches, while unknown or patterned colors use the actual product photo. Photos are never recolored. The 15 November color-link publication has 681 verified families covering 1,754 offers across 12 brands. The screenshot's Milasandra dress has Plum, Ivory, Black and Olive in each market; the four additional Black/Olive offers were already collected and their source galleries were checked before publication. `scripts/link_catalog_colors.py` uses explicit retailer style/SKU/parent relationships or linked color product IDs; matching names alone do not establish a family.

An icon-only triple downward chevron control is centered below the fixed Try On/Shop row, aligned lower within its existing footer touch target only when actual recommendations exist. It has no visible text, pill background or border and retains a 44px touch target. Its reserved footer space stays stable as it hides when the recommendation rail is visible. The action footer uses a compact bottom clearance of max(12, bottom safe inset minus 20), lowering the buttons and cue together while keeping the chevrons above the home indicator. Pressing it scrolls the current modal to its Similar styles rail. Only the arrow gently pulses; Reduce Motion disables the pulse and animated scrolling, and backgrounding or hiding the view stops animation. The existing photo fitting, thumbnails, logo header and fixed Try On/Shop footer remain in place.

The footwear expansion includes 725 women’s regional offers, or 673 choices after regional deduplication, from 15 brands. Steve Madden, Dolce Vita, Nine West and Birdies were added through their official public product feeds. Source shoe types include sandals, pumps, wedges, slippers, flats, heels, loafers, sneakers and boots. These types are balanced within each source, and fashion shoe types lead the women’s assortment while other actual footwear remains accessible. `scripts/expand_style_catalog.py` records bounded collection and explicit bestseller membership without paid APIs or stock checks. Existing source snapshots also supply verified adult footwear previously excluded by the clothing-only gate.

Product photo quality: the 15 November repair removed 665 duplicate image renditions and changed 248 products after verifying 1,173 replacement image URLs. Fashion Nova’s Glitzy Sequin Mini Dress had 100×150 thumbnails mixed into the gallery; it now has eight distinct large source views, with the reported shot available at its native 1,333×2,000 resolution. Known Shopify thumbnail/crop parameters are replaced with an uncropped 1,600px request of the same asset (the CDN does not enlarge beyond the original); source asset identities deduplicate the resulting views. The verified Nike PDP rendition, Balmain original asset and explicitly published River Island large gallery URLs replace smaller versions. Gap’s source extractor now prefers the explicit xlarge field on future collection. Arbitrary and signed URLs are preserved. Catalog reads, shared retail galleries, Search/Chat previews and existing saved-item reads apply the compatible correction so cached thumbnails do not remain large gallery views. Source photo pages and fullscreen viewing retain contain fitting. A shrinking gallery clamps its selected index. The publication verifier requires a minimum 500px short edge and 600px long edge for checked product photos, and the publisher rejects known thumbnail-sized gallery variants. One product with only 384×576 images was excluded rather than published with an enlarged small source. The repair and evidence are in `scripts/repair_catalog_images.py` and `output/catalog-photo-quality-2026-11-15/repair-report.json`.

The server-side scripts `catalog_release.py`, `verify_catalog_photos.py` and `publish-curated-catalog.mjs` normalize and validate saved source snapshots, upload immutable files, verify every nonempty stream and all browse-index parts, then switch the manifest last. The prior snapshot is retained. Existing H&M Apify records are preserved; direct products retain compatible ID prefixes but truthfully report direct source provenance. Apify and service-role credentials remain server-side. There is no scheduled retailer refresh. No size/stock gate or additional paid scraping was introduced.


Local direct-retailer work is documented in `docs/DIRECT_CATALOG_VALIDATION.md`. On 15 November 2026 the user cancelled size/stock validation, and the background validation jobs were stopped. Across existing and newly discovered products, the required shopping content is product photos/gallery, price with the actual currency, and the exact shopping link. Missing size/stock data must not block a product; shoppers confirm those details on the retailer's site. The old validation supervisor is disabled pending a workflow focused on those requirements. The old inventory collectors do not publish directly. The separate curated publisher uploads verified immutable pages before switching the live manifest, preserving the previous snapshot. A bounded public-page expansion script, scripts/catalog_background.py, writes separate source results without auto-publishing or paid APIs. The user selected design option 2, Gallery Index, from the 15 November previews and requested reuse of the existing brand-logo library. Retail titles omit a trailing color variant for display while retaining original source data. Photos fit inside their rounded gallery frame without cropping; fullscreen viewing also preserves the complete photo. Low-resolution logos stay compact. No size or stock controls are shown in the retail preview. Missing or provider-only shopping URLs do not become guessed store or search links; those entries need source enrichment before a Shop action can appear.

Bring to Life video observation waits while the app is inactive or backgrounded and resumes against the saved job when the app becomes active. A dropped start response is recovered by checking the server's video request timestamp and operation rather than submitting another generation; an older failed request is not treated as the new request's outcome. Video status takes priority over the parent image's completed status. Unavailable status is reported as unconfirmed rather than a failed generation. The existing `veo-video-generation` check action still advances download and persistence when observation resumes.

Active Supabase capabilities:

- Supabase Auth
- Supabase PostgreSQL
- Supabase Storage
- Row-Level Security policies in migrations
- Edge Functions currently invoked by active app paths:
  - `gemini-virtual-tryon`
  - `veo-video-generation`
  - `item-flat-lay-conversion`
  - `fashion-search`
  - `garment-detection`
  - `weather-forecast`
  - `push-register-device`
  - `push-unregister-device`
  - `validate-apple-receipt`
  - `validate-google-play-purchase`

Historical functions and schema fields can remain for compatibility, but they are not active product context unless an active path invokes them.

## Active Providers

Current providers:

- OpenAI GPT Image 2 for custom avatar image generation.
- Google Gemini for chat, vision, avatar source analysis, try-on generation, and flat-lay conversion.
- Google Veo for video generation through the `veo-video-generation` Edge Function.
- HasData or SerpAPI for product discovery through the `fashion-search` Edge Function.
- Supabase for auth, database, storage, realtime-compatible data access, and Edge Functions.
- Expo Notifications / Expo Push for user push notifications.
- Apple IAP and Google Play Billing for in-app subscriptions and credit packs.
- Google and Apple OAuth for sign-in.
- WeatherAPI through the authenticated `weather-forecast` Edge Function.

## Out Of Scope For Current App Context

The following are inactive unless the user explicitly asks for archive or migration work:

- n8n workflow orchestration, n8n MCP tooling, n8n webhook setup, and n8n backup/repair scripts.
- Fal/fal.ai local avatar, try-on, or video generation.
- First-iteration OpenAI GPT Emma architecture.
- Old workflow import tests and direct Fal connectivity tests.
- Docker services created only to support legacy n8n workflows.
- Any files under `docs/archive/`.

Database columns or generated types with legacy names such as `n8n_execution_id` may still exist for compatibility. Do not infer that the n8n system is active from those names alone.

## Context Rule

If a file mentions an out-of-scope provider but is not reachable from `App.tsx`, current navigation, active services, active config, or an active Edge Function invocation, treat it as archive-only context. Do not use it to describe current app behavior.

The proposed next direct-catalog publication and refresh/categorization approach is in `docs/catalog/FOR_YOU_PUBLICATION_PLAN.md`. Its execution section and output/for-you-release-2026-11-15/publication-report.json record the completed release. Recurring refresh remains a proposal.
