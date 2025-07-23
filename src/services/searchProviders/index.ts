import { FashionSearchResult, SearchResponse } from '../basicFashionSearch';

export type SearchProviderType = 'brave' | 'google_shopping';

export interface SearchProvider {
  readonly name: string;
  readonly type: SearchProviderType;
  
  searchFashion(query: string): Promise<SearchResponse>;
  searchFashionWeb?(query: string): Promise<SearchResponse>;
  searchFashionImages?(query: string): Promise<SearchResponse>;
  searchFashionCombined?(query: string): Promise<SearchResponse>;
}

export interface SearchProviderMetadata {
  name: string;
  type: SearchProviderType;
  description: string;
  features: string[];
  isEnabled: boolean;
  requiresAuth: boolean;
}

// Debug environment variables
const googleShoppingEnabled = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED;
const googleApiKey = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY;
const googleSearchEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID;

console.log('🔧 Provider Initialization Debug:');
console.log('EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED:', googleShoppingEnabled);
console.log('EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY:', googleApiKey ? 'SET' : 'MISSING');
console.log('EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID:', googleSearchEngineId ? 'SET' : 'MISSING');

const isGoogleShoppingEnabled = Boolean(googleShoppingEnabled && googleApiKey && googleSearchEngineId);
console.log('🎯 Google Shopping Provider Enabled:', isGoogleShoppingEnabled);

export const SEARCH_PROVIDERS: Record<SearchProviderType, SearchProviderMetadata> = {
  brave: {
    name: 'Brave Search',
    type: 'brave',
    description: 'Web and image search powered by Brave Search API',
    features: ['Web Search', 'Image Search', 'Combined Search', 'Price Extraction'],
    isEnabled: true,
    requiresAuth: true, // Requires API key
  },
  google_shopping: {
    name: 'Google Shopping',
    type: 'google_shopping',
    description: 'Public product search across all major shopping sites',
    features: ['Public Products', 'Major Retailers', 'Real Shopping Links', 'Rich Product Data'],
    isEnabled: isGoogleShoppingEnabled,
    requiresAuth: true, // Requires API key and search engine ID
  },
};

export * from './braveProvider';
export * from './googleProvider';