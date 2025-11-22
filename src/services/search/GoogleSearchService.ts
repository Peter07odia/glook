// Consolidated Google Custom Search Service
// Unified implementation for mobile and web platforms
// Combines features from all previous versions with clean architecture
// Now supports Brave Search as alternative provider via feature flags

import AsyncStorage from '@react-native-async-storage/async-storage';
import { braveSearchService } from './BraveSearchService';
import { AIServiceConfig } from '../ai/base/ServiceConfig';

// ===== INTERFACES =====
export interface SearchResult {
  id: string;
  title: string;
  brand: string;
  price?: string;
  image?: string;
  url: string;
  description?: string;
  siteName?: string;
  isCollection?: boolean;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
  totalResults: number;
  hasMore: boolean;
  nextStartIndex?: number;
  currentStartIndex: number;
  stats?: {
    totalTime?: number;
    productsDetected?: number;
    scraped?: number;
  };
  aiInterventionRequired?: boolean;
}

export interface SearchOptions {
  limit?: number;
  startIndex?: number;
  enableFirecrawl?: boolean;
  cacheEnabled?: boolean;
  includePricing?: boolean;
}

// ===== STORAGE ADAPTERS =====
interface StorageAdapter {
  getItem<T>(key: string, defaultValue?: T): Promise<T>;
  setItem<T>(key: string, value: T): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<string[]>;
}

class AsyncStorageAdapter implements StorageAdapter {
  async getItem<T>(key: string, defaultValue?: T): Promise<T> {
    try {
      const data = await AsyncStorage.getItem(key);
      return data ? JSON.parse(data) : defaultValue;
    } catch {
      return defaultValue as T;
    }
  }

  async setItem<T>(key: string, value: T): Promise<void> {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn(`Failed to save to storage: ${error}`);
    }
  }

  async removeItem(key: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(key);
    } catch (error) {
      console.warn(`Failed to remove from storage: ${error}`);
    }
  }

  async getAllKeys(): Promise<string[]> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      return [...keys]; // Convert readonly array to mutable array
    } catch {
      return [];
    }
  }
}

// WebStorageAdapter removed - not compatible with React Native
// This service should only be used with AsyncStorage (mobile platform)

// ===== MAIN SERVICE =====
export class GoogleSearchService {
  private readonly apiKey: string;
  private readonly searchEngineId: string;
  private readonly baseUrl = 'https://www.googleapis.com/customsearch/v1';
  private readonly cachePrefix = 'google_search_unified_';
  private readonly cacheExpiry = 1 * 60 * 60 * 1000; // 1 hour

  // Firecrawl enhancement
  private readonly firecrawlApiKey: string;
  private readonly firecrawlEnabled: boolean;
  private readonly firecrawlBaseUrl = 'https://api.firecrawl.dev/v2';

  // Search provider configuration (Google or Brave)
  private readonly searchProvider: 'google' | 'brave';
  private readonly braveSearchEnabled: boolean;

  // Mobile-only - always use AsyncStorage
  private readonly storage: StorageAdapter;

  constructor() {
    // Always use AsyncStorage for React Native
    this.storage = new AsyncStorageAdapter();

    // API configuration
    this.apiKey = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY || '';
    this.searchEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || '';

    // Firecrawl configuration
    this.firecrawlEnabled = process.env.EXPO_PUBLIC_ENABLE_FIRECRAWL_ENHANCEMENT === 'true';
    this.firecrawlApiKey = this.normalizeFirecrawlKey(process.env.EXPO_PUBLIC_FIRECRAWL_API_KEY || '');

    // Search provider configuration (feature flag controlled)
    this.braveSearchEnabled = AIServiceConfig.FEATURE_FLAGS.ENABLE_BRAVE_SEARCH;
    this.searchProvider = AIServiceConfig.FEATURE_FLAGS.SEARCH_PROVIDER as 'google' | 'brave';

    console.log('🔧 GoogleSearchService initialized for MOBILE (React Native)');
    console.log(`🔧 Firecrawl enhancement: ${this.firecrawlEnabled ? 'ENABLED' : 'DISABLED'}`);
    console.log(`🔍 Search provider: ${this.searchProvider.toUpperCase()} (Brave enabled: ${this.braveSearchEnabled})`);

    // Initialize cache cleanup
    this.clearOldCache();
  }

