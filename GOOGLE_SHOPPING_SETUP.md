# Google Shopping API Setup for React Native

## Issue Resolved
The original Google Shopping implementation used Node.js libraries (`google-auth-library`, `googleapis`) which are not compatible with React Native. This has been fixed to use a fetch-based approach with API keys.

## Updated Setup Steps

### 1. Google Cloud Console
1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Select your project: `colors-of-life-shopping`
3. Navigate to "APIs & Services" > "Credentials"
4. Click "Create Credentials" > "API Key"
5. Copy the API key

### 2. Restrict the API Key (Recommended)
1. Click on your API key to edit it
2. Under "API restrictions", select "Restrict key"
3. Choose "Content API for Shopping"
4. Save the changes

### 3. Update Environment Variables
Replace your current Google Shopping environment variables with:

```bash
# Remove these (no longer needed):
# GOOGLE_APPLICATION_CREDENTIALS=./colors-of-life-shopping-5ce8234f16a3.json
# GOOGLE_CLOUD_PROJECT_ID=colors-of-life-shopping

# Add this instead:
EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY=your_api_key_here

# Keep these:
GOOGLE_MERCHANT_ID=5623677150
EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED=true
```

### 4. Verify Merchant Center Setup
1. Go to [Google Merchant Center](https://merchants.google.com)
2. Ensure your account is verified and approved
3. Make sure you have products in your catalog
4. Verify the merchant ID matches: `5623677150`

## Testing

Use the `SearchProviderTest` component to test both providers:

```typescript
import SearchProviderTest from './src/components/debug/SearchProviderTest';

// The component will show:
// - Available providers (Brave, Google Shopping)
// - Provider switching
// - Search results comparison
// - Error handling
```

## API Differences

### Before (Service Account):
- Used server-side authentication
- Required service account JSON file
- Not compatible with React Native

### After (API Key):
- Uses client-side API key
- React Native compatible
- Simpler setup
- Same functionality

## Fallback Behavior

If Google Shopping API is not configured or fails:
1. Shows clear error messages
2. Falls back to Brave Search automatically
3. Provides mock data for testing

## Next Steps

1. Get your API key from Google Cloud Console
2. Update your `.env` file
3. Test using the SearchProviderTest component
4. Compare results between Brave and Google Shopping
5. Choose your preferred default provider

The implementation now works seamlessly in React Native while maintaining all the dual search functionality!