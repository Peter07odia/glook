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
| Try On | `VirtualChangingRoomScreen`, `virtualTryOnService` | Supabase, `gemini-virtual-tryon` Edge Function | Supabase vars, Gemini Edge Function secret | Try-on smoke test | active | Keep |
| Avatar creation | `AvatarCreationFlow`, `virtualTryOnService`, `supabaseEdgeFunctionService` | OpenAI GPT Image 2 generation and Gemini source analysis through the `gemini-virtual-tryon` Edge Function; Supabase Storage | Supabase vars, `OPENAI_API_KEY`, Gemini Edge Function secret | Avatar creation smoke test | active | Keep |
| Flat-lay conversion | `searchItemToWardrobeService`, `item-flat-lay-conversion` Edge Function | Supabase, Gemini | Supabase vars, Gemini Edge Function secret | `tests/test-flat-lay-preview.js` | active | Keep |
| Wardrobe | `WardrobeScreen`, wardrobe/search/favorites services | Supabase tables/storage | Supabase vars | Wardrobe save/load smoke test | active | Keep |
| Profile and settings | `ProfileScreen`, settings/subscription/notification modals | Supabase, payments, account deletion, Expo Push notifications | Supabase vars, payment vars, EAS project ID | Profile smoke test | active | Keep |
| Subscriptions and purchases | `SubscriptionModal`, `useAppleIAP`, `validate-apple-receipt`, `validate-google-play-purchase` | Apple IAP, Google Play Billing, Supabase Edge Functions | Store public config, Apple shared secret server-side, Google Play service account server-side | Payment smoke test | active | Keep |
| Video generation | `virtualTryOnService.generateVideoForResult`, `veo-video-generation` Edge Function | Google Veo via Gemini API | `EXPO_PUBLIC_VIDEO_GENERATION_PROVIDER=veo` optional, `GEMINI_API_KEY` server-side | Video smoke test | active | Keep |
| Tutorial overlays | `FeatureTutorial`, tutorial hooks/components | Local app state | None | UI smoke test | active | Keep |

## Active Backend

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
