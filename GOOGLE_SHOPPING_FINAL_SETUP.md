# Google Shopping API - Final Setup Guide

## Current Status
✅ You have a service account JSON file: `colors-of-life-shopping-5ce8234f16a3.json`
✅ Merchant ID: `5623677150`
⚠️ Need API key for React Native compatibility

## Why We Need Both

### Service Account (JSON) vs API Key:
- **Service Account**: Server-side authentication, requires JWT signing (complex in React Native)
- **API Key**: Client-side authentication, simple HTTP requests (React Native friendly)

## Quick Setup (Recommended)

### Step 1: Create API Key
1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials?project=colors-of-life-shopping)
2. Click **"Create Credentials"** → **"API Key"**
3. Copy the API key

### Step 2: Restrict API Key (Security)
1. Click on your new API key to edit
2. Under **"API restrictions"**:
   - Select **"Restrict key"**
   - Choose **"Content API for Shopping"**
3. Under **"Application restrictions"** (optional):
   - Choose **"HTTP referrers"** or **"Android/iOS apps"**
   - Add your app package name if known
4. **Save**

### Step 3: Update Environment Variables
Add to your `.env` file:
```bash
# Add this new line:
EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY=your_api_key_here

# Keep these existing:
GOOGLE_MERCHANT_ID=5623677150
EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED=true
```

### Step 4: Test
Use the search test component:
```typescript
import SearchProviderTest from './src/components/debug/SearchProviderTest';
```

## How It Works

### With API Key (Simple):
```
App → Google Shopping API (with API key) → Your Merchant Center → Products
```

### Authentication Flow:
1. App uses API key in request headers
2. Google validates API key
3. Returns products from your merchant center (ID: 5623677150)

## Alternative: Use JWT (Advanced)

If you prefer to use your existing service account JSON file, we'd need to:
1. Install crypto libraries for JWT signing
2. Implement RSA-SHA256 signing in React Native
3. Handle token refresh logic

**Recommendation**: Start with API key approach - it's simpler and works perfectly.

## Verification Steps

Once you add the API key:

1. **Check Provider Status**:
   ```typescript
   const providers = fashionSearch.getAvailableProviders();
   console.log('Available:', providers); // Should include 'google_shopping'
   ```

2. **Test Search**:
   ```typescript
   const results = await fashionSearch.searchFashion('dress', 'google_shopping');
   console.log('Google Shopping results:', results);
   ```

3. **Compare Providers**:
   ```typescript
   const comparison = await fashionSearch.compareProviders('red dress');
   console.log('Brave vs Google Shopping:', comparison);
   ```

## Expected Results

✅ **With API Key**: Real product data from your merchant catalog
✅ **Fallback**: If Google Shopping fails, automatically uses Brave Search
✅ **Debug Info**: Clear error messages if something's wrong

## Next Steps

1. Get the API key from Google Cloud Console
2. Add it to your `.env` file
3. Test with the SearchProviderTest component
4. Compare Brave Search vs Google Shopping results
5. Choose your preferred default provider

Your Google Shopping integration will then be fully functional! 🎉