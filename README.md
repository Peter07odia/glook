# Glook — AI-Powered Virtual Fashion Try-On

Glook is a React Native + Expo mobile app for AI-powered fashion try-on, wardrobe management, product search, outfit planning, and stylist chat.

For current architecture and active feature context, start with [docs/ACTIVE_APP_CONTEXT.md](docs/ACTIVE_APP_CONTEXT.md). Archived first-iteration systems live under `docs/archive/` and are not active app context.

## Active Features

- AI avatar creation through Google Gemini via Supabase Edge Functions
- Virtual try-on through the `gemini-virtual-tryon` Edge Function
- Pose, scene, color, and outfit variation flows
- Gem stylist chat powered by Gemini with wardrobe, search, weather, and planning context
- Product search through Google Custom Search, SerpAPI, and Brave Search
- Wardrobe saving, categorization, favorites, and outfit planning
- Flat-lay item conversion through `item-flat-lay-conversion`
- Video generation through Google Veo via `veo-video-generation`
- Subscriptions and purchases through Stripe and Apple IAP
- Supabase Auth with Google, Apple, and email auth flows

## Active Architecture

```text
Glook Mobile App
React Native 0.81.4 + Expo SDK 54

App.tsx
  Splash / value intro / auth / onboarding
  RootNavigator
    TabNavigator
      Chat
      Try On
      Wardrobe
      Profile
    SearchScreen

Service layer
  aiStylistService
  virtualTryOnService
  search services
  wardrobe services
  payment services
  weather and planner services

Backend
  Supabase Auth
  Supabase PostgreSQL
  Supabase Storage
  Supabase Edge Functions

External providers
  Google Gemini
  Google Veo
  Google Custom Search
  SerpAPI
  Brave Search
  Stripe
  Apple IAP
```

## Active Supabase Edge Functions

| Function | Purpose |
|---|---|
| `gemini-virtual-tryon` | Gemini avatar creation, virtual try-on, and variations |
| `veo-video-generation` | Google Veo video job start/check flow |
| `item-flat-lay-conversion` | Convert item photos into consistent flat-lay product images |
| `fashion-search` | Server-side product search through SerpAPI |
| `validate-apple-receipt` | Apple IAP receipt validation and subscription activation |

## Tech Stack

| Category | Technology |
|---|---|
| Mobile | React Native 0.81.4, Expo SDK 54 |
| Language | TypeScript |
| State | Zustand, React Context, AsyncStorage |
| Backend | Supabase Auth, PostgreSQL, Storage, Edge Functions |
| AI Chat / Vision / Try-On | Google Gemini |
| AI Video | Google Veo |
| Search | Google Custom Search, SerpAPI, Brave Search |
| Payments | Stripe, Apple IAP |
| Auth | Supabase Auth, Google Sign-In, Apple Sign-In |
| Navigation | React Navigation |

## Getting Started

```bash
npm install
cp .env.example .env
npm start
```

Common commands:

```bash
npm run ios
npm run android
npm test
npm test -- --runInBand
npx tsc --noEmit
npm run test:keys
```

## Environment

Use `.env.example` for the active environment template.

Client-side required values include:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY`
- active search, auth, and payment vars listed in `.env.example`

Server-side secrets such as `GEMINI_API_KEY`, `SERP_API_KEY`, Stripe secrets, and Apple shared secrets must be configured in Supabase secrets or provider dashboards, not hardcoded in the client bundle.

## Project Structure

```text
src/
  components/      App screens, UI, auth, onboarding, try-on, subscriptions
  features/        Chat and planner feature modules
  services/        AI, search, wardrobe, payments, weather, and app services
  lib/             Supabase client, stores, app utilities
  navigation/      Root and tab navigation
  contexts/        Auth, try-on, entry theme contexts
  constants/       Colors, subscriptions, products, default models
  types/           TypeScript app and database types

supabase/
  functions/       Active and compatibility Edge Functions
  migrations/      Database migrations

docs/
  ACTIVE_APP_CONTEXT.md
  archive/         Historical inactive material
```

## Context Hygiene

Do not use `docs/archive/` as current app context unless the task explicitly asks for historical cleanup or migration work. Compatibility schema names may still reference older systems, but those names alone do not make those systems active.
