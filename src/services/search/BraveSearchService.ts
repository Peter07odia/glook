/**
 * BraveSearchService.ts
 * Brave Image Search API integration for fashion item discovery
 *
 * Provides drop-in replacement for Google Custom Search with focus on image results
 * Maps Brave's response format to match existing SearchResponse interface
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { SearchResult, SearchResponse } from './GoogleSearchService';

interface BraveImageResult {
  type: string;
  title: string;
  url: string;
  source: string;
  page_fetched: string;
  thumbnail: {
    src: string;
    width: number;
    height: number;
  };
  properties: {
    url: string;
    placeholder?: string;
    width: number;
    height: number;
  };
  meta_url: {
    scheme: string;
    netloc: string;
    hostname: string;
    favicon: string;
    path: string;
  };
}

interface BraveSearchResponse {
  type: string;
  query: {
    original: string;
    spellcheck_off: boolean;
    show_strict_warning: boolean;
  };
  results: BraveImageResult[];
}

export class BraveSearchService {
  private apiKey: string;
  private baseUrl: string = 'https://api.search.brave.com/res/v1/images/search';
  private cacheEnabled: boolean = true;
  private cacheTTL: number = 3600000; // 1 hour

  constructor() {
    this.apiKey = process.env.EXPO_PUBLIC_BRAVE_API_KEY || '';

    if (!this.apiKey) {
      console.warn('⚠️ Brave API key not found in environment variables');
    }
  }

  /**
   * Main search method - matches GoogleSearchService.search() signature
   */
  async search(
    query: string,
    startIndex: number = 1,
    limit: number = 10,
    options?: { cacheEnabled?: boolean }
  ): Promise<SearchResponse> {
    try {
      const cacheEnabled = options?.cacheEnabled ?? this.cacheEnabled;

      // Check cache first
      if (cacheEnabled) {
        const cached = await this.getCachedResults(query, startIndex, limit);
        if (cached) {
          console.log('✅ Brave Search: Returning cached results');
          return cached;
        }
      }

      // Perform Brave Image Search
      const response = await this.performBraveSearch(query, startIndex, limit);

      // Cache results
      if (cacheEnabled && response.results.length > 0) {
        await this.cacheResults(query, startIndex, limit, response);
      }

      return response;
    } catch (error) {
      console.error('❌ Brave Search error:', error);
      throw error;
    }
  }

  /**
   * Convenience method - matches GoogleSearchService.searchFashionItems()
   */
  async searchFashionItems(
    query: string,
    options?: { cacheEnabled?: boolean; limit?: number }
  ): Promise<SearchResult[]> {
    const limit = options?.limit || 20; // Brave returns 20 images by default
    const response = await this.search(query, 1, limit, options);
    return response.results;
  }

  /**
   * Perform Brave Image Search API call
   */
  private async performBraveSearch(
    query: string,
    startIndex: number,
    limit: number
  ): Promise<SearchResponse> {
    const startTime = Date.now();

    // Build API URL
    const url = new URL(this.baseUrl);
    url.searchParams.set('q', query);
    url.searchParams.set('count', Math.min(limit, 20).toString()); // Max 20 per request
    url.searchParams.set('safesearch', 'off'); // CRITICAL: Must be 'off' or 'strict', not 'moderate'

    console.log('🔍 Brave API Request:', {
      url: url.toString(),
      query,
      count: Math.min(limit, 20),
      hasApiKey: !!this.apiKey,
      apiKeyPrefix: this.apiKey ? this.apiKey.substring(0, 8) + '...' : 'missing'
    });

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip',
          'X-Subscription-Token': this.apiKey,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Brave API HTTP Error:', {
          status: response.status,
          statusText: response.statusText,
          body: errorText
        });
        throw new Error(`Brave API error: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const data: BraveSearchResponse = await response.json();
      const responseTime = Date.now() - startTime;

      // Debug: Log full raw API response to see EXACTLY what Brave returns
      console.log('🔍 Brave API Full Response:', JSON.stringify(data, null, 2).substring(0, 500));

      // Debug: Log parsed response summary
      console.log('🔍 Brave API Response Summary:', {
        query: data.query?.original,
        resultsCount: data.results?.length || 0,
        hasResults: Array.isArray(data.results),
        responseKeys: Object.keys(data),
        firstResultSample: data.results?.[0] ? {
          title: data.results[0].title,
          source: data.results[0].source,
          hasImage: !!data.results[0].properties?.url
        } : 'none'
      });

      // Transform Brave results to SearchResult format
      const results = this.transformResults(data.results || []);

      console.log(`✅ Brave Search: ${results.length} results in ${responseTime}ms`);

      return {
        query,
        results,
        totalResults: results.length,
        hasMore: results.length >= limit,
        currentStartIndex: startIndex,
        nextStartIndex: startIndex + results.length,
        stats: {
          totalTime: responseTime,
          productsDetected: results.length,
        },
      };
    } catch (error) {
      console.error('❌ Brave API call failed:', error);
      throw error;
    }
  }

  /**
   * Transform Brave image results to SearchResult format
   * Maps Brave's structure to match Google Custom Search format
   */
  private transformResults(braveResults: BraveImageResult[]): SearchResult[] {
    return braveResults.map((result) => {
      // Extract brand from title or source
      const brand = this.extractBrand(result.title, result.source);

      // Extract price if available in title
      const price = this.extractPrice(result.title);

      // Generate stable ID
      const id = this.generateStableId(result.properties.url || result.url);

      return {
        id,
        title: result.title,
        brand,
        price,
        image: result.properties.url || result.thumbnail.src, // High-res image URL
        url: result.url, // Product page URL
        description: result.title,
        siteName: result.source,
        isCollection: false,
      };
    });
  }

  /**
   * Extract brand from title or source domain
   */
  private extractBrand(title: string, source: string): string {
    // Common fashion brands
    const knownBrands = [
      'zara', 'h&m', 'hm', 'nike', 'adidas', 'gucci', 'prada', 'levi', 'levis',
      'gap', 'uniqlo', 'forever21', 'mango', 'topshop', 'asos', 'nordstrom',
      'macys', 'target', 'walmart', 'amazon', 'shein', 'fashion nova', 'boohoo'
    ];

    const titleLower = title.toLowerCase();
    const sourceLower = source.toLowerCase();

    // Check title for brand mentions
    for (const brand of knownBrands) {
      if (titleLower.includes(brand)) {
        return this.capitalizeBrand(brand);
      }
    }

    // Check source domain
    for (const brand of knownBrands) {
      if (sourceLower.includes(brand)) {
        return this.capitalizeBrand(brand);
      }
    }

    // Extract from source domain (e.g., "mercari.com" → "Mercari")
    const domainMatch = source.match(/^([^.]+)/);
    if (domainMatch) {
      return this.capitalizeBrand(domainMatch[1]);
    }

    return 'Unknown';
  }

  /**
   * Extract price from title if present
   */
  private extractPrice(title: string): string | undefined {
    // Match patterns like "$19.99", "$19", "19.99", "£20", "€25"
    const pricePatterns = [
      /\$\d+\.?\d*/,           // $19.99, $19
      /\d+\.?\d*\s*(?:USD|usd|dollars?|Dollars?)/,  // 19.99 USD
      /£\d+\.?\d*/,            // £20
      /€\d+\.?\d*/,            // €25
    ];

    for (const pattern of pricePatterns) {
      const match = title.match(pattern);
      if (match) {
        return match[0].replace(/\s*(USD|usd|dollars?|Dollars?)/i, '').trim();
      }
    }

    return undefined;
  }

  /**
   * Capitalize brand name properly
   */
  private capitalizeBrand(brand: string): string {
    const specialCases: { [key: string]: string } = {
      'hm': 'H&M',
      'h&m': 'H&M',
      'levis': "Levi's",
      'levi': "Levi's",
      'forever21': 'Forever 21',
    };

    if (specialCases[brand.toLowerCase()]) {
      return specialCases[brand.toLowerCase()];
    }

    return brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase();
  }

  /**
   * Generate stable ID from URL (matches Google's approach)
   */
  private generateStableId(url: string): string {
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
      const char = url.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return `brave_${Math.abs(hash).toString(36)}`;
  }

  /**
   * Get cached results from AsyncStorage
   */
  private async getCachedResults(
    query: string,
    startIndex: number,
    limit: number
  ): Promise<SearchResponse | null> {
    try {
      const cacheKey = this.getCacheKey(query, startIndex, limit);
      const cached = await AsyncStorage.getItem(cacheKey);

      if (!cached) return null;

      const { data, timestamp } = JSON.parse(cached);
      const age = Date.now() - timestamp;

      // Check if cache is still valid
      if (age > this.cacheTTL) {
        await AsyncStorage.removeItem(cacheKey);
        return null;
      }

      return data;
    } catch (error) {
      console.error('Cache read error:', error);
      return null;
    }
  }

  /**
   * Cache results to AsyncStorage
   */
  private async cacheResults(
    query: string,
    startIndex: number,
    limit: number,
    response: SearchResponse
  ): Promise<void> {
    try {
      const cacheKey = this.getCacheKey(query, startIndex, limit);
      const cacheData = {
        data: response,
        timestamp: Date.now(),
      };
      await AsyncStorage.setItem(cacheKey, JSON.stringify(cacheData));
    } catch (error) {
      console.error('Cache write error:', error);
    }
  }

  /**
   * Generate cache key
   */
  private getCacheKey(query: string, startIndex: number, limit: number): string {
    return `brave_search_${query.toLowerCase().replace(/\s+/g, '_')}_${startIndex}_${limit}`;
  }

  /**
   * Clear cache for specific query or all cache
   */
  async clearCache(query?: string): Promise<void> {
    try {
      if (query) {
        const keys = await AsyncStorage.getAllKeys();
        const cacheKeys = keys.filter(key =>
          key.startsWith('brave_search_') &&
          key.includes(query.toLowerCase().replace(/\s+/g, '_'))
        );
        await AsyncStorage.multiRemove(cacheKeys);
      } else {
        const keys = await AsyncStorage.getAllKeys();
        const cacheKeys = keys.filter(key => key.startsWith('brave_search_'));
        await AsyncStorage.multiRemove(cacheKeys);
      }
    } catch (error) {
      console.error('Cache clear error:', error);
    }
  }
}

// Export singleton instance
export const braveSearchService = new BraveSearchService();
