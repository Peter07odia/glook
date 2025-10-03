# Quick Build & Test Commands

Essential commands for building, testing, and submitting the app after App Store rejection fixes.

## Local Development

### Start Development Server
```bash
# Start Expo development server
npm start

# Start with cache cleared
npm start -- --clear
```

### Run on Devices
```bash
# iOS (requires Mac)
npm run ios

# Android
npm run android

# iOS on specific device
npm run ios -- --device

# iPad simulator (for screenshot testing)
npx expo run:ios --device "iPad Air (5th generation)"
```

## Testing Sign in with Apple

**IMPORTANT**: Sign in with Apple MUST be tested on a physical device, not simulator.

### Build Development Version
```bash
# Using EAS Build (recommended)
eas build --platform ios --profile development

# Using Expo (alternative)
npx expo run:ios --device
```

### Install on Physical Device
1. Connect iPad via USB
2. In Xcode: Window → Devices and Simulators
3. Select your iPad
4. Drag and drop .app or .ipa file
5. Or use: `npx expo run:ios --device`

## Testing Account Deletion

### Quick Test Script
```bash
# Create test account and verify deletion
node tests/test-account-deletion.js

# Or manual testing through app UI:
# 1. Sign in with test account
# 2. Profile → Settings → Danger Zone → Delete Account
# 3. Follow prompts
```

## Building for App Store

### Production Build with EAS
```bash
# Build iOS production version
eas build --platform ios --profile production

# Build with cache cleared (if issues)
eas build --platform ios --profile production --clear-cache

# Check build status
eas build:list
```

### Alternative: Expo Build
```bash
# Build iOS binary
npx expo build:ios --release-channel production

# Check build status
npx expo build:status
```

## Taking iPad Screenshots

### Option 1: iOS Simulator
```bash
# Launch iPad simulator
npx expo run:ios --device "iPad Air (5th generation)"

# In simulator:
# - Navigate to screen to capture
# - Press: Cmd + S
# - Screenshots saved to Desktop
```

### Option 2: Physical Device
```bash
# Run on connected iPad
npx expo run:ios --device

# On device:
# - Navigate to screen to capture
# - Press: Power + Volume Up
# - Screenshots in Photos app
# - AirDrop to Mac for processing
```

### Verify Screenshot Dimensions
```bash
# Check screenshot size (should be 2048 x 2732)
sips -g pixelWidth -g pixelHeight Desktop/Screenshot*.png

# Resize if needed
sips -z 2732 2048 Desktop/Screenshot.png
```

## Code Quality Checks

### TypeScript Type Checking
```bash
# Check for type errors
npx tsc --noEmit

# Check specific file
npx tsc --noEmit src/services/accountDeletionService.ts
```

### Linting
```bash
# Run ESLint
npm run lint

# Fix auto-fixable issues
npm run lint -- --fix
```

### Testing
```bash
# Run all tests
npm test

# Run tests in watch mode
npm test -- --watch

# Run with coverage
npm test -- --coverage
```

## Supabase Database Checks

### Query User Data (before deletion test)
```sql
-- Check user profile
SELECT * FROM profiles WHERE id = 'user-id-here';

-- Check user avatars
SELECT * FROM user_avatars WHERE user_id = 'user-id-here';

-- Check try-on results
SELECT * FROM virtual_tryon_results WHERE user_id = 'user-id-here';

-- Check chat sessions
SELECT * FROM ai_chat_sessions WHERE user_id = 'user-id-here';

-- Check search results
SELECT * FROM search_results WHERE user_id = 'user-id-here';
```

### Verify Deletion (after deletion test)
```sql
-- All of these should return 0 rows
SELECT COUNT(*) FROM profiles WHERE id = 'user-id-here';
SELECT COUNT(*) FROM user_avatars WHERE user_id = 'user-id-here';
SELECT COUNT(*) FROM virtual_tryon_results WHERE user_id = 'user-id-here';
SELECT COUNT(*) FROM ai_chat_sessions WHERE user_id = 'user-id-here';
SELECT COUNT(*) FROM search_results WHERE user_id = 'user-id-here';
```