  /**
   * Main search method with unified interface
   */
  async search(query: string, startIndex: number = 1, limit: number = 10, options?: SearchOptions): Promise<SearchResponse> {
    const startTime = Date.now();

    try {
      // Check AsyncStorage for user preference override (from settings toggle)
      const userPreference = await this.getSearchProviderOverride();
      console.log(`🔧 Toggle state: ${userPreference || 'none'} | Feature flag: Brave=${this.braveSearchEnabled}`);

      // User preference ALWAYS overrides feature flags - this is the whole point of the toggle!
      // Only check feature flags if user hasn't set a preference
      const useBrave = userPreference
        ? userPreference === 'brave'  // User explicitly chose Brave
        : (this.searchProvider === 'brave' && this.braveSearchEnabled); // Feature flag defaults

      // Route to Brave Search if enabled (either by user toggle or feature flags)
      if (useBrave) {
        console.log(`🔍 Routing to Brave Search for: ${query} ${userPreference ? '(user preference)' : '(feature flag)'}`);
        return await braveSearchService.search(query, startIndex, limit, options);
      }

      // Default: Use Google Search (existing implementation)
      console.log(`🔍 Using Google Search for: ${query} ${userPreference === 'google' ? '(user preference)' : '(default)'}`);

      // Check cache first (if enabled)
      if (options?.cacheEnabled !== false) {
        const cachedResult = await this.getCachedResult(query, startIndex, limit);
        if (cachedResult) {
          console.log(`📦 Cache hit for query: ${query}`);
          return cachedResult;
        }
      }

      // Perform search
      const searchResults = await this.performGoogleSearch(query, startIndex, limit);

      const response: SearchResponse = {
        ...searchResults,
        stats: {
          totalTime: Date.now() - startTime,
          productsDetected: searchResults.results.length,
          scraped: 0
        }
      };

      // Cache result (if enabled)
      if (options?.cacheEnabled !== false) {
        await this.cacheResult(query, startIndex, limit, response);
      }

      return response;
    } catch (error) {
      console.error('❌ Search failed:', error);
      throw error;
    }
  }

  /**
   * Load more results for pagination
   */
  async loadMoreResults(query: string, startIndex: number, limit: number = 10, options?: SearchOptions): Promise<SearchResponse> {
    return this.search(query, startIndex, limit, options);
  }

  /**
   * Convenience helper to return only product results for fashion queries.
   * Mirrors the legacy `searchFashionItems` API used across the app.
   */
  async searchFashionItems(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const startIndex = options?.startIndex ?? 1;
    const limit = options?.limit ?? 6;

    try {
      const response = await this.search(query, startIndex, limit, options);
      return response.results;
    } catch (error) {
      console.error('searchFashionItems failed', { query, error });
      return [];
    }
  }

  /**
   * Check if service is properly configured
   */
  isConfigured(): boolean {
    return !!(this.apiKey && this.searchEngineId);
  }

  /**
   * Get platform information
   */
  getPlatformInfo() {
    return {
      platform: 'mobile',
      firecrawlEnabled: this.firecrawlEnabled,
      cacheEnabled: true,
      configured: this.isConfigured()
    };
  }

  // ===== PRIVATE METHODS =====

