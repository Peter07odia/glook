// Simple Google Custom Search API Service - V2 (Enhanced Diversity)
// Clean implementation using only Google Custom Search API

import AsyncStorage from '@react-native-async-storage/async-storage';

export interface SearchResult {
  id: string;
  title: string;
  brand: string;
  price?: string;
  image?: string;
  url: string;
  description?: string;
  siteName?: string;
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

export class GoogleCustomSearchServiceV2 {
  private readonly apiKey: string;
  private readonly searchEngineId: string;
  private readonly baseUrl = 'https://www.googleapis.com/customsearch/v1';
  private readonly cachePrefix = 'google_search_v2_';
  private readonly cacheExpiry = 1 * 60 * 60 * 1000; // 1 hour

  constructor() {
    this.apiKey = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY || '';
    this.searchEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || '';
    
    // Clear any old cache on startup to ensure fresh V2 results
    this.clearOldCache();
  }

  /**
   * Clear old cache entries to ensure fresh V2 results
   */
  private async clearOldCache(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const cacheKeys = keys.filter(key => key.startsWith('google_search_'));
      if (cacheKeys.length > 0) {
        await AsyncStorage.multiRemove(cacheKeys);
        console.log(`🧹 Cleared ${cacheKeys.length} old cache entries for V2`);
      }
    } catch (error) {
      console.warn('⚠️ Failed to clear old cache:', error);
    }
  }

  /**
   * Check if the service is properly configured
   */
  isConfigured(): boolean {
    if (!this.apiKey) {
      console.warn('⚠️ Google Custom Search V2 not configured: EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY missing');
      return false;
    }
    
    if (!this.searchEngineId) {
      console.warn('⚠️ Google Custom Search V2 not configured: EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID missing');
      return false;
    }
    
    console.log('✅ Google Custom Search V2 configured');
    return true;
  }

  /**
   * Main search method
   */
  async search(query: string, startIndex: number = 1, limit: number = 10): Promise<SearchResponse> {
    if (!this.isConfigured()) {
      return this.getEmptyResponse(query);
    }

    console.log(`🔍 Google Custom Search V2: "${query}" (start: ${startIndex}, limit: ${limit})`);
    console.log(`🚀 V2 SERVICE IS BEING USED! 🚀`);

    try {
      const searchStartTime = Date.now();
      
      // Check cache first
      const cacheKey = `${this.cachePrefix}${query}_${startIndex}_${limit}`;
      const cached = await this.getFromCache(cacheKey);
      if (cached) {
        console.log('✅ Using cached results V2');
        return cached;
      }

      // Perform search
      const results = await this.performSearch(query, startIndex, limit);
      const response: SearchResponse = {
        query,
        results,
        totalResults: results.length,
        hasMore: results.length >= limit,
        nextStartIndex: results.length >= limit ? startIndex + limit : undefined,
        currentStartIndex: startIndex,
        stats: {
          totalTime: Date.now() - searchStartTime,
          productsDetected: results.length,
          scraped: results.length
        },
        aiInterventionRequired: false
      };

      // Cache the response
      await this.saveToCache(cacheKey, response);

      console.log(`✅ Google Custom Search V2 complete: ${results.length} results`);
      return response;

    } catch (error) {
      console.error('❌ Google Custom Search V2 failed:', error);
      return this.getEmptyResponse(query);
    }
  }

