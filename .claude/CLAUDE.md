# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Colors of Life** is a React Native + Expo mobile application for AI-powered virtual fashion try-on. The app enables users to upload photos, create AI avatars, and virtually try on clothing items using state-of-the-art AI models integrated through n8n workflows.

**Key Technologies:**
- React Native 0.81.4 + Expo SDK 54
- TypeScript (strict mode)
- Supabase (auth, database, storage, edge functions)
- n8n workflows for AI processing
- fal.ai models (avatar creation, virtual try-on)
- Emma AI stylist (OpenAI GPT integration)
- Multi-provider fashion search (Brave, Google Shopping)

## Essential Development Commands

**Core Development:**
```bash
# Start Expo development server
npm start

# Clear Metro bundler cache (use when having build issues)
npm start -- --clear

# Run on iOS device/simulator
npm run ios

# Run on Android device/emulator  
npm run android

# Testing
npm test                    # Run Jest tests
npm test:watch             # Run tests in watch mode
npm test:coverage          # Run with coverage report
```

**Building & Deployment:**
```bash
# EAS builds (requires EAS CLI setup)
npm run build:ios         # Build iOS app
npm run build:android     # Build Android app
npm run submit:ios        # Submit to App Store
npm run submit:android    # Submit to Google Play
```

**Backend Testing Scripts:**
```bash
# Located in /tests/ directory
node tests/test-avatar-simple.js           # Test avatar creation workflow
node tests/test-complete-flow.js           # End-to-end testing
node tests/test-cloud-avatar-creation.js   # Cloud avatar processing
node tests/debug-wardrobe.js              # Wardrobe functionality
```

## Architecture Overview

### Application Flow
```
App.tsx
├── Splash Screen (6 seconds)
├── Onboarding Flow (gender + style preferences)
├── Authentication (Supabase Auth)
└── Main App (TabNavigator)
    ├── Discover (fashion feed)
    ├── Chat (Emma AI stylist)
    ├── Try On (virtual changing room)
    ├── Wardrobe (saved items)
    └── Profile (user settings)
```

### Key Directory Structure
```
src/
├── components/
│   ├── ui/              # Reusable components (Button, Card, Typography)
│   ├── screens/         # Main app screens
│   ├── onboarding/      # Complete onboarding flow
│   ├── tryOn/          # Avatar creation & virtual try-on
│   ├── auth/           # Authentication components
│   └── shared/         # Error boundaries, utilities
├── lib/
│   ├── store/          # Zustand stores (userStore, searchStore, etc.)
│   ├── services/       # API integration services
│   └── supabase.ts     # Supabase client configuration
├── services/           # External API services
├── navigation/         # React Navigation setup
├── contexts/          # React contexts (AuthContext, TryOnContext)
└── types/            # TypeScript type definitions
```

### State Management Architecture
- **Zustand** for client state with AsyncStorage persistence
- **Supabase** for server state and real-time data
- **React Context** for auth state and try-on session management
- **AsyncStorage** for offline data persistence (NEVER localStorage)

### Backend Integration Architecture

**Supabase Tables (Key Tables):**
- `profiles` - User profile data and preferences
- `user_avatars` - AI-generated user avatars
- `virtual_tryon_results` - Try-on session results
- `ai_chat_sessions` - Emma AI conversation history
- `fashion_items` - Fashion catalog items
- `search_results` - Search history and analytics

**n8n Workflows:**
- `FINAL_AVATAR_CREATION_WORKFLOW.json` - Avatar generation pipeline
- `Virtual Try-on.json` - Virtual try-on processing
- `Smart Chat RAG.json` - Emma AI chat coordination

**AI Services Integration:**
- **fal.ai models**: Background removal, avatar generation, virtual try-on
- **OpenAI GPT**: Emma AI stylist conversations
- **Search APIs**: Brave Search, Google Shopping for fashion discovery

## Critical Development Rules

### Mobile-First Development (CRITICAL)
```typescript
// ✅ ALWAYS USE - React Native/Mobile APIs
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Dimensions } from 'react-native';

// ❌ NEVER USE - Web APIs
localStorage // Does not exist in React Native
window       // Does not exist in React Native
document     // Does not exist in React Native
```

### Environment Variables (REQUIRED)
All API keys and secrets are stored in `.env` file:
```env
# Supabase (Required)
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_key

# AI Services (Required)
EXPO_PUBLIC_OPENAI_API_KEY=your_openai_key
FAL_API_KEY=your_fal_api_key

# Search Providers
EXPO_PUBLIC_BRAVE_API_KEY=your_brave_key
EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY=your_google_key

# n8n Integration
N8N_WEBHOOK_URL=your_n8n_webhook_url
```

