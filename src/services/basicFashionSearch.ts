export interface FashionSearchResult {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  image?: string;
  url?: string;
  description?: string;
  source: 'web' | 'image';
  discount?: number;
  isVideo?: boolean;
  relevanceScore?: number;
  // Emma's AI advice for this specific product
  aiAdvice?: string;
  // Enrichment fields
  enriched?: boolean;
  enrichedData?: {
    images: string[];
    variants?: Array<{
      id?: string;
      name: string;
      price?: string;
      image?: string;
      attributes: Record<string, string>;
      availability?: string;
    }>;
    features?: string[];
    specifications?: Record<string, string>;
    rating?: number;
    reviewCount?: number;
    availability?: string;
    sizes?: string[];
    colors?: string[];
    scrapedAt?: string;
  };
  urlAnalysis?: {
    isProduct: boolean;
    confidence: number;
    siteName?: string;
  };
  scrapingStatus?: 'pending' | 'success' | 'failed' | 'skipped';
  metadata?: {
    searchStage?: number;
    provider?: string;
    [key: string]: any;
  };
}

export interface SearchResponse {
  success: boolean;
  results: FashionSearchResult[];
  total: number;
  message?: string;
  searchType?: 'web' | 'image' | 'combined';
  metadata?: {
    searchTime?: number;
    sources?: string[];
    totalResults?: number;
    provider?: string;
  };
}

import { 
  SearchProvider, 
  SearchProviderType, 
  SEARCH_PROVIDERS,
  BraveSearchProvider,
  GoogleShoppingProvider 
} from './searchProviders';

class FashionSearchService {
  private providers: Map<SearchProviderType, SearchProvider>;
  private defaultProvider: SearchProviderType = 'brave';

  constructor() {
    this.providers = new Map();
    this.initializeProviders();
  }

  private initializeProviders(): void {
    // Initialize Brave Search provider
    this.providers.set('brave', new BraveSearchProvider());
    
    // Initialize Google Shopping provider
    this.providers.set('google_shopping', new GoogleShoppingProvider());
    
    console.log('🔧 Fashion Search Service initialized with providers:', Array.from(this.providers.keys()));
  }

  getAvailableProviders(): SearchProviderType[] {
    const available = Array.from(this.providers.keys()).filter(type => SEARCH_PROVIDERS[type].isEnabled);
    console.log('🔍 Available Providers Check:');
    console.log('All providers:', Array.from(this.providers.keys()));
    console.log('Provider statuses:', Array.from(this.providers.keys()).map(type => ({
      type,
      enabled: SEARCH_PROVIDERS[type].isEnabled
    })));
    console.log('Available providers:', available);
    return available;
  }

  getProviderInfo(type: SearchProviderType) {
    return SEARCH_PROVIDERS[type];
  }

  setDefaultProvider(provider: SearchProviderType): void {
    if (this.providers.has(provider) && SEARCH_PROVIDERS[provider].isEnabled) {
      this.defaultProvider = provider;
      console.log('✅ Default search provider set to:', SEARCH_PROVIDERS[provider].name);
    } else {
      console.warn('⚠️ Provider not available:', provider);
    }
  }

  private getProvider(type?: SearchProviderType): SearchProvider {
    const providerType = type || this.defaultProvider;
    const provider = this.providers.get(providerType);
    
    if (!provider) {
      console.warn(`⚠️ Provider ${providerType} not found, falling back to ${this.defaultProvider}`);
      return this.providers.get(this.defaultProvider)!;
    }
    
    return provider;
  }

  // Search methods with provider selection
  async searchFashion(query: string, provider?: SearchProviderType): Promise<SearchResponse> {
    const searchProvider = this.getProvider(provider);
    console.log(`🔍 Searching fashion with ${searchProvider.name} (type: ${searchProvider.type}):`, query);
    console.log(`🎯 Provider requested: ${provider || 'default'}, Selected: ${searchProvider.type}`);
    
    try {
      const response = await searchProvider.searchFashion(query);
      
      // Add provider metadata
      return {
        ...response,
        metadata: {
          ...response.metadata,
          provider: searchProvider.name,
        },
      };
    } catch (error) {
      console.error(`❌ Search failed with ${searchProvider.name}:`, error);
      
      // If the current provider fails, try fallback with Brave if available
      if (provider !== 'brave' && this.providers.has('brave') && SEARCH_PROVIDERS.brave.isEnabled) {
        console.log('🔄 Falling back to Brave Search');
        return this.searchFashion(query, 'brave');
      }
      
      // Return error response
      return {
        success: false,
        results: [],
        total: 0,
        message: `Search failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        metadata: {
          provider: searchProvider.name,
          searchTime: 0,
          sources: [],
          totalResults: 0,
        },
      };
    }
  }

  async searchFashionWeb(query: string, provider?: SearchProviderType): Promise<SearchResponse> {
    const searchProvider = this.getProvider(provider);
    
    if (searchProvider.searchFashionWeb) {
      console.log(`🌐 Web search with ${searchProvider.name}:`, query);
      const response = await searchProvider.searchFashionWeb(query);
      
      return {
        ...response,
        metadata: {
          ...response.metadata,
          provider: searchProvider.name,
        },
      };
    } else {
      // Fallback to main search method
      const response = await this.searchFashion(query, provider);
      return {
        ...response,
        searchType: 'web',
      };
    }
  }

  async searchFashionImages(query: string, provider?: SearchProviderType): Promise<SearchResponse> {
    const searchProvider = this.getProvider(provider);
    
    if (searchProvider.searchFashionImages) {
      console.log(`📸 Image search with ${searchProvider.name}:`, query);
      const response = await searchProvider.searchFashionImages(query);
      
      return {
        ...response,
        metadata: {
          ...response.metadata,
          provider: searchProvider.name,
        },
      };
    } else {
      // Fallback to main search method and filter for images
      const response = await this.searchFashion(query, provider);
      const imageResults = response.results.filter(item => item.image);
      
      return {
        ...response,
        results: imageResults,
        total: imageResults.length,
        searchType: 'image',
        metadata: {
          ...response.metadata,
          totalResults: imageResults.length,
        },
      };
    }
  }

  async searchFashionCombined(query: string, provider?: SearchProviderType): Promise<SearchResponse> {
    const searchProvider = this.getProvider(provider);
    
    if (searchProvider.searchFashionCombined) {
      console.log(`🔍📸 Combined search with ${searchProvider.name}:`, query);
      const response = await searchProvider.searchFashionCombined(query);
      
      return {
        ...response,
        metadata: {
          ...response.metadata,
          provider: searchProvider.name,
        },
      };
    } else {
      // Fallback to main search method
      const response = await this.searchFashion(query, provider);
      return {
        ...response,
        searchType: 'combined',
      };
    }
  }

  // Compare results from multiple providers
  async compareProviders(query: string): Promise<{
    providers: Array<{
      name: string;
      type: SearchProviderType;
      response: SearchResponse;
    }>;
  }> {
    const availableProviders = this.getAvailableProviders();
    const results = await Promise.allSettled(
      availableProviders.map(async (providerType) => {
        const provider = this.getProvider(providerType);
        const response = await this.searchFashion(query, providerType);
        return {
          name: provider.name,
          type: providerType,
          response,
        };
      })
    );

    return {
      providers: results
        .filter((result): result is PromiseFulfilledResult<any> => result.status === 'fulfilled')
        .map(result => result.value),
    };
  }

}

// Create and export the service instance
export const fashionSearch = new FashionSearchService();

// Keep the old export name for backward compatibility
export const basicFashionSearch = fashionSearch;