  private async performGoogleSearch(query: string, startIndex: number, limit: number): Promise<SearchResponse> {
    if (!this.isConfigured()) {
      throw new Error('Google Custom Search not configured. Missing API key or Search Engine ID.');
    }

    // Additional validation for placeholder values
    if (this.apiKey.includes('XXXXX') || this.apiKey.includes('your_google_shopping_api_key_here')) {
      throw new Error('Google API key appears to be a placeholder. Please check your environment configuration.');
    }

    const url = new URL(this.baseUrl);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('cx', this.searchEngineId);
    url.searchParams.set('q', query);
    url.searchParams.set('start', startIndex.toString());
    url.searchParams.set('num', Math.min(limit, 10).toString());
    url.searchParams.set('safe', 'active');
    url.searchParams.set(
      'fields',
      'items(title,link,snippet,displayLink,pagemap/cse_image,pagemap/metatags,pagemap/product,pagemap/offer,pagemap/aggregateoffer,pagemap/aggregaterating),searchInformation(totalResults)'
    );

    const response = await fetch(url.toString());

    if (!response.ok) {
      throw new Error(`Google API error: ${response.status} ${response.statusText}`);
    }

      const data = await response.json();

      return {
        query,
        results: this.processGoogleResults(data.items || [], startIndex),
        totalResults: parseInt(data.searchInformation?.totalResults || '0'),
        hasMore: startIndex + limit < parseInt(data.searchInformation?.totalResults || '0'),
        nextStartIndex: startIndex + limit,
        currentStartIndex: startIndex
      };
  }

  private processGoogleResults(items: any[], startIndex: number): SearchResult[] {
    const productResults: SearchResult[] = [];
    const categoryFallbacks: SearchResult[] = [];

    (items || []).forEach((item, index) => {
      const pagemap = item?.pagemap ?? {};
      const metatags = Array.isArray(pagemap.metatags) ? pagemap.metatags[0] ?? {} : {};
      const product = Array.isArray(pagemap.product) ? pagemap.product[0] : pagemap.product;
      const offer = Array.isArray(pagemap.offer) ? pagemap.offer[0] : pagemap.offer;
      const aggregateOffer = Array.isArray(pagemap.aggregateoffer) ? pagemap.aggregateoffer[0] : pagemap.aggregateoffer;
      const structuredOffer = offer || aggregateOffer;
      const url = item?.link || '';
      const title = item?.title || '';
      const snippet = item?.snippet || '';

      const isProductType =
        typeof metatags['og:type'] === 'string' && metatags['og:type'].toLowerCase().includes('product');
      const hasProductSignals = Boolean(product || structuredOffer || isProductType);
      const looksLikeCategory = this.isLikelyCategoryUrl(url, title);
      const productKeys = product ? Object.keys(product) : [];
      const offerKeys = structuredOffer ? Object.keys(structuredOffer) : [];

      const brand = this.extractBrand({
        title,
        snippet,
        product,
        metatags
      });

      const price = this.extractPrice({
        title,
        snippet,
        offer: structuredOffer,
        metatags
      });

      const image = this.extractImage({
        pagemap,
        product,
        metatags
      });

      const resultId = this.buildStableId(url, startIndex + index);
      const baseResult: SearchResult = {
        id: resultId,
        title: this.cleanTitle(title),
        brand,
        price,
        image,
        url,
        description: snippet,
        siteName: this.extractSiteName(url)
      };

      if (!hasProductSignals) {
        console.log('ℹ️ Missing product signals', {
          index: startIndex + index,
          title: baseResult.title,
          url,
          pagemapKeys: Object.keys(pagemap),
          productKeys,
          offerKeys,
          ogType: metatags?.['og:type']
        });
      }

      if (!hasProductSignals && looksLikeCategory) {
        categoryFallbacks.push({ ...baseResult, isCollection: true });
        console.log('⚠️ Category result captured for fallback', {
          index: startIndex + index,
          id: resultId,
          title: baseResult.title,
          url,
          hasProductSignals,
          looksLikeCategory
        });
        return;
      }

      productResults.push(baseResult);
      console.log('✅ Processed Google result', {
        index: startIndex + index,
        id: resultId,
        title: this.cleanTitle(title),
        url,
        brand,
        price,
        hasProductSignals,
        imageAvailable: !!image
      });
    });

    if (productResults.length === 0 && categoryFallbacks.length > 0) {
      console.log('⚠️ Falling back to category results due to lack of product matches', {
        fallbackCount: categoryFallbacks.length
      });
      return categoryFallbacks;
    }

    return productResults;
  }


  // ===== CACHE METHODS =====

