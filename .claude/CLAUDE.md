# Claude Code Guidance

Use `docs/ACTIVE_APP_CONTEXT.md` before answering questions or making changes in this repository. That file defines the current Glook app surface and active integrations.

## Current App

Glook is a React Native + Expo mobile app for AI-powered fashion try-on, wardrobe management, shopping search, and stylist chat.

Active stack:

- React Native 0.81.4 + Expo SDK 54
- TypeScript
- Supabase Auth, PostgreSQL, Storage, and Edge Functions
- Google Gemini for chat, vision, avatar generation, try-on generation, and flat-lay conversion
- Google Veo through the `veo-video-generation` Edge Function
- Google Custom Search, SerpAPI, and Brave Search for product discovery
- Stripe and Apple IAP for subscriptions
- Google and Apple auth

Inactive first-iteration systems are archived under `docs/archive/` and must not be used as current context unless the user explicitly asks for archive or migration work.

## Active User Surfaces

Runtime starts in `App.tsx`, then routes through:

- `src/navigation/RootNavigator.tsx`
- `src/navigation/TabNavigator.tsx`

Active tabs and screens:

- Chat: `AIChatStylistScreen`
- Try On: `VirtualChangingRoomScreen`
- Wardrobe: `WardrobeScreen`
- Profile: `ProfileScreen`
- Search modal/route: `SearchScreen`
- Splash, auth, onboarding, value intro, tutorial overlays, subscriptions, and settings

## Active Supabase Edge Functions

- `gemini-virtual-tryon`
- `veo-video-generation`
- `item-flat-lay-conversion`
- `fashion-search`
- `validate-apple-receipt`
- `gemini-chat` (authenticated Gemini proxy for Gem chat + vision; per-user daily cap; SSE streaming mode)
- `lens-image-search` (reverse image search via SerpAPI Google Lens)
- `widget-daily-look`, `widget-register-device`, `widget-tryon-scheduler` (Daily Fit home-screen widget)
- `fashion-article-chat` (Ask Gem about a news story; Google Search grounding with Search Suggestions)
- `fashion-news-drafter` (Mon/Thu pg_cron; RSS + Gemini → editor-reviewed draft stories) and `fashion-roundup` (5-minute pg_cron; Friday roundup push + Expo receipts)
- `price-watch` (start a price-drop watch on a liked catalog product; baseline read server-side) and `price-watch-check` (hourly pg_cron job; reads retailer JSON-LD / Shopify `.js`, sends `priceDrops` push)

Historical functions or generated schema fields may remain for compatibility. Do not infer active behavior from legacy names alone.

## Commands

```bash
npm start
npm run ios
npm run android
npm test
npm test -- --runInBand
npx tsc --noEmit
npm run test:keys
```

## Environment

Active public client env vars are documented in `.env.example`. Server-side secrets for Edge Functions belong in Supabase secrets, not in the client bundle.

Required active client vars include:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY`
- active search, auth, and payment vars listed in `.env.example`

## Development Rules

- Preserve user changes in the dirty worktree.
- Use React Native APIs; do not introduce browser-only APIs such as `localStorage`, `window`, or `document`.
- Prefer existing services and components over new parallel abstractions.
- Test camera, media, purchase, and native auth flows on physical devices when behavior matters.
- Ignore `docs/archive/` during normal implementation and debugging.
