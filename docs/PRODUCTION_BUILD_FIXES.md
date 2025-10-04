# Production Build Fixes - TestFlight Issues

**Date**: 2025-10-04
**Issues Fixed**: Splash screen hang, Google OAuth failure, Apple Sign-In failure

---

## Problem Summary

Three critical issues were preventing the app from working in TestFlight:

1. **Splash Screen Hang** - App stuck on splash screen indefinitely
2. **Google OAuth Failure** - Google Sign-In not working
3. **Apple Sign-In Failure** - Apple authentication not working

**Root Cause**: Environment variables were not being injected into production builds due to incorrect EAS secret configuration.

---

## What Was Fixed

### 1. EAS Secrets Configuration (`eas.json`)

**Changed secret name mapping to use full EXPO_PUBLIC_* prefix:**

```diff
// Before (WRONG):
"EXPO_PUBLIC_SUPABASE_URL": "$SUPABASE_URL"
"EXPO_PUBLIC_GOOGLE_CLIENT_ID": "$GOOGLE_CLIENT_ID"

// After (CORRECT):
"EXPO_PUBLIC_SUPABASE_URL": "$EXPO_PUBLIC_SUPABASE_URL"
"EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID": "$EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID"
```

**Why this matters**: EAS injects secrets at build time. Secret names in EAS Dashboard must EXACTLY match the variable names in `eas.json`.

### 2. Variable Naming Consistency (`validateEnvironment.ts`)

**Fixed inconsistent Google OAuth variable names:**

```diff
// Before (INCONSISTENT):
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;  // validateEnvironment.ts
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;    // oauthService.ts

// After (CONSISTENT):
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;  // Both files
```

### 3. EAS Secret Creation Script

Created `scripts/setup-eas-secrets.sh` to automate secret creation with correct names.

---

## Setup Instructions

### Step 1: Create EAS Secrets

**Option A: Automated (Recommended)**

```bash
# Make script executable
chmod +x scripts/setup-eas-secrets.sh

# Run setup script (reads from your .env file)
./scripts/setup-eas-secrets.sh
```

**Option B: Manual**

```bash
# Critical secrets (required for app to function)
eas secret:create --scope project --name EXPO_PUBLIC_SUPABASE_URL --value "https://jiwiclemrwjojoewmcnc.supabase.co" --force

eas secret:create --scope project --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." --force

eas secret:create --scope project --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value "343535649128-2r3ffa1pdhlh0ib1qts0440ana1ib82c.apps.googleusercontent.com" --force

eas secret:create --scope project --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value "343535649128-n1r9b09c7q6q1a3p2h119pdq6blogtja.apps.googleusercontent.com" --force

eas secret:create --scope project --name EXPO_PUBLIC_OPENAI_API_KEY --value "sk-..." --force

eas secret:create --scope project --name EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY --value "AIzaSyCJtgZNVgfDfUOCtumsGSeZV-KXrQUOx8Q" --force

# Optional secrets
eas secret:create --scope project --name EXPO_PUBLIC_BRAVE_API_KEY --value "..." --force
eas secret:create --scope project --name EXPO_PUBLIC_FAL_API_KEY --value "..." --force
eas secret:create --scope project --name EXPO_PUBLIC_FIRECRAWL_API_KEY --value "..." --force
```

**Verify secrets were created:**
```bash
eas secret:list
```

You should see all `EXPO_PUBLIC_*` secrets listed.

---

### Step 2: Configure OAuth Providers in Supabase

#### Google OAuth Setup

1. **Navigate to Supabase Dashboard**
   - URL: https://supabase.com/dashboard/project/jiwiclemrwjojoewmcnc
   - Go to: **Authentication** → **Providers** → **Google**

2. **Enable and Configure**
   ```
   ☑️ Enable Google Provider

   Client ID (OAuth 2.0): 343535649128-2r3ffa1pdhlh0ib1qts0440ana1ib82c.apps.googleusercontent.com
   Client Secret: [Get from Google Cloud Console - see below]
   Authorized Redirect URIs: https://jiwiclemrwjojoewmcnc.supabase.co/auth/v1/callback
   ```