  private async getCachedResult(query: string, startIndex: number, limit: number): Promise<SearchResponse | null> {
    const cacheKey = this.getCacheKey(query, startIndex, limit);
    const cached = await this.storage.getItem<{ timestamp: number; data: SearchResponse }>(cacheKey);

    if (cached) {
      const isExpired = Date.now() - cached.timestamp > this.cacheExpiry;
      const isEmpty = !cached.data?.results || cached.data.results.length === 0;

      if (isExpired || isEmpty) {
        console.log('🗑️ Cache entry invalidated', { cacheKey, isExpired, isEmpty });
        await this.storage.removeItem(cacheKey);
        return null;
      }

      return cached.data;
    }

    return null;
  }

  private async cacheResult(query: string, startIndex: number, limit: number, result: SearchResponse): Promise<void> {
    if (!result.results || result.results.length === 0) {
      console.log('🚫 Skipping cache for empty result set', { query, startIndex, limit });
      return;
    }

    const cacheKey = this.getCacheKey(query, startIndex, limit);
    await this.storage.setItem(cacheKey, {
      timestamp: Date.now(),
      data: result
    });
  }

  private async clearOldCache(): Promise<void> {
    try {
      const allKeys = await this.storage.getAllKeys();
      const cacheKeys = allKeys.filter(key => key.startsWith(this.cachePrefix));

      for (const key of cacheKeys) {
        const cached = await this.storage.getItem<{ timestamp: number }>(key);
        if (!cached || Date.now() - cached.timestamp > this.cacheExpiry) {
          await this.storage.removeItem(key);
        }
      }
    } catch (error) {
      console.warn('Failed to clear old cache:', error);
    }
  }

  private getCacheKey(query: string, startIndex: number, limit: number): string {
    return `${this.cachePrefix}${query}_${startIndex}_${limit}`;
  }

  // ===== UTILITY METHODS =====

  /**
   * Check AsyncStorage for user's search provider preference override
   * This allows the settings toggle to work without editing .env files
   */
  private async getSearchProviderOverride(): Promise<'google' | 'brave' | null> {
    try {
      const STORAGE_KEY = '@search_provider_override';
      // Use AsyncStorage directly to avoid double-parsing
      const saved = await AsyncStorage.getItem(STORAGE_KEY);

      if (!saved) return null;

      const preference = JSON.parse(saved) as { provider: 'google' | 'brave'; enabled: boolean };
      return preference.enabled ? preference.provider : null;
    } catch (error) {
      console.warn('Error reading search provider override:', error);
      return null;
    }
  }

  private normalizeFirecrawlKey(key: string): string {
    return key?.startsWith('fc-') ? key : key;
  }

  private extractBrand({
    title,
    snippet,
    product,
    metatags
  }: {
    title: string;
    snippet: string;
    product?: Record<string, any>;
    metatags?: Record<string, any>;
  }): string {
    const structuredCandidates = [
      product?.brand,
      product?.Brand,
      product?.manufacturer,
      product?.producer,
      metatags?.['product:brand'],
      metatags?.['og:brand'],
      typeof product?.['brand'] === 'object' ? product?.['brand']?.name : undefined
    ];

    for (const candidate of structuredCandidates) {
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return candidate.trim();
      }
    }

    const text = `${title} ${snippet}`.toLowerCase();
    const brandIndicators = [' by ', ' from ', ' brand:', ' - '];

    for (const indicator of brandIndicators) {
      const idx = text.indexOf(indicator);
      if (idx !== -1) {
        const after = text.substring(idx + indicator.length);
        const brandToken = after.split(/[\s\-\|,\.]/)[0];
        if (brandToken && brandToken.length > 2) {
          return brandToken.charAt(0).toUpperCase() + brandToken.slice(1);
        }
      }
    }

