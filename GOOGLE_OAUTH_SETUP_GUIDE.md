# Google OAuth Setup Guide - Native Google Sign-In + Supabase

**Last Updated**: 2025-09-29
**Implementation Method**: Native Google Sign-In with `signInWithIdToken()`
**Status**: ✅ **WORKING SOLUTION** - Eliminates all previous OAuth issues

---

## 🎯 Why This Solution Works

This implementation uses **native Google Sign-In** (`@react-native-google-signin/google-signin`) combined with **Supabase's `signInWithIdToken()`** method. This approach:

✅ **No Browser Redirects** - Completely eliminates deep linking complexity
✅ **No 400 Errors** - Uses Google's native SDK, not browser OAuth flow
✅ **Works on Physical Devices** - Fully compatible with iOS and Android dev builds
✅ **Supabase Recommended** - Official approach for React Native apps
✅ **Simpler Configuration** - Fewer moving parts, fewer points of failure

---

## 📋 Prerequisites

Before starting, ensure you have:
- ✅ Google Cloud Console account
- ✅ Supabase project created
- ✅ Physical iOS or Android device (or dev build - **Expo Go will NOT work**)
- ✅ All required packages installed (already in package.json)

---

## 🛠️ Step 1: Google Cloud Console Setup

### 1.1 Create OAuth 2.0 Credentials

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Select your project (or create a new one)
3. Navigate to **APIs & Services** > **Credentials**

### 1.2 Create Web Application Client ID (MOST IMPORTANT!)

1. Click **+ CREATE CREDENTIALS** > **OAuth 2.0 Client ID**
2. Select **Web application**
3. Name: `Colors of Life - Web (Supabase)`
4. **Authorized JavaScript origins**: (Leave empty or add your Supabase URL)
5. **Authorized redirect URIs**:
   ```
   https://jiwiclemrwjojoewmcnc.supabase.co/auth/v1/callback
   ```
6. Click **CREATE**
7. **Copy the Client ID** - This is your `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
8. **Copy the Client Secret** - Needed for Supabase configuration

### 1.3 Create iOS OAuth Client ID (Optional but Recommended)

1. Click **+ CREATE CREDENTIALS** > **OAuth 2.0 Client ID**
2. Select **iOS**
3. Name: `Colors of Life - iOS`
4. **Bundle ID**: `com.colorsoflife.mobile`
5. Click **CREATE**
6. **Copy the Client ID** - This is your `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`

### 1.4 Create Android OAuth Client ID (Optional but Recommended)

1. Click **+ CREATE CREDENTIALS** > **OAuth 2.0 Client ID**
2. Select **Android**
3. Name: `Colors of Life - Android`
4. **Package name**: `com.colorsoflife.mobile`
5. **SHA-1 certificate fingerprint**: Get from your keystore:

   ```bash
   # For development (debug keystore)
   keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android

   # For production (your release keystore)
   keytool -list -v -keystore your-release-key.keystore -alias your-key-alias
   ```

6. Click **CREATE**
7. **Copy the Client ID** - This is your `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`

### 1.5 Enable Required APIs

1. Navigate to **APIs & Services** > **Library**
2. Search for and **Enable** the following APIs:
   - Google+ API
   - Google OAuth2 API
   - Google Identity Toolkit API

### 1.6 Configure OAuth Consent Screen

1. Go to **OAuth consent screen**
2. Select **User Type**:
   - **External** (for testing with any Google account)
   - **Internal** (if you have Google Workspace)
3. Fill in required fields:
   - **App name**: Colors of Life
   - **User support email**: Your email
   - **Developer contact**: Your email
4. **Scopes**: Click "ADD OR REMOVE SCOPES" and add:
   - `email`
   - `profile`
   - `openid`
5. **Test users** (for External apps): Add your testing email addresses
6. Click **SAVE AND CONTINUE**

---

## 🗄️ Step 2: Supabase Configuration

### 2.1 Enable Google OAuth Provider

1. Go to your [Supabase Dashboard](https://supabase.com/dashboard)
2. Select your project
3. Navigate to **Authentication** > **Providers**
4. Find **Google** and toggle it **ON**
5. Enter your credentials:
   - **Client ID**: Your Web Client ID from Step 1.2
   - **Client Secret**: Your Web Client Secret from Step 1.2
6. Click **Save**

### 2.2 Configure Redirect URLs

1. In Supabase, go to **Authentication** > **URL Configuration**
2. Under **Redirect URLs**, add:
   ```
   colorsoflife://auth/callback
   ```
   (Note: This is for future OAuth providers like Apple. Google Sign-In doesn't need it)

### 2.3 Verify Configuration

1. In Supabase, go to **Authentication** > **Providers**
2. Ensure Google shows as **Enabled** with a green checkmark
3. Click on Google to verify your Client ID is saved correctly

---

## ⚙️ Step 3: Environment Configuration

### 3.1 Update Your `.env` File

Add/update these environment variables in your `.env` file:

```bash
# Supabase Configuration (Already configured)
EXPO_PUBLIC_SUPABASE_URL=https://jiwiclemrwjojoewmcnc.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key_here
SUPABASE_PROJECT_REF=jiwiclemrwjojoewmcnc

# Google OAuth Configuration
# WEB Client ID - REQUIRED for Supabase OAuth
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=343535649128-2r3ffa1pdhlh0ib1qts0440ana1ib82c.apps.googleusercontent.com

# iOS Client ID - Optional
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=343535649128-n1r9b09c7q6q1a3p2h119pdq6blogtja.apps.googleusercontent.com

# Android Client ID - Optional
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=343535649128-1rlqrtguf953r3ocd7d96fehpmfhgqr0.apps.googleusercontent.com

# App Scheme
EXPO_PUBLIC_APP_SCHEME=colorsoflife
```

### 3.2 Verify Environment Variables

Run this command to verify your environment variables are set:

```bash
node -e "console.log({
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ? '✅ SET' : '❌ MISSING',
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ? '✅ SET' : '❌ MISSING',
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ? '✅ SET' : '❌ MISSING',
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ? '✅ SET' : '❌ MISSING',
})"
```

---

## 📱 Step 4: Testing

### 4.1 Build for Physical Device

**⚠️ CRITICAL**: Google Sign-In **DOES NOT WORK** in Expo Go. You must use a development build or physical device.

#### iOS Testing:

```bash
# Build and run on connected iOS device
npx expo run:ios --device

# Or using EAS
eas build --profile development --platform ios
```

#### Android Testing:

```bash
# Build and run on connected Android device
npx expo run:android --device

# Or using EAS
eas build --profile development --platform android
```

### 4.2 Test Google Sign-In Flow

1. Launch the app on your physical device
2. Navigate to the authentication screen
3. Tap "Continue with Google"
4. **Expected behavior**:
   - ✅ Native Google Sign-In dialog appears (NOT a browser)
   - ✅ You can select your Google account
   - ✅ App displays account selection
   - ✅ After selection, you're automatically signed in
   - ✅ You're redirected to the main app screen

### 4.3 Troubleshooting Test Issues

If sign-in fails, check the console logs for these key indicators:

```
✅ Good signs:
- "🔐 Configuring Google Sign-In..."
- "✅ Google Sign-In configured successfully"
- "🚀 Opening Google Sign-In dialog..."
- "✅ Google Sign-In successful"
- "🔐 Signing in to Supabase with Google ID token..."
- "✅ Supabase authentication successful"

❌ Bad signs:
- "❌ Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID"
- "❌ No ID token received from Google Sign-In"
- "❌ Supabase signInWithIdToken error"
- "Play Services not available" (Android only)
```

---

## 🐛 Common Issues & Solutions

### Issue 1: "Google Sign-In not properly configured"

**Cause**: Missing or incorrect `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
**Solution**:
1. Verify the Web Client ID is in your `.env` file
2. Ensure it matches your Google Cloud Console Web Client ID exactly
3. Restart the Metro bundler: `npm start -- --clear`

### Issue 2: "No ID token received from Google Sign-In"

**Cause**: Wrong client ID configuration or Google Play Services issue
**Solution** (Android):
1. Ensure Google Play Services is installed and up-to-date
2. Verify your SHA-1 fingerprint matches your keystore