3. **Get Google Client Secret**
   - Go to [Google Cloud Console](https://console.cloud.google.com)
   - Navigate to: **APIs & Services** → **Credentials**
   - Find OAuth 2.0 Client ID: `343535649128-2r3ffa1pdhlh0ib1qts0440ana1ib82c`
   - Click on it → Copy **Client Secret**
   - Paste into Supabase Dashboard

#### Apple Sign-In Setup

1. **Create Apple Services ID** (if not exists)
   - Go to [Apple Developer Portal](https://developer.apple.com/account/resources/identifiers/list/serviceId)
   - Click **+** to create new Services ID
   - Description: `Colors of Life Sign-In`
   - Identifier: `com.colorsoflife.mobile.signin`
   - ☑️ Enable **Sign in with Apple**
   - Configure Return URLs: `https://jiwiclemrwjojoewmcnc.supabase.co/auth/v1/callback`

2. **Create Apple Sign-In Key**
   - Go to: **Certificates, Identifiers & Profiles** → **Keys**
   - Click **+** to create new key
   - Name: `Colors of Life Sign-In Key`
   - ☑️ Enable **Sign in with Apple**
   - Configure → Select your App ID (`com.colorsoflife.mobile`)
   - Register and **Download .p8 file** (you can only download once!)

3. **Configure in Supabase**
   - Navigate to: **Authentication** → **Providers** → **Apple**
   ```
   ☑️ Enable Apple Provider

   Services ID: com.colorsoflife.mobile.signin
   Team ID: 57KF4K39LK
   Key ID: [From Apple Developer Portal]
   Private Key: [Contents of .p8 file]
   Authorized Redirect URIs: https://jiwiclemrwjojoewmcnc.supabase.co/auth/v1/callback
   ```

---

### Step 3: Build and Deploy

```bash
# Clear any cached builds
npm start -- --clear

# Build for TestFlight
eas build --platform ios --profile production-testflight

# Monitor build progress
# Build typically takes 15-30 minutes
```

---

## Testing Checklist

Once deployed to TestFlight, test these scenarios:

### ✅ Critical Functionality
- [ ] App launches successfully (no splash screen hang)
- [ ] App progresses past splash screen within 10 seconds
- [ ] Environment validation logs show all ✅ (check Xcode console if device connected)
- [ ] Can create account with email/password

### ✅ Google OAuth
- [ ] "Continue with Google" button appears
- [ ] Tapping button opens Google account picker
- [ ] Selecting account completes authentication
- [ ] Redirects to main app after successful sign-in
- [ ] User data saved correctly in Supabase

### ✅ Apple Sign-In
- [ ] "Continue with Apple" button appears (iOS 13+ only)
- [ ] Tapping button opens Apple authentication dialog
- [ ] Completing authentication redirects to main app
- [ ] User data saved correctly in Supabase

### ✅ Session Persistence
- [ ] Force quit app and reopen
- [ ] User remains logged in
- [ ] AsyncStorage persists authentication state

---

## Architecture Changes Summary

### Files Modified

1. **`eas.json` (lines 22-38)**
   - Updated all environment variable mappings to use full `EXPO_PUBLIC_*` prefix
   - Changed `$GOOGLE_CLIENT_ID` → `$EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`

2. **`src/lib/validateEnvironment.ts` (line 115+)**
   - Standardized on `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` everywhere
   - Removed inconsistency between validation and service files

3. **`scripts/setup-eas-secrets.sh` (new)**
   - Automated EAS secret creation from `.env` file
   - Validates all required secrets exist

4. **`docs/PRODUCTION_BUILD_FIXES.md` (new)**
   - This documentation file

---

## Why This Happened

### Local Development vs Production Build Environment

**Local Development** (works):
```
.env file → expo-constants → process.env → Your Code
```

**Production Build** (was broken):
```
EAS Secrets → eas.json → process.env → Your Code
     ↑           ↑
   Names must match exactly!
```

### The Mismatch

Your `.env` file had:
```env
EXPO_PUBLIC_SUPABASE_URL=https://jiwiclemrwjojoewmcnc.supabase.co
```

But `eas.json` looked for:
```json
"EXPO_PUBLIC_SUPABASE_URL": "$SUPABASE_URL"  // Wrong secret name!
```

EAS looked for a secret named `SUPABASE_URL` (without `EXPO_PUBLIC_` prefix), which didn't exist, so `process.env.EXPO_PUBLIC_SUPABASE_URL` was `undefined` in production.

---

## Debugging Tips for Future Builds

### Check Environment Variables in Production

Add this temporarily to `App.tsx` after line 35:

```typescript
console.log('🔍 DEBUG: Environment Variables Check', {
  supabaseUrl: !!process.env.EXPO_PUBLIC_SUPABASE_URL ? '✅' : '❌',
  supabaseKey: !!process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ? '✅' : '❌',
  googleWebClientId: !!process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ? '✅' : '❌',
  googleIosClientId: !!process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ? '✅' : '❌',
  openaiKey: !!process.env.EXPO_PUBLIC_OPENAI_API_KEY ? '✅' : '❌',
});
```

This will show which environment variables are present in your production build.

### Verify EAS Secrets Before Building

```bash
# List all secrets
eas secret:list

# Should show:
# - EXPO_PUBLIC_SUPABASE_URL
# - EXPO_PUBLIC_SUPABASE_ANON_KEY
# - EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
# - EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
# - EXPO_PUBLIC_OPENAI_API_KEY
# - EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY
# (and any optional ones you've set)
```

### Read Build Logs

EAS build logs show environment variable injection. Look for:
```
› Environment variables injected from EAS Secrets:
  - EXPO_PUBLIC_SUPABASE_URL
  - EXPO_PUBLIC_SUPABASE_ANON_KEY
  ...
```

If you don't see your variables listed, secrets aren't configured correctly.

---

## Success Criteria

After following these steps, your production build should:

- ✅ Launch successfully without hanging on splash screen
- ✅ Display environment validation with all ✅ marks
- ✅ Support Google OAuth sign-in
- ✅ Support Apple Sign-In (iOS 13+)
- ✅ Persist authentication across app restarts
- ✅ Work identically to local development builds

---

## Rollback Plan

If these fixes don't work or cause new issues:

1. **Temporary Workaround**: Disable OAuth buttons
   ```typescript
   // src/components/auth/AuthScreen.tsx
   // Comment out Google and Apple buttons
   // Keep email/password authentication only
   ```

2. **Revert Changes**:
   ```bash
   git checkout eas.json
   git checkout src/lib/validateEnvironment.ts
   ```

3. **Investigate Build Logs**: Check EAS build logs for environment variable injection errors

---

## Additional Resources

- **EAS Secrets Documentation**: https://docs.expo.dev/build-reference/variables/
- **Supabase Auth Providers**: https://supabase.com/docs/guides/auth/social-login
- **Google OAuth Setup**: https://support.google.com/cloud/answer/6158849
- **Apple Sign-In Setup**: https://developer.apple.com/sign-in-with-apple/get-started/

---

**If you encounter issues**, check:
1. EAS secrets are created with correct names (`eas secret:list`)
2. OAuth providers configured in Supabase Dashboard
3. Build logs show environment variables injected
4. Environment validation shows all ✅ in app logs
