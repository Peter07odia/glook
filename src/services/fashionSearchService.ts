// Fashion Search Service
// Simple, reliable search using Google Custom Search API only
// No MCP, no AI assistant, no Firecrawl - just clean, fast search

import AsyncStorage from '@react-native-async-storage/async-storage';

export interface FashionSearchResult {
  id: string;
  title: string;
  brand: string;
  price?: string;
  image?: string;
  url: string;
  description?: string;
  siteName?: string;
}

export interface FashionSearchResponse {
  query: string;
  results: FashionSearchResult[];
  totalResults: number;
  hasMore: boolean;
  nextOffset?: number;
}

export interface GoogleSearchItem {
  title: string;
  link: string;
  snippet: string;
  displayLink: string;
  pagemap?: {
    cse_image?: Array<{ src: string }>;
    product?: Array<{
      name?: string;
      price?: string;
      brand?: string;
      image?: string;
    }>;
    metatags?: Array<{
      'og:title'?: string;
      'og:description'?: string;
      'og:image'?: string;
      'og:price:amount'?: string;
    }>;
  };
}

export class FashionSearchService {
  private readonly apiKey: string;
  private readonly searchEngineId: string;
  private readonly baseUrl = 'https://www.googleapis.com/customsearch/v1';
  private readonly cachePrefix = 'fashion_search_';
  private readonly cacheExpiry = 2 * 60 * 60 * 1000; // 2 hours

  constructor() {
    this.apiKey = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY || '';
    this.searchEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || '';
  }

  /**
   * Check if the service is properly configured
   */
  isConfigured(): boolean {
    if (!this.apiKey) {
      console.warn('⚠️ Fashion Search not configured: EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY missing');
      return false;
    }
    
    if (!this.searchEngineId) {
      console.warn('⚠️ Fashion Search not configured: EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID missing');
      return false;
    }
    
    console.log('✅ Fashion Search configured');
    return true;
  }

  /**
   * Main search method
   */
  async search(query: string, offset: number = 0, limit: number = 8): Promise<FashionSearchResponse> {
    if (!this.isConfigured()) {
      return this.getEmptyResponse(query);
    }

    console.log(`🔍 Fashion Search: "${query}" (offset: ${offset}, limit: ${limit})`);

    try {
      // Check cache first
      const cacheKey = `${this.cachePrefix}${query}_${offset}_${limit}`;
      const cached = await this.getFromCache(cacheKey);
      if (cached) {
        console.log('✅ Using cached results');
        return cached;
      }

      // Perform Google Custom Search
      const googleResults = await this.performGoogleSearch(query, offset, limit);
      
      // Process and format results
      const fashionResults = this.processGoogleResults(googleResults);
      
      // Filter for brand diversity
      const diverseResults = this.ensureBrandDiversity(fashionResults);

      const response: FashionSearchResponse = {
        query,
        results: diverseResults,
        totalResults: diverseResults.length,
        hasMore: diverseResults.length >= limit,
        nextOffset: offset + limit
      };

      // Cache the response
      await this.saveToCache(cacheKey, response);

      console.log(`✅ Fashion Search complete: ${diverseResults.length} results`);
      return response;

    } catch (error) {
      console.error('❌ Fashion Search failed:', error);
      return this.getEmptyResponse(query);
    }
  }

  /**
   * Perform Google Shopping API call for actual product results
   */
  private async performGoogleSearch(query: string, offset: number, limit: number): Promise<GoogleSearchItem[]> {
    console.log('🛍️ Using Google Shopping API for product search');
    
    try {
      // Use Google Shopping API for actual products
      const shoppingResults = await this.searchGoogleShopping(query, offset, limit);
      if (shoppingResults.length > 0) {
        console.log(`✅ Google Shopping API returned ${shoppingResults.length} products`);
        return shoppingResults;
      }
    } catch (error) {
      console.warn('⚠️ Google Shopping API failed, falling back to Custom Search:', error);
    }

    // Fallback to Custom Search with product-specific filters
    try {
      const fallbackResults = await this.searchDirectProductPages(query, offset, limit);
      console.log(`✅ Custom Search fallback returned ${fallbackResults.length} results`);
      return fallbackResults;
    } catch (error) {
      console.error('❌ All search strategies failed:', error);
      return [];
    }
  }