  /**
   * Perform the actual Google Custom Search API call with fashion-focused parameters
   */
  private async performSearch(query: string, startIndex: number, limit: number): Promise<SearchResult[]> {
    // Build fashion-focused search query
    const fashionQuery = this.buildFashionQuery(query);
    
    const params = new URLSearchParams({
      key: this.apiKey,
      cx: this.searchEngineId,
      q: fashionQuery,
      start: startIndex.toString(),
      num: Math.min(10, limit).toString(),
      safe: 'active',
      gl: 'us',
      lr: 'lang_en',
      filter: '1' // Enable duplicate filtering
    });

    const url = `${this.baseUrl}?${params.toString()}`;
    console.log('🔗 Google Custom Search V2 URL:', url.substring(0, 100) + '...');
    console.log('🔍 Fashion Query V2:', fashionQuery);

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'ColorsOfLife Fashion App/1.0'
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Google Custom Search V2 Error:', {
        status: response.status,
        statusText: response.statusText,
        body: errorText.substring(0, 200)
      });
      throw new Error(`Google Custom Search V2 error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log(`✅ Google Custom Search V2 Response: ${data.items?.length || 0} results`);

    return this.processSearchResults(data.items || []);
  }

  /**
   * Build fashion-focused search query for individual products - V2 Enhanced
   */
  private buildFashionQuery(query: string): string {
    // Clean the query
    const cleanQuery = query.trim();
    
    // Add fashion context if not present
    const fashionTerms = ['dress', 'shirt', 'pants', 'shoes', 'bag', 'jacket', 'skirt', 'top', 'fashion', 'clothing'];
    const hasFashionContext = fashionTerms.some(term => cleanQuery.toLowerCase().includes(term));
    
    let fashionQuery = cleanQuery;
    if (!hasFashionContext) {
      fashionQuery = `${cleanQuery} buy online`;
    }
    
    // V2 CHANGE: Use site diversification instead of URL patterns
    // This targets multiple major retailers to improve diversity while maintaining product focus
    const targetSites = [
      'site:nordstrom.com',
      'site:target.com', 
      'site:zara.com',
      'site:hm.com',
      'site:gap.com',
      'site:macys.com',
      'site:asos.com'
    ];
    
    return `${fashionQuery} (${targetSites.join(' OR ')})`;
  }

  /**
   * Process Google search results into our format
   */
  private processSearchResults(items: any[]): SearchResult[] {
    console.log(`🔄 Processing ${items.length} search results V2...`);
    
    return items
      .map((item, index) => {
        const title = this.cleanTitle(item.title);
        const brand = this.extractBrand(item);
        const price = this.extractPrice(item);
        const image = this.extractImage(item);
        const description = this.cleanDescription(item.snippet);

        const result: SearchResult = {
          id: `search_v2_${Date.now()}_${index}`,
          title,
          brand: brand || this.getBrandFromDomain(item.displayLink),
          price,
          image,
          url: item.link,
          description,
          siteName: item.displayLink
        };

        console.log(`📦 Processed V2: ${result.brand} - ${result.title.substring(0, 50)}... ${price ? `(${price})` : ''}`);
        return result;
      })
      .filter(result => this.isValidProductResult(result)); // Filter for actual products
  }

  /**
   * Check if result looks like an individual product
   */
  private isValidProductResult(result: SearchResult): boolean {
    const { title, url } = result;
    const lowerTitle = title.toLowerCase();
    const lowerUrl = url.toLowerCase();

    // Only exclude obvious category/collection pages with strict patterns
    const excludePatterns = [
      'collections/',
      'category/',
      '/categories/',
      'shop-all',
      'browse-all',
      'new-arrivals-landing',
      'sale-landing',
      'clearance-landing'
    ];

    const isExcluded = excludePatterns.some(pattern => 
      lowerUrl.includes(pattern) || lowerTitle.includes(pattern.replace(/\s+/g, '-'))
    );

    if (isExcluded) {
      console.log(`🚫 Filtered out category page V2: ${title}`);
      return false;
    }

    // Accept results that look like individual products with broader criteria
    const productIndicators = [
      '/product/',
      '/item/',
      '/p/',
      '/dp/',
      '/ip/',
      'price',
      '$',
      'buy',
      '.html',
      'sku',
      'pid',
      'id='
    ];

    const hasProductIndicator = productIndicators.some(indicator => 
      lowerUrl.includes(indicator) || lowerTitle.includes(indicator)
    );

    // More inclusive: if it has a product indicator OR has a reasonable title length (individual products usually have specific names)
    const hasSpecificTitle = title.length > 10 && title.length < 200 && !lowerTitle.includes('shop') && !lowerTitle.includes('collection');
    
    const isValid = hasProductIndicator || result.price !== undefined || hasSpecificTitle;
    
    if (!isValid) {
      console.log(`🚫 Filtered out non-product V2: ${title}`);
    } else {
      console.log(`✅ Accepted product V2: ${title}`);
    }

    return isValid;
  }

  /**
   * Clean and improve titles
   */
  private cleanTitle(title: string): string {
    return title
      .replace(/\s*\|\s*.*$/, '') // Remove " | Brand Name" suffix
      .replace(/\s*-\s*.*$/, '') // Remove " - Brand Name" suffix  
      .replace(/Shop\s+/gi, '') // Remove "Shop "
      .replace(/Buy\s+/gi, '') // Remove "Buy "
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim();
  }

  /**
   * Extract brand from search result
   */
  private extractBrand(item: any): string | undefined {
    // Try structured data first
    if (item.pagemap?.product?.[0]?.brand) {
      return item.pagemap.product[0].brand;
    }

    // Try metatags
    if (item.pagemap?.metatags?.[0]?.brand) {
      return item.pagemap.metatags[0].brand;
    }

    // Extract from title (pattern: "Brand - Product")
    const titleMatch = item.title.match(/^([A-Z][a-zA-Z\s&]+?)\s*[-:]/);
    if (titleMatch && titleMatch[1].length < 30) {
      return titleMatch[1].trim();
    }

    return undefined;
  }

  /**
   * Extract price from search result
   */
  private extractPrice(item: any): string | undefined {
    // Try structured data first
    if (item.pagemap?.product?.[0]?.price) {
      return this.formatPrice(item.pagemap.product[0].price);
    }

    if (item.pagemap?.product?.[0]?.offers?.[0]?.price) {
      return this.formatPrice(item.pagemap.product[0].offers[0].price);
    }

    // Try Open Graph meta tags
    if (item.pagemap?.metatags?.[0]?.['og:price:amount']) {
      const price = item.pagemap.metatags[0]['og:price:amount'];
      return this.formatPrice(`$${price}`);
    }

    // Try other meta price tags
    const metatags = item.pagemap?.metatags?.[0] || {};
    const priceFields = ['price', 'product:price:amount', 'twitter:data1', 'product:price'];
    for (const field of priceFields) {
      if (metatags[field]) {
        const price = this.formatPrice(metatags[field]);
        if (price && price.match(/\$\d/)) {
          return price;
        }
      }
    }

    // Text extraction from title and snippet
    const searchText = `${item.title} ${item.snippet}`;
    
    // More comprehensive price patterns
    const pricePatterns = [
      /\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g,
      /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*USD/gi,
      /USD\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
      /€(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g,
      /£(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g,
      /Price:\s*\$?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
      /Sale:\s*\$?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
      /From\s*\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
      /Only\s*\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi
    ];

    for (const pattern of pricePatterns) {
      const matches = Array.from(searchText.matchAll(pattern));
      if (matches.length > 0) {
        const priceText = matches[0][1] || matches[0][0];
        const numericPrice = parseFloat(priceText.replace(/[^\d.]/g, ''));
        
        // Filter for reasonable fashion prices ($1 - $5000)
        if (numericPrice >= 1 && numericPrice <= 5000) {
          return this.formatPrice(priceText.startsWith('$') ? priceText : `$${priceText}`);
        }
      }
    }
    
    return undefined;
  }

  /**
   * Extract image from search result
   */
  private extractImage(item: any): string | undefined {
    if (item.pagemap?.cse_image?.[0]?.src) {
      return item.pagemap.cse_image[0].src;
    }

    if (item.pagemap?.product?.[0]?.image) {
      return item.pagemap.product[0].image;
    }

    if (item.pagemap?.metatags?.[0]?.['og:image']) {
      return item.pagemap.metatags[0]['og:image'];
    }

    return undefined;
  }

  /**
   * Format price consistently
   */
  private formatPrice(price: string): string {
    if (!price) return '';
    
    let cleanPrice = price.toString().trim();
    
    // Add $ if missing
    if (/^\d/.test(cleanPrice) && !cleanPrice.includes('$') && !cleanPrice.includes('€') && !cleanPrice.includes('£')) {
      cleanPrice = `$${cleanPrice}`;
    }
    
    // Remove .00 for whole dollar amounts
    cleanPrice = cleanPrice.replace(/\.00$/, '');
    
    return cleanPrice;
  }

  /**
   * Clean description text
   */
  private cleanDescription(description: string): string {
    if (!description) return '';
    
    return description
      .replace(/\d+\s+(days?|hours?|minutes?)\s+ago/gi, '')
      .replace(/^\s*\.{3}\s*/, '')
      .replace(/\s*\.{3}\s*$/, '')
      .trim();
  }

  /**
   * Get brand name from domain
   */
  private getBrandFromDomain(domain: string): string {
    const lowerDomain = domain.toLowerCase();
    
    const brandMap: Record<string, string> = {
      'amazon.com': 'Amazon',
      'target.com': 'Target',
      'walmart.com': 'Walmart',
      'macys.com': "Macy's",
      'nordstrom.com': 'Nordstrom',
      'zara.com': 'Zara',
      'hm.com': 'H&M',
      'asos.com': 'ASOS',
      'gap.com': 'Gap',
      'forever21.com': 'Forever 21',
      'shein.com': 'Shein',
      'revolve.com': 'Revolve',
      'fashionnova.com': 'Fashion Nova',
      'oldnavy.com': 'Old Navy',
      'nike.com': 'Nike',
      'adidas.com': 'Adidas'
    };

    for (const [domainPart, brand] of Object.entries(brandMap)) {
      if (lowerDomain.includes(domainPart)) {
        return brand;
      }
    }

    // Fallback: properly extract domain name and capitalize
    const cleanDomain = lowerDomain.replace(/^www\d?\./, ''); // Remove www, www2, etc.
    const domainName = cleanDomain.split('.')[0];
    
    if (domainName && domainName.length > 0) {
      return domainName.charAt(0).toUpperCase() + domainName.slice(1);
    }
    
    return 'Unknown Brand';
  }

  /**
   * Cache management
   */
  private async getFromCache(key: string): Promise<SearchResponse | null> {
    try {
      const cached = await AsyncStorage.getItem(key);
      if (!cached) return null;

      const { data, timestamp } = JSON.parse(cached);
      const age = Date.now() - timestamp;

      if (age < this.cacheExpiry) {
        return data;
      } else {
        await AsyncStorage.removeItem(key);
        return null;
      }
    } catch (error) {
      console.warn('⚠️ Cache read error V2:', error);
      return null;
    }
  }

  private async saveToCache(key: string, data: SearchResponse): Promise<void> {
    try {
      const cacheEntry = {
        data,
        timestamp: Date.now()
      };
      await AsyncStorage.setItem(key, JSON.stringify(cacheEntry));
    } catch (error) {
      console.warn('⚠️ Cache write error V2:', error);
    }
  }

  private getEmptyResponse(query: string): SearchResponse {
    return {
      query,
      results: [],
      totalResults: 0,
      hasMore: false,
      currentStartIndex: 1,
      stats: {
        totalTime: 0,
        productsDetected: 0,
        scraped: 0
      },
      aiInterventionRequired: false
    };
  }

  /**
   * Load more results for an existing search
   */
  async loadMoreResults(query: string, startIndex: number, limit: number = 10): Promise<SearchResponse> {
    console.log(`🔍 Loading more results V2 for: "${query}" (start: ${startIndex}, limit: ${limit})`);
    return this.search(query, startIndex, limit);
  }
}

export const googleCustomSearchServiceV2 = new GoogleCustomSearchServiceV2();