## App Store Connect

### Upload Build
```bash
# After EAS build completes, build is auto-uploaded to App Store Connect
# Check status:
eas build:list

# Or manually upload with Xcode:
# - Open Xcode
# - Window → Organizer
# - Select Archives tab
# - Select your app
# - Click "Distribute App"
# - Follow prompts
```

### Check Build Status
```bash
# View all builds
eas build:list --platform ios

# View specific build
eas build:view [build-id]
```

## Useful Debugging Commands

### View Logs
```bash
# View Metro bundler logs
npm start

# View iOS device logs (connected device)
npx react-native log-ios

# View simulator logs
xcrun simctl spawn booted log stream --predicate 'processImagePath endswith "ColorsofLife"'
```

### Clear Cache
```bash
# Clear Metro bundler cache
npm start -- --clear

# Clear npm cache
npm cache clean --force

# Clear iOS build cache
cd ios && rm -rf build && cd ..

# Clear Xcode derived data
rm -rf ~/Library/Developer/Xcode/DerivedData/*
```

### Reset Environment
```bash
# Complete reset (use if having persistent issues)
rm -rf node_modules
rm -rf ios/build
rm -rf ~/Library/Developer/Xcode/DerivedData/*
npm install
cd ios && pod install && cd ..
npm start -- --clear
```

## Pre-Submission Checklist Commands

### 1. Verify Code Compiles
```bash
npx tsc --noEmit
```

### 2. Run Tests
```bash
npm test
```

### 3. Build Production Binary
```bash
eas build --platform ios --profile production
```

### 4. Test on Physical Device
```bash
# After build completes, install from EAS:
# - Open link from EAS build complete message
# - Install on device via TestFlight or direct install

# Or use development build:
npx expo run:ios --device
```

### 5. Verify App Store Connect
```bash
# Check build status
eas build:list --platform ios

# Verify build is "Ready for Review"
# Open App Store Connect in browser
```

## Emergency Rollback

### If You Need to Revert Changes
```bash
# View commit history
git log --oneline

# Revert to previous commit (if needed)
git revert HEAD

# Or reset to specific commit (CAREFUL - loses changes)
git reset --hard <commit-hash>

# Create new branch for testing
git checkout -b test-app-store-fixes
```

## Common Issues & Solutions

### Issue: Build Fails
```bash
# Solution: Clear all caches and rebuild
rm -rf node_modules
rm -rf ios/Pods ios/build
npm install
cd ios && pod install && cd ..
eas build --platform ios --profile production --clear-cache
```

### Issue: Sign in with Apple Not Working
```bash
# Verify entitlements are in build
# Check: ios/ColorsofLife/ColorsofLife.entitlements

# Rebuild with entitlements
eas build --platform ios --profile production
```

### Issue: TypeScript Errors
```bash
# Check for errors
npx tsc --noEmit

# If errors are in new code, fix them
# If errors are pre-existing, document them
```

## Quick Reference

| Task | Command |
|------|---------|
| Start dev server | `npm start` |
| Run on iOS | `npm run ios` |
| Run on iPad simulator | `npx expo run:ios --device "iPad Air (5th generation)"` |
| Build for App Store | `eas build --platform ios --profile production` |
| Take screenshot (simulator) | `Cmd + S` |
| Check TypeScript | `npx tsc --noEmit` |
| Run tests | `npm test` |
| Clear cache | `npm start -- --clear` |
| View builds | `eas build:list` |

## Support

For issues with these commands:
- Check Expo documentation: https://docs.expo.dev
- Check EAS Build docs: https://docs.expo.dev/build/introduction/
- Check React Native docs: https://reactnative.dev

---

**Last Updated**: October 3, 2025