    return 'Unknown';
  }

  private extractPrice({
    title,
    snippet,
    offer,
    metatags
  }: {
    title: string;
    snippet: string;
    offer?: Record<string, any>;
    metatags?: Record<string, any>;
  }): string | undefined {
    const structuredCandidates = [
      this.formatStructuredPrice(offer?.price, offer?.pricecurrency || offer?.priceCurrency),
      this.formatStructuredPrice(
        metatags?.['product:price:amount'],
        metatags?.['product:price:currency']
      ),
      this.formatStructuredPrice(metatags?.['og:price:amount'], metatags?.['og:price:currency']),
      this.formatStructuredPrice(metatags?.['twitter:data1'], metatags?.['twitter:label1'])
    ];

    for (const candidate of structuredCandidates) {
      if (candidate) {
        return candidate;
      }
    }

    const text = `${title} ${snippet}`;
    const pricePattern =
      /\$[\d,]+(?:\.\d{2})?|\$\d+(?:\.\d{2})?|USD?\s*[\d,]+(?:\.\d{2})?|£[\d,]+(?:\.\d{2})?|€[\d,]+(?:\.\d{2})?/i;
    const match = text.match(pricePattern);
    return match ? match[0] : undefined;
  }

  private extractImage({
    pagemap,
    product,
    metatags
  }: {
    pagemap: Record<string, any>;
    product?: Record<string, any>;
    metatags?: Record<string, any>;
  }): string | undefined {
    const imageCandidates = [
      this.unwrapFirst(product?.image),
      this.unwrapFirst(product?.imageurl || product?.imageUrl),
      pagemap?.cse_image?.[0]?.src,
      metatags?.['og:image'],
      metatags?.['twitter:image'],
      metatags?.image
    ];

    for (const candidate of imageCandidates) {
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return candidate;
      }
    }

    return undefined;
  }

  private unwrapFirst(value: any): string | undefined {
    if (!value) return undefined;
    if (Array.isArray(value)) {
      return value.length > 0 ? `${value[0]}` : undefined;
    }
    return `${value}`;
  }

  private formatStructuredPrice(
    amount?: string | number,
    currency?: string
  ): string | undefined {
    if (amount === undefined || amount === null || amount === '') {
      return undefined;
    }

    const normalizedAmount =
      typeof amount === 'number' ? amount.toFixed(2) : `${amount}`.trim();
    if (!normalizedAmount) {
      return undefined;
    }

    const normalizedCurrency = currency ? `${currency}`.trim().toUpperCase() : '';

    if (normalizedCurrency === 'USD' || normalizedCurrency === '$' || normalizedCurrency === 'US$') {
      return normalizedAmount.startsWith('$') ? normalizedAmount : `$${normalizedAmount}`;
    }

    if (normalizedCurrency && !normalizedAmount.startsWith(normalizedCurrency)) {
      return `${normalizedCurrency} ${normalizedAmount}`;
    }

    return normalizedAmount;
  }

  private isLikelyCategoryUrl(url: string, title: string): boolean {
    const listingPatterns = [
      /\/browse\//i,
      /\/category\//i,
      /\/collections?\//i,
      /\/search\//i,
      /\/c\//i,
      /filter=/i,
      /sort=/i
    ];

    if (listingPatterns.some((pattern) => pattern.test(url))) {
      return true;
    }

    const titleLower = title.toLowerCase();
    const listingKeywords = ['for women', 'for men', 'collection', 'dresses', 'shop', 'sale'];
    return listingKeywords.some((keyword) => titleLower.includes(keyword));
  }

  private buildStableId(url: string, fallbackIndex: number): string {
    const seed = url || `result-${fallbackIndex}`;
    let hash = 0;

    for (let i = 0; i < seed.length; i += 1) {
      hash = (hash << 5) - hash + seed.charCodeAt(i);
      hash |= 0;
    }

    return `google_${Math.abs(hash)}`;
  }

  private cleanTitle(title: string): string {
    // Remove common suffixes and clean up
    return title
      .replace(/\s*[-|]\s*Amazon\.com$/, '')
      .replace(/\s*[-|]\s*eBay$/, '')
      .replace(/\s*[-|]\s*Walmart\.com$/, '')
      .replace(/\s*[-|]\s*Target$/, '')
      .trim();
  }

  private extractSiteName(url: string): string {
    try {
      const domain = new URL(url).hostname;
      return domain.replace(/^www\./, '');
    } catch {
      return 'Unknown';
    }
  }
}

// ===== FACTORY FUNCTION =====
export const createGoogleSearchService = (): GoogleSearchService => {
  return new GoogleSearchService();
};

// ===== DEFAULT INSTANCE =====
export const googleSearchService = createGoogleSearchService();