  /**
   * Google Shopping API - searches for actual products with prices
   */
  private async searchGoogleShopping(query: string, offset: number, limit: number): Promise<GoogleSearchItem[]> {
    const productQuery = this.buildProductQuery(query);
    
    // Use Google Shopping API endpoint
    const params = new URLSearchParams({
      key: this.apiKey,
      q: productQuery,
      country: 'US',
      language: 'en',
      maxResults: Math.min(25, limit).toString(),
      startIndex: Math.max(0, offset).toString()
    });

    const url = `https://www.googleapis.com/shopping/search/v1/public/products?${params.toString()}`;
    console.log('🛍️ Google Shopping API URL:', url.substring(0, 100) + '...');

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'ColorsOfLife Fashion App/1.0'
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Google Shopping API Error:', {
        status: response.status,
        statusText: response.statusText,
        body: errorText.substring(0, 200)
      });
      throw new Error(`Google Shopping API error: ${response.status}`);
    }

    const data = await response.json();
    console.log(`✅ Google Shopping API Response: ${data.items?.length || 0} products`);

    // Convert Shopping API format to Custom Search format for compatibility
    return this.convertShoppingToCustomSearch(data.items || []);
  }

  /**
   * Search for direct product pages with shopping-specific parameters (fallback)
   */
  private async searchDirectProductPages(query: string, offset: number, limit: number): Promise<GoogleSearchItem[]> {
    // Build a product-focused query with stronger product filters
    const productQuery = this.buildProductQuery(query);
    
    const params = new URLSearchParams({
      key: this.apiKey,
      cx: this.searchEngineId,
      q: `${productQuery} price (site:amazon.com/dp OR site:target.com/p OR site:walmart.com/ip OR site:macys.com/shop/product OR site:nordstrom.com/s OR site:zara.com OR site:hm.com OR site:forever21.com OR site:asos.com OR site:shein.com)`,
      start: Math.max(1, offset + 1).toString(),
      num: Math.min(10, limit).toString(),
      safe: 'active',
      lr: 'lang_en',
      gl: 'us',
      filter: '1', // Enable duplicate filtering
    });

    const url = `${this.baseUrl}?${params.toString()}`;
    console.log('🔗 Google Product Search URL:', url.substring(0, 100) + '...');

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'ColorsOfLife Fashion App/1.0'
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Google Product Search Error:', {
        status: response.status,
        statusText: response.statusText,
        body: errorText.substring(0, 200)
      });
      throw new Error(`Google Product Search error: ${response.status}`);
    }

    const data = await response.json();
    console.log(`✅ Google Product Search Response: ${data.items?.length || 0} results`);

    return data.items || [];
  }

  /**
   * Convert Google Shopping API results to Custom Search format for compatibility
   */
  private convertShoppingToCustomSearch(shoppingItems: any[]): GoogleSearchItem[] {
    return shoppingItems.map((item: any) => {
      const product = item.product || {};
      
      return {
        title: product.title || item.title || 'Product',
        link: product.link || item.link || '',
        snippet: product.description || item.snippet || '',
        displayLink: this.extractDomain(product.link || item.link || ''),
        pagemap: {
          product: [{
            name: product.title,
            price: this.extractShoppingPrice(item),
            brand: product.brand,
            image: product.images?.[0]?.link || product.image
          }],
          cse_image: product.images?.map((img: any) => ({ src: img.link })) || [],
          metatags: [{
            'og:title': product.title,
            'og:description': product.description,
            'og:image': product.images?.[0]?.link,
            'og:price:amount': this.extractShoppingPrice(item)?.replace(/[^0-9.]/g, ''),
            'og:price:currency': 'USD'
          }]
        }
      };
    });
  }

  /**
   * Extract domain from URL
   */
  private extractDomain(url: string): string {
    try {
      const domain = new URL(url).hostname;
      return domain.replace('www.', '');
    } catch {
      return url;
    }
  }

  /**
   * Extract price from Shopping API item
   */
  private extractShoppingPrice(item: any): string | undefined {
    const product = item.product || {};
    
    // Try different price fields
    if (product.price) return product.price;
    if (product.priceRange?.min) return `$${product.priceRange.min}`;
    if (item.price) return item.price;
    
    // Try to find price in offers
    if (product.offers?.length > 0) {
      const offer = product.offers[0];
      if (offer.price) return offer.price;
      if (offer.priceValue) return `$${offer.priceValue}`;
    }
    
    return undefined;
  }

  /**
   * Build product-focused query according to Google Custom Search best practices
   */
  private buildProductQuery(query: string): string {
    const lowerQuery = query.toLowerCase();
    
    // Clean and prepare the base query
    let productQuery = query.trim();
    
    // Add product-specific terms to improve results
    const productIndicators = ['buy', 'product', 'shop', 'price'];
    const hasProductIndicator = productIndicators.some(term => lowerQuery.includes(term));
    
    if (!hasProductIndicator) {
      productQuery += ' buy';
    }

    // Improve color accuracy with quotes for better matching
    const colorTerms = ['black', 'white', 'blue', 'red', 'green', 'navy', 'pink', 'brown', 'gray', 'grey'];
    for (const color of colorTerms) {
      if (lowerQuery.includes(color)) {
        // Put quotes around color + item combinations for exact matching
        const colorRegex = new RegExp(`\\b${color}\\s+(\\w+)`, 'gi');
        productQuery = productQuery.replace(colorRegex, (match, item) => {
          // Only quote if it looks like a fashion item
          const fashionItems = ['dress', 'shirt', 'pants', 'shoes', 'bag', 'jacket', 'skirt', 'top'];
          if (fashionItems.some(fashionItem => item.toLowerCase().includes(fashionItem))) {
            return `"${match}"`;
          }
          return match;
        });
        break;
      }
    }

    // Add exclusion terms to filter out non-product pages
    productQuery += ' -category -categories -collection -collections -"shop all" -"view all" -blog -news -guide';

    console.log(`🔍 Product query: "${productQuery}"`);
    return productQuery;
  }

  /**
   * Enhanced query building for specific fashion searches
   */
  private enhanceSearchQuery(query: string): string {
    // This method is kept for backward compatibility
    return this.buildProductQuery(query);
  }

  /**
   * Process Google search results into fashion items with enhanced extraction
   */
  private processGoogleResults(items: GoogleSearchItem[]): FashionSearchResult[] {
    console.log(`🔄 Processing ${items.length} Google search results...`);
    
    return items
      .map((item, index) => {
        // Enhanced data extraction
        const brand = this.extractBrand(item);
        const price = this.extractPrice(item);
        const image = this.extractImage(item);
        const cleanTitle = this.cleanProductTitle(item.title);
        const isProductPage = this.isProductPage(item);

        const result: FashionSearchResult = {
          id: `fashion_${Date.now()}_${index}`,
          title: cleanTitle,
          brand: brand || this.getBrandFromDomain(item.displayLink),
          price,
          image,
          url: item.link,
          description: this.cleanDescription(item.snippet),
          siteName: item.displayLink
        };

        console.log(`📦 Processed: ${result.brand} - ${result.title.substring(0, 50)}... ${price ? `(${price})` : '(No price)'}`);
        return result;
      })
      .filter(result => this.isValidFashionResult(result)); // Filter out invalid results
  }

  /**
   * Clean and improve product titles
   */
  private cleanProductTitle(title: string): string {
    // Remove common noise from titles
    let cleanTitle = title
      .replace(/\s*\|\s*.*$/, '') // Remove " | Brand Name" suffix
      .replace(/\s*-\s*.*$/, '') // Remove " - Brand Name" suffix  
      .replace(/Shop\s+/gi, '') // Remove "Shop "
      .replace(/Buy\s+/gi, '') // Remove "Buy "
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim();

    // If title is too generic, try to extract product name from URL or use original
    if (cleanTitle.length < 10 || this.isGenericTitle(cleanTitle)) {
      return title.length < 100 ? title : title.substring(0, 100) + '...';
    }

    return cleanTitle;
  }

  /**
   * Check if title is too generic
   */
  private isGenericTitle(title: string): boolean {
    const genericPatterns = [
      /^(men's|women's|kids?)\s+(clothing|fashion|clothes)$/i,
      /^shop\s+(online|now)$/i,
      /^(sale|discount|deals)$/i,
      /^(home|homepage|main\s+page)$/i
    ];

    return genericPatterns.some(pattern => pattern.test(title.toLowerCase()));
  }

  /**
   * Check if this looks like a product page
   */
  private isProductPage(item: GoogleSearchItem): boolean {
    const url = item.link.toLowerCase();
    const title = item.title.toLowerCase();
    
    // Check URL patterns for major retailers
    const productUrlPatterns = [
      /\/product[s]?\//,
      /\/p\//,
      /\/item[s]?\//,
      /\/dp\//,
      /\/ip\//, // Walmart
      /\/shop\/product\//,  // Macy's
      /\/s\//, // Nordstrom
      /\/listing\//, // Etsy
      /\/productpage\./, // H&M
      /\/prd\//, // ASOS
      /-p\d+/, // Shein style
      /\.html$/,
      /\/[a-zA-Z0-9\-]+\/\d+/
    ];

    const hasProductUrl = productUrlPatterns.some(pattern => pattern.test(url));
    
    // Check if title contains specific product indicators
    const hasProductTitle = !this.isGenericTitle(title) && title.length > 10;

    return hasProductUrl && hasProductTitle;
  }

  /**
   * Validate if result is a good fashion result
   */
  private isValidFashionResult(result: FashionSearchResult): boolean {
    // Must have basic information
    if (!result.title || !result.brand || !result.url) {
      return false;
    }

    // Title should not be too generic
    if (this.isGenericTitle(result.title)) {
      console.log(`🚫 Filtered generic title: ${result.title}`);
      return false;
    }

    // Should preferably have price or image (but don't require it - many stores don't show prices in search)
    const hasProductData = result.price || result.image;
    if (!hasProductData) {
      console.log(`⚠️ No price/image data for: ${result.title} - but keeping it`);
      // Don't filter out - many legitimate products don't show prices in search results
    }

    return true;
  }

  /**
   * Clean description text
   */
  private cleanDescription(description: string): string {
    if (!description) return '';
    
    return description
      .replace(/\d+\s+(days?|hours?|minutes?)\s+ago/gi, '') // Remove timestamps
      .replace(/^\s*\.{3}\s*/, '') // Remove leading ellipsis
      .replace(/\s*\.{3}\s*$/, '') // Remove trailing ellipsis
      .trim();
  }

  /**
   * Extract brand from Google search result
   */
  private extractBrand(item: GoogleSearchItem): string | undefined {
    // Try structured data first
    if (item.pagemap?.product?.[0]?.brand) {
      return item.pagemap.product[0].brand;
    }

    // Extract from title (pattern: "Brand - Product")
    const titleMatch = item.title.match(/^([A-Z][a-zA-Z\s&]+?)\s*[-:]/);
    if (titleMatch && titleMatch[1].length < 30) {
      return titleMatch[1].trim();
    }

    return undefined;
  }

  /**
   * Extract price from Google search result with enhanced patterns
   */
  private extractPrice(item: GoogleSearchItem): string | undefined {
    console.log(`💰 Extracting price from: ${item.title}`);
    
    // Try structured data first (most reliable)
    if (item.pagemap?.product?.[0]?.price) {
      const structuredPrice = item.pagemap.product[0].price;
      console.log(`💰 Found structured price: ${structuredPrice}`);
      return this.formatPrice(structuredPrice);
    }

    // Try Open Graph meta tags
    if (item.pagemap?.metatags?.[0]?.['og:price:amount']) {
      const ogPrice = item.pagemap.metatags[0]['og:price:amount'];
      const currency = item.pagemap.metatags[0]['og:price:currency'] || 'USD';
      const formattedPrice = currency === 'USD' ? `$${ogPrice}` : `${ogPrice} ${currency}`;
      console.log(`💰 Found OG price: ${formattedPrice}`);
      return formattedPrice;
    }

    // Enhanced text extraction with multiple patterns
    const searchText = `${item.title} ${item.snippet}`;
    
    // Comprehensive price patterns
    const pricePatterns = [
      // Standard USD prices
      /\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g,
      // Prices with "USD"
      /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*USD/gi,
      // Euro prices
      /€(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g,
      // Pound prices
      /£(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g,
      // Contextual price patterns
      /(?:price|cost|sale|now|from)[\s:]*\$?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
      // Price ranges (get the first price)
      /\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*[-–—]\s*\$\d/g
    ];

    for (const pattern of pricePatterns) {
      const matches = Array.from(searchText.matchAll(pattern));
      if (matches.length > 0) {
        // Get all price matches and filter for reasonable fashion prices
        for (const match of matches) {
          const priceText = match[1] || match[0];
          const numericPrice = parseFloat(priceText.replace(/[^\d.]/g, ''));
          
          // Filter for reasonable fashion item prices ($5 - $2000)
          if (numericPrice >= 5 && numericPrice <= 2000) {
            const formattedPrice = priceText.startsWith('$') ? priceText : `$${priceText}`;
            console.log(`💰 Found text price: ${formattedPrice} (${numericPrice})`);
            return this.formatPrice(formattedPrice);
          }
        }
      }
    }
    
    console.log(`💰 No price found in: ${searchText.substring(0, 100)}...`);
    return undefined;
  }

  /**
   * Format price consistently
   */
  private formatPrice(price: string): string {
    if (!price) return '';
    
    // Clean the price string
    let cleanPrice = price.toString().trim();
    
    // Add $ if missing for USD prices
    if (/^\d/.test(cleanPrice) && !cleanPrice.includes('$') && !cleanPrice.includes('€') && !cleanPrice.includes('£')) {
      cleanPrice = `$${cleanPrice}`;
    }
    
    // Remove .00 for whole dollar amounts
    cleanPrice = cleanPrice.replace(/\.00$/, '');
    
    return cleanPrice;
  }

  /**
   * Extract image from Google search result
   */
  private extractImage(item: GoogleSearchItem): string | undefined {
    // Try different image sources in order of preference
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
   * Get brand name from domain
   */
  private getBrandFromDomain(domain: string): string {
    const lowerDomain = domain.toLowerCase();
    
    const brandMap: Record<string, string> = {
      'zara.com': 'Zara',
      'hm.com': 'H&M',
      'asos.com': 'ASOS',
      'nordstrom.com': 'Nordstrom',
      'target.com': 'Target',
      'gap.com': 'Gap',
      'oldnavy.com': 'Old Navy',
      'macys.com': "Macy's",
      'fashionnova.com': 'Fashion Nova',
      'forever21.com': 'Forever 21',
      'shein.com': 'Shein'
    };

    for (const [domainPart, brand] of Object.entries(brandMap)) {
      if (lowerDomain.includes(domainPart)) {
        return brand;
      }
    }

    // Fallback: extract from domain
    return lowerDomain.split('.')[0]
      .replace(/^www\./, '')
      .split('')[0].toUpperCase() + 
      lowerDomain.split('.')[0].slice(1);
  }

  /**
   * Ensure brand diversity - only one item per brand
   */
  private ensureBrandDiversity(results: FashionSearchResult[]): FashionSearchResult[] {
    const seenBrands = new Set<string>();
    const diverseResults: FashionSearchResult[] = [];

    for (const result of results) {
      const brandKey = result.brand.toLowerCase();
      
      if (!seenBrands.has(brandKey)) {
        seenBrands.add(brandKey);
        diverseResults.push(result);
        console.log(`✅ Added ${result.brand} product: ${result.title.substring(0, 50)}...`);
      } else {
        console.log(`⏭️ Skipped duplicate ${result.brand} product: ${result.title.substring(0, 50)}...`);
      }
    }

    return diverseResults;
  }

  /**
   * Cache management
   */
  private async getFromCache(key: string): Promise<FashionSearchResponse | null> {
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
      console.warn('⚠️ Cache read error:', error);
      return null;
    }
  }

  private async saveToCache(key: string, data: FashionSearchResponse): Promise<void> {
    try {
      const cacheEntry = {
        data,
        timestamp: Date.now()
      };
      await AsyncStorage.setItem(key, JSON.stringify(cacheEntry));
    } catch (error) {
      console.warn('⚠️ Cache write error:', error);
    }
  }

  private getEmptyResponse(query: string): FashionSearchResponse {
    return {
      query,
      results: [],
      totalResults: 0,
      hasMore: false
    };
  }
}

export const fashionSearchService = new FashionSearchService();