### Testing Requirements
- **ALWAYS test on physical devices** - iOS Simulator has network/camera limitations
- **Avatar creation testing**: Use `node tests/test-avatar-simple.js`
- **End-to-end testing**: Use `node tests/test-complete-flow.js`
- **Never assume simulator behavior** equals device behavior

## Key Service Integration Patterns

### AI Stylist (Emma) Integration
```typescript
// Located: src/services/aiStylistService.ts
// n8n webhook: https://jabaranks7.app.n8n.cloud/webhook/personal-stylist
// Conversation saving: Uses existing ai_chat_sessions table
// Search coordination: OpenAI analyzes Emma responses for product search
```

### Avatar Creation Flow
```typescript
// Service: src/services/virtualTryOnService.ts
// Component: src/components/tryOn/AvatarCreationFlow.tsx
// n8n workflow: n8n-workflows/FINAL_AVATAR_CREATION_WORKFLOW.json
// Database table: user_avatars
```

### Fashion Search Architecture
```typescript
// Multi-provider search with Emma coordination
// Services: fashionSearchService.ts, googleCustomSearchService.ts
// Search types: 'ai_coordinated' (Emma-driven) vs 'user_initiated'
// Results storage: search_results table with metadata
```

## Common Issues & Solutions

### Network/API Issues
```bash
# Clear Metro cache
npm start -- --clear

# Test Supabase connection
node -e "console.log(process.env.EXPO_PUBLIC_SUPABASE_URL)"

# Debug n8n workflows
node tests/test-simple-webhook.js
```

### Avatar Creation Issues
```bash
# Test avatar creation flow
node tests/test-avatar-simple.js

# Check n8n workflow status
# Verify n8n instance running (localhost:5678 or cloud)
```

### iOS Simulator Limitations
- **Camera**: Does not work in simulator (use physical device)
- **Network**: Slower and less reliable than device
- **Storage**: Different behavior than device AsyncStorage
- **Recommendation**: Always test critical features on physical devices

## Performance Considerations

### Image Processing
- **Avatar creation**: ~30-60 seconds processing time
- **Background removal**: fal.ai/imageutils/rembg
- **Avatar generation**: fal.ai/flux-pro/kontext
- **Quality enhancement**: fal.ai/clarity-upscaler

### Search Performance
- **Emma chat**: ~2-5 seconds response time
- **Fashion search**: ~3-8 seconds with coordination
- **Result caching**: Stored in search_results table

### Mobile Optimization
- **Image sizes**: Automatically optimized by Expo ImagePicker
- **Async operations**: All API calls use proper loading states
- **Offline support**: AsyncStorage for offline data access

## Security & Privacy

### API Key Management
- All keys stored in `.env` file (never in code)
- `.env.example` template for safe configuration
- Git ignores `.env` file

### User Data Protection
- Photos: Encrypted at rest in Supabase Storage
- Avatar data: User-owned, deletable on request
- Chat history: Stored with user consent

### Privacy Features
- **Data deletion**: Complete user data removal available
- **Photo retention**: 30-day automatic cleanup
- **Analytics**: Anonymized usage data only

## Testing & Quality Assurance

### Avatar Creation Testing
```bash
# Simple avatar test
node tests/test-avatar-simple.js

# Complete flow test  
node tests/test-complete-flow.js

# Cloud avatar processing test
node tests/test-cloud-avatar-creation.js
```

### Database Testing
```bash
# Test database queries
node tests/debug-wardrobe.js

# Verify user authentication
node tests/test_avatar_access.js
```

### Success Criteria
- Avatar creation: >95% success rate
- App crashes: <1% rate
- API response time: <5 seconds average
- Physical device testing required for all camera/storage features

## Important Notes for Claude Code

1. **Mobile-First**: This is a React Native app - never use web APIs
2. **Physical Device Testing**: iOS Simulator has severe limitations
3. **Environment Variables**: All API keys must be in `.env` file
4. **n8n Integration**: Critical for avatar creation and AI processing
5. **Supabase Real-time**: Used for live data updates
6. **TypeScript Strict**: All code must be properly typed
7. **AsyncStorage Only**: Never use localStorage or sessionStorage
8. **Error Boundaries**: Comprehensive error handling implemented
9. **State Persistence**: Zustand stores with AsyncStorage backing
10. **API Integration**: Multi-provider architecture with fallbacks

This app represents a complex mobile AI application with sophisticated backend integration through n8n workflows and multiple AI service providers. Always consider the mobile-native requirements and test thoroughly on physical devices.