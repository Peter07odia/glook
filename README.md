# Glook — AI-Powered Virtual Fashion Try-On

> Create an AI avatar from your photo, virtually try on any clothing item, and get personalized styling advice from an AI personal stylist — all from your phone.

[![React Native](https://img.shields.io/badge/React_Native-0.81.4-61DAFB?logo=react)](https://reactnative.dev/)
[![Expo SDK](https://img.shields.io/badge/Expo_SDK-54-000020?logo=expo)](https://expo.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend-3ECF8E?logo=supabase)](https://supabase.com/)

---

## What Is Glook?

Glook is a production React Native mobile app that solves a real problem: you can't tell how clothes will look on *you* before buying. Instead of generic mannequins, Glook creates a photorealistic AI avatar from your photo and uses it to virtually try on clothing discovered through AI-powered fashion search.

The app also includes **Emma** — an AI personal stylist powered by Google Gemini — who gives outfit recommendations based on your wardrobe, style preferences, and the weather.

**Website:** [glook.store](https://glook.store)

---

## Core Features

### AI Avatar Creation
Upload a photo and Glook generates a photorealistic avatar:
- **Google Gemini** image generation via Supabase Edge Function
- Background cleaning, face/body preservation, studio backdrop
- 8 default avatar body types available as fallbacks (4 female, 4 male)
- Processing time: ~30-60 seconds with real-time progress tracking

### Virtual Try-On
Try on any clothing item on your AI avatar:
- **Google Gemini** image generation via Supabase Edge Function
- Multi-pass rendering for complex outfits with garment layering
- Pose selection (12 poses: walking, sitting, crossed arms, profile, etc.)
- Scene selection (19 backgrounds: studio, urban street, beach, cafe, etc.)
- Color customization
- Flat-lay image conversion for consistent input quality
- Per-user result history stored in Supabase

### Emma — AI Personal Stylist
A conversational AI stylist with wardrobe awareness:
- Powered by **Google Gemini** with wardrobe context (RAG)
- Personalized recommendations based on saved items, preferences, and weather
- Coordinates with fashion search to surface shoppable products
- Interactive item chips — tap any mentioned product to search or save it
- Full conversation history persisted per user
- Optional **n8n workflow** coordination for extended processing

### AI-Powered Fashion Search
Multi-provider search architecture:
- **Google Custom Search API** with personalization (gender, style, size)
- **SerpAPI** for Google Shopping + Amazon results (real prices, ratings, availability)
- **Brave Search API** as image search fallback
- Emma-coordinated search: AI analyzes stylist responses to trigger product searches
- Search history tracking and result caching

### Smart Wardrobe
- Save items from search results or by URL
- AI-powered item categorization (tops, bottoms, shoes, accessories)
- Vision analysis auto-tags items from photos
- Wardrobe graph maps item relationships and outfit pairings
- Sync across devices via Supabase real-time

### Weekly Outfit Planner
- Calendar-based outfit planning
- Weather-aware recommendations via weather service integration
- Style rules engine enforces coherent outfit combinations
- Outfit collage generation

### AI Video Generation
- Google **Veo 3.1** video generation via Supabase Edge Function
- Two-phase async processing (start job, poll for completion)
- Customizable duration and motion types

---

## Architecture

```
┌──────────────────────────────────────────────────────────┐
│                     Glook Mobile App                      │
│            React Native 0.81.4 + Expo SDK 54              │
│                                                           │
│  ┌──────────┐  ┌──────────┐  ┌─────────┐  ┌───────────┐ │
│  │  Chat    │  │  Try-On  │  │Wardrobe │  │  Profile  │ │
│  │  (Emma)  │  │          │  │         │  │           │ │
│  └────┬─────┘  └────┬─────┘  └────┬────┘  └─────┬─────┘ │
├───────┴──────────────┴─────────────┴─────────────┴───────┤
│                     Service Layer                         │
│  aiStylistService  │ virtualTryOnService │ wardrobeService│
│  fashionSearch     │ visionAnalysis      │ weatherService │
│  styleRulesEngine  │ weeklyPlanPipeline  │ paymentsService│
├──────────────────────────────────────────────────────────┤
│                   Supabase Backend                        │
│  Auth │ PostgreSQL │ Storage │ Real-time │ Edge Functions │
├──────────────────────────────────────────────────────────┤
│                  External AI Services                     │
│  Google Gemini (avatar, try-on,  │ Google Veo (video gen) │
│  chat, vision) │ Google Shopping │ SerpAPI │ Brave Search │
│  n8n workflows  │ Stripe         │ Apple IAP │ Google Play│
└──────────────────────────────────────────────────────────┘
```

---

## Tech Stack

| Category | Technology |
|---|---|
| **Mobile Framework** | React Native 0.81.4, Expo SDK 54 |
| **Language** | TypeScript (strict mode) |
| **State Management** | Zustand 5.0.3 + AsyncStorage persistence |
| **Backend** | Supabase (auth, PostgreSQL, storage, real-time, edge functions) |
| **AI — Styling & Chat** | Google Gemini 2.5 Flash (Emma stylist, vision analysis) |
| **AI — Avatar & Try-On** | Google Gemini image generation (via Supabase Edge Functions) |
| **AI — Video** | Google Veo 3.1 (via Supabase Edge Function) |
| **AI Orchestration** | n8n agentic workflows (optional) |
| **Fashion Search** | Google Custom Search, SerpAPI, Brave Search |
| **Payments** | Stripe (cross-platform), Apple IAP (StoreKit 2), Google Play IAP |
| **Auth** | Supabase Auth + Google Sign-In + Apple Sign-In |
| **Navigation** | React Navigation 6 (bottom tabs + stack) |
| **Animations** | React Native Reanimated 4, Lottie |
| **CI/CD** | EAS Build + GitHub Actions |

---

## Supabase Edge Functions

| Function | Purpose |
|---|---|
| `avatar-creation-direct` | Gemini-powered avatar generation with background cleaning |
| `gemini-virtual-tryon` | Multi-pass Gemini image generation for virtual try-on |
| `virtual-tryon-direct` | Try-on with pose/scene/color variation support |
| `fashion-search` | Unified search via SerpAPI (Google Shopping + Amazon) |
| `item-flat-lay-conversion` | Convert lifestyle photos to flat-lay product images |
| `veo-video-generation` | Two-phase Google Veo 3.1 video generation (async polling) |
| `validate-apple-receipt` | Apple StoreKit 2 receipt validation + subscription activation |

---

## Subscription Tiers

| | Free | Starter ($12/mo) | Creator Pro ($29/mo) |
|---|---|---|---|
| **Try-Ons** | 5/month (10 intro) | 60/month | 200/month |
| **Videos** | — | 2/month | 10/month |
| **Storage** | 5 GB | 25 GB | Unlimited |
| **Rate Limit** | 10 req/hr | 10 req/hr | 20 req/hr |

**Add-Ons:** Try-On Power Pack (+100 try-ons, $9) · Video Pack (+5 videos, $6)

Payments processed via Stripe (web), Apple IAP (iOS), and Google Play (Android) with real product IDs configured for all platforms.

---

## App Flow

```
Launch
├── Splash Screen (branded video)
├── Value Intro Flow (first launch — brand slides)
├── Onboarding (gender, style preferences, brands, sizes)
├── Authentication (Google / Apple / Email via Supabase)
└── Main App (4 tabs)
    ├── Chat — Emma AI stylist conversation
    ├── Try On — Virtual changing room (avatar + clothing)
    ├── Wardrobe — Saved items, outfit graph, planner
    └── Profile — Account, subscription, settings
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- Expo CLI (`npm install -g expo-cli`)
- EAS CLI (`npm install -g eas-cli`)
- iOS: Xcode 15+ / Android: Android Studio
- Physical device recommended (camera/storage features don't work reliably in simulators)

### Setup

```bash
# Clone and install
git clone https://github.com/Peter07odia/colors-of-life.git
cd colors-of-life
npm install

# Configure environment
cp .env.example .env
# Fill in your API keys (see .env.example for all required variables)

# Start development
npm start              # Expo dev server
npm run ios            # Run on iOS device/simulator
npm run android        # Run on Android device/emulator
```

### Required Environment Variables

```env
# Supabase (required)
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=

# AI Services
EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY=

# Search (at least one required)
EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY=
EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID=
EXPO_PUBLIC_BRAVE_API_KEY=

# Payments
EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=

# Auth
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=
```

See `.env.example` for the full list including optional variables.

### Build & Deploy

```bash
# EAS builds
npm run build:ios          # Build iOS app
npm run build:android      # Build Android app
npm run submit:ios         # Submit to App Store
npm run submit:android     # Submit to Google Play
```

---

## Testing

```bash
npm test                   # Run Jest tests
npm test:watch             # Watch mode
npm test:coverage          # Coverage report
npm run test:keys          # Verify API key configuration

# Backend integration tests (require .env)
node tests/test-fashion-search.js              # Search edge function
node tests/test-cloud-avatar-creation.js       # Avatar creation flow
node tests/test-complete-flow.js               # End-to-end flow
node tests/test-flat-lay-preview.js            # Flat-lay conversion
```

---

## Project Structure

```
src/
├── components/
│   ├── screens/         # Main app screens (Chat, TryOn, Wardrobe, Profile, Search)
│   ├── onboarding/      # Onboarding flow + value intro
│   ├── tryOn/           # Avatar creation, pose/scene selectors, color picker
│   ├── auth/            # Auth screen, protected routes
│   ├── subscription/    # Payment flows
│   ├── planner/         # Outfit planner UI
│   ├── tutorial/        # Feature tutorials
│   ├── settings/        # Search provider settings
│   └── ui/              # Reusable components (modals, cards, empty states)
├── features/
│   ├── chat/            # Gemini chat screen, rich message rendering, item chips
│   └── planner/         # Calendar, outfit board, collage generation
├── services/
│   ├── ai/              # Gemini stylist, avatar/try-on/video services
│   ├── search/          # Google, SerpAPI, Brave search providers
│   ├── payments/        # Stripe + Apple IAP services
│   └── ...              # Wardrobe, vision, weather, style rules, categorization
├── lib/
│   ├── store/           # Zustand stores (user, search, planner, appFlow)
│   └── supabase.ts      # Supabase client configuration
├── contexts/            # Auth, TryOn, EntryTheme contexts
├── navigation/          # Tab + stack navigator setup
├── constants/           # Colors, subscriptions, Stripe product IDs, default models
└── types/               # TypeScript types (navigation, database, chat, fashion)

supabase/
├── functions/           # 7 Edge Functions (try-on, avatar, search, video, payments)
└── migrations/          # Database schema migrations

landing-page/            # Static HTML/JS website (glook.store)
```

---

## Security

- All API keys stored in environment variables (`.env` gitignored)
- Supabase Row-Level Security (RLS) on all tables
- Service role key confined to Edge Functions only — never in client code
- OAuth 2.0 via Google and Apple Sign-In
- TLS 1.2+ enforced for all external API connections
- CORS restricted to app domains on Edge Functions
- Complete user data deletion available (GDPR)
- 30-day automatic photo cleanup

---

## Built With AI-Native Development

This app was built using an AI-native development approach — leveraging Claude Code with custom multi-agent orchestration (AI/ML specialist, mobile UI expert, auth/security specialist, performance optimizer) to maintain quality across all domains.

---

## License

Private repository. Architecture details and implementation approach available upon request for hiring or collaboration inquiries.
