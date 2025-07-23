# Fashion Search Providers

This document explains the dual search system implemented for the Colors of Life app, which allows switching between Brave Search and Google Shopping APIs.

## Overview

The app now supports multiple search providers:
- **Brave Search**: Web and image search with price extraction and brand detection
- **Google Shopping**: Product catalog search with real inventory and merchant verification

## Quick Start

```typescript
import { fashionSearch } from './src/services/basicFashionSearch';

// Basic search (uses default provider)
const results = await fashionSearch.searchFashion('red dress');

// Search with specific provider
const braveResults = await fashionSearch.searchFashion('red dress', 'brave');
const googleResults = await fashionSearch.searchFashion('red dress', 'google_shopping');

// Compare providers
const comparison = await fashionSearch.compareProviders('red dress');
```

## Available Providers

### Brave Search
- **Type**: `'brave'`
- **Description**: Web and image search powered by Brave Search API
- **Features**: Web Search, Image Search, Combined Search, Price Extraction
- **Requires**: `EXPO_PUBLIC_BRAVE_API_KEY` environment variable

### Google Shopping
- **Type**: `'google_shopping'`
- **Description**: Product search using Google Shopping Content API
- **Features**: Product Catalog, Real Inventory, Merchant Verified, Price Tracking
- **Requires**: 
  - `GOOGLE_APPLICATION_CREDENTIALS` (path to service account JSON)
  - `GOOGLE_MERCHANT_ID` (your merchant center ID)
  - `EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED=true`

## Environment Setup

### Brave Search API
1. Get API key from [Brave Search API](https://brave.com/search/api/)
2. Add to `.env`:
   ```
   EXPO_PUBLIC_BRAVE_API_KEY=your_brave_api_key_here
   ```

### Google Shopping API
1. Create Google Cloud project
2. Enable Content API for Shopping
3. Create API key (not service account for React Native compatibility)
4. Set up Google Merchant Center account
5. Add to `.env`:
   ```
   EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY=your_api_key_here
   GOOGLE_MERCHANT_ID=your_merchant_id
   EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED=true
   ```

## API Methods

### Main Search Methods

```typescript
// Default search (provider-agnostic)
searchFashion(query: string, provider?: SearchProviderType): Promise<SearchResponse>

// Specific search types
searchFashionWeb(query: string, provider?: SearchProviderType): Promise<SearchResponse>
searchFashionImages(query: string, provider?: SearchProviderType): Promise<SearchResponse>
searchFashionCombined(query: string, provider?: SearchProviderType): Promise<SearchResponse>
```

### Provider Management

```typescript
// Get available providers
getAvailableProviders(): SearchProviderType[]

// Get provider information
getProviderInfo(type: SearchProviderType): SearchProviderMetadata

// Set default provider
setDefaultProvider(provider: SearchProviderType): void

// Compare multiple providers
compareProviders(query: string): Promise<ComparisonResult>
```

## Response Format

All search methods return a `SearchResponse` object:

```typescript
interface SearchResponse {
  success: boolean;
  results: FashionSearchResult[];
  total: number;
  message?: string;
  searchType?: 'web' | 'image' | 'combined';
  metadata?: {
    searchTime?: number;
    sources?: string[];
    totalResults?: number;
    provider?: string;  // Provider name used
  };
}
```

## Testing

Use the debug component to test search providers:

```typescript
import SearchProviderTest from './src/components/debug/SearchProviderTest';

// Add to your debug screen or navigation
<SearchProviderTest />
```

## Error Handling

The system includes automatic fallback:
1. If the selected provider fails, it attempts to use Brave Search as fallback
2. If both fail, returns an error response with details
3. Missing API keys trigger fallback to mock data with clear messages

## Performance Considerations

- Google Shopping API has quotas and rate limits
- Brave Search requires API key for full functionality
- Provider comparison runs searches in parallel for speed
- Results are filtered for fashion relevance (configurable threshold)

## Future Enhancements

- [ ] Add more search providers (Amazon, eBay, etc.)
- [ ] Implement caching for frequently searched terms
- [ ] Add search analytics and quality metrics
- [ ] Support for localized search (different regions/currencies)
- [ ] Smart provider selection based on query type