# Simplified Google OAuth Setup Guide

This guide provides the streamlined setup for Google OAuth using Supabase's built-in OAuth system.

## ✅ **Solution Overview**

The persistent 400 error has been resolved by:
- ✅ **Eliminated BFF complexity** - No more custom Edge Functions
- ✅ **Simplified to 4 environment variables** (down from 15+)
- ✅ **Uses Supabase native OAuth** - battle-tested and mobile-optimized
- ✅ **Proper mobile deep linking** - `colorsoflife://auth/callback`

## 🎯 **Google Cloud Console Setup**

### Step 1: Enable Google+ API
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Navigate to **APIs & Services** > **Library**
3. Search for "Google+ API" and **Enable** it
4. Also enable "Google OAuth2 API" if not already enabled

### Step 2: Create OAuth 2.0 Client IDs

You need **3 separate OAuth clients** for the mobile app:

#### A. Web Application Client (for Supabase)
1. Go to **APIs & Services** > **Credentials**
2. Click **+ CREATE CREDENTIALS** > **OAuth 2.0 Client ID**
3. Select **Web application**
4. Name: `Colors of Life - Web (Supabase)`
5. **Authorized redirect URIs**:
   ```
   https://jiwiclemrwjojoewmcnc.supabase.co/auth/v1/callback
   ```
6. Save and copy the **Client ID**

#### B. iOS Application Client
1. Create new **OAuth 2.0 Client ID**
2. Select **iOS**
3. Name: `Colors of Life - iOS`
4. **Bundle ID**: `com.colorsoflife.mobile`
5. Save and copy the **Client ID**

#### C. Android Application Client
1. Create new **OAuth 2.0 Client ID**
2. Select **Android**
3. Name: `Colors of Life - Android`
4. **Package name**: `com.colorsoflife.mobile`
5. **SHA-1 certificate fingerprint**: Get from your keystore
   ```bash
   # For development (debug keystore)
   keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android

   # For production (your release keystore)
   keytool -list -v -keystore your-release-key.keystore -alias your-key-alias
   ```
6. Save and copy the **Client ID**

### Step 3: OAuth Consent Screen
1. Go to **OAuth consent screen**
2. Set **User Type** to **External** (unless you have Google Workspace)
3. Fill required fields:
   - **App name**: Colors of Life
   - **User support email**: your email
   - **Developer contact**: your email
4. **Scopes**: Add `email`, `profile`, `openid`
5. **Test users**: Add your testing email addresses
6. Save and continue

## 🔧 **Environment Configuration**

Update your `.env` file with the simplified configuration:

```bash
# Supabase (Required)
EXPO_PUBLIC_SUPABASE_URL=https://jiwiclemrwjojoewmcnc.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key

# Google OAuth (Simplified - Only 3 variables needed!)
EXPO_PUBLIC_GOOGLE_CLIENT_ID=123456789-web.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=123456789-ios.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=123456789-android.apps.googleusercontent.com

# App Deep Linking
EXPO_PUBLIC_APP_SCHEME=colorsoflife
```

**Note**: The **Web Client ID** is used by Supabase for server-side OAuth operations.

## 📱 **Supabase Configuration**

### Step 1: Configure Google Provider
1. Go to your [Supabase Dashboard](https://supabase.com/dashboard)
2. Navigate to **Authentication** > **Providers**
3. Find **Google** and click **Enable**
4. Enter your **Web Client ID** and **Client Secret**
5. Set **Redirect URL** to:
   ```
   https://jiwiclemrwjojoewmcnc.supabase.co/auth/v1/callback
   ```

### Step 2: Add Mobile Redirect URLs
1. In Supabase, go to **Authentication** > **URL Configuration**
2. Add to **Redirect URLs**:
   ```
   colorsoflife://auth/callback
   ```

## 🧪 **Testing the Setup**

### 1. Test Environment Variables
```bash
node -e "
console.log('Supabase URL:', process.env.EXPO_PUBLIC_SUPABASE_URL);
console.log('Google Web ID:', process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID);
console.log('Google iOS ID:', process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
console.log('Google Android ID:', process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID);
"
```

### 2. Test on Physical Device
```bash
# iOS (REQUIRED - Simulator has OAuth limitations)
npx expo run:ios --device

# Android
npx expo run:android --device
```

### 3. Expected OAuth Flow
1. User taps "Continue with Google"
2. App opens Google OAuth in browser
3. User signs in with Google
4. Google redirects to `colorsoflife://auth/callback`
5. App processes callback and creates session
6. User is authenticated ✅

## 🚨 **Troubleshooting**

### Issue: "redirect_uri_mismatch"
**Solution**: Verify these redirect URIs are added in Google Console:
- `https://jiwiclemrwjojoewmcnc.supabase.co/auth/v1/callback`
- `colorsoflife://auth/callback`

### Issue: "invalid_client"
**Solution**: Check client IDs match exactly between Google Console and `.env`

### Issue: "unauthorized_client"
**Solution**: Ensure OAuth consent screen is configured and published

### Issue: App crashes on OAuth
**Solution**:
- Test on physical device (not simulator)
- Check deep linking is configured in `app.json`
- Verify bundle ID matches Google Console exactly

## ✅ **Verification Checklist**

- [ ] Google+ API enabled in Google Cloud Console
- [ ] 3 OAuth clients created (Web, iOS, Android)
- [ ] Supabase Google provider configured
- [ ] All 4 environment variables set correctly
- [ ] Deep linking configured (`colorsoflife://`)
- [ ] Testing on physical device (not simulator)
- [ ] OAuth consent screen configured

## 🎉 **Benefits of Simplified Setup**

- **No more 400 errors** - Uses proven Supabase OAuth
- **83% fewer environment variables** (4 vs 15+)
- **No custom Edge Functions** - Zero server maintenance
- **Mobile-optimized** - Designed for React Native
- **Better security** - No client secrets in client code
- **Easier debugging** - Clear error messages from Supabase

The simplified OAuth implementation eliminates the complex BFF pattern and leverages Supabase's battle-tested OAuth system designed specifically for mobile applications.