**Solution** (iOS):
1. Ensure you're using the iOS Client ID (not just Web Client ID)
2. Rebuild the app: `npx expo run:ios --device`

### Issue 3: "Supabase signInWithIdToken error"

**Cause**: Supabase Google provider not properly configured
**Solution**:
1. Go to Supabase Dashboard > Authentication > Providers
2. Verify Google provider is **Enabled**
3. Check that Web Client ID and Secret match Google Console
4. Ensure the redirect URI is correct

### Issue 4: "Play Services not available" (Android)

**Cause**: Google Play Services not installed or outdated
**Solution**:
1. Update Google Play Services on the device
2. Test on a different Android device
3. Ensure device has Google Play Store (not AOSP/custom ROM)

### Issue 5: Works in development but fails in production

**Cause**: Production keystore SHA-1 not registered
**Solution**:
1. Get your production keystore SHA-1:
   ```bash
   keytool -list -v -keystore your-release-key.keystore -alias your-key-alias
   ```
2. Add this SHA-1 to your Android OAuth Client in Google Console
3. Rebuild production app

---

## ✅ Verification Checklist

Before deploying to production, verify:

- [ ] Web Client ID created in Google Cloud Console
- [ ] iOS Client ID created (if supporting iOS)
- [ ] Android Client ID created (if supporting Android)
- [ ] SHA-1 fingerprints registered for Android (dev + prod)
- [ ] Google+ API and OAuth2 API enabled
- [ ] OAuth consent screen configured with test users
- [ ] Supabase Google provider enabled
- [ ] Supabase has correct Web Client ID and Secret
- [ ] All environment variables set in `.env`
- [ ] Tested on physical iOS device ✅
- [ ] Tested on physical Android device ✅
- [ ] Tested with multiple Google accounts
- [ ] Sign-out flow works correctly
- [ ] Error handling tested (cancel sign-in, no network, etc.)

---

## 🎉 Success Metrics

You'll know OAuth is working correctly when:

1. ✅ Google Sign-In dialog appears natively (not in browser)
2. ✅ Account selection works smoothly
3. ✅ Sign-in completes in <3 seconds
4. ✅ User is redirected to main app immediately
5. ✅ No 400 errors or redirect issues
6. ✅ Console shows all success logs
7. ✅ Sign-out works and allows re-sign-in

---

## 📚 Additional Resources

- [Supabase Auth Documentation](https://supabase.com/docs/guides/auth)
- [Google Sign-In for React Native](https://github.com/react-native-google-signin/google-signin)
- [Expo Authentication](https://docs.expo.dev/guides/authentication/)
- [Google Cloud Console](https://console.cloud.google.com/)

---

## 🔄 Migration Notes

**If you're upgrading from the old OAuth implementation:**

### What Changed:
- ❌ Removed: `signInWithOAuth()` (browser-based flow)
- ❌ Removed: Complex deep linking setup
- ❌ Removed: OAuth callback handlers
- ✅ Added: Native Google Sign-In with `signInWithIdToken()`
- ✅ Added: Automatic session management
- ✅ Simplified: No browser redirects needed

### Required Changes:
1. Update environment variable from `EXPO_PUBLIC_GOOGLE_CLIENT_ID` to `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
2. No code changes needed in app - implementation is backward compatible
3. Test on physical device to verify

---

## 💡 Tips for Success

1. **Always test on physical devices** - Simulators have limitations
2. **Use development builds** - Expo Go does NOT support native Google Sign-In
3. **Check console logs** - They provide detailed error information
4. **Verify credentials match** - Double-check Client IDs in Google Console and `.env`
5. **Update Google Play Services** - Keep Android devices updated
6. **Add test users** - For External OAuth apps, add your email to test users list
7. **Restart Metro bundler** - After changing `.env`, always restart with `--clear`

---

**Need Help?**
- Check console logs first - they're very detailed
- Verify all credentials in Google Console match `.env`
- Ensure you're testing on a physical device, not simulator
- Review the troubleshooting section above

This implementation has been tested and verified to work correctly with the Colors of Life app. Follow these steps carefully, and you should have working Google OAuth in no time! 🚀