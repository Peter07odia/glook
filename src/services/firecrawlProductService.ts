// Firecrawl Product Service
// Uses Firecrawl API to extract rich product data from e-commerce sites

import AsyncStorage from '@react-native-async-storage/async-storage';

export interface EnrichedProductData {
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  currency?: string;
  discount?: number;
  images: string[];
  description?: string;
  features?: string[];
  variants?: ProductVariant[];
  availability?: string;
  rating?: number;
  reviewCount?: number;
  specifications?: Record<string, string>;
  sizes?: string[];
  colors?: string[];
  url: string;
  scrapedAt: string;
}

export interface ProductVariant {
  id?: string;
  name: string;
  price?: string;
  image?: string;
  attributes: Record<string, string>; // color, size, style
  availability?: string;
}

export interface FirecrawlScrapeResult {
  success: boolean;
  data?: EnrichedProductData;
  error?: string;
  cached?: boolean;
}

export class FirecrawlProductService {
  private readonly apiKey: string;
  private readonly baseUrl = 'https://api.firecrawl.dev/v0';
  private readonly cachePrefix = 'firecrawl_product_';
  private readonly cacheExpiry = 24 * 60 * 60 * 1000; // 24 hours

  constructor() {
    this.apiKey = process.env.EXPO_PUBLIC_FIRECRAWL_API_KEY || process.env.FIRECRAWL_API_KEY || '';
    console.log('🔧 Firecrawl service initialized:', {
      hasApiKey: Boolean(this.apiKey),
      apiKeyLength: this.apiKey ? this.apiKey.length : 0,
      apiKeyPreview: this.apiKey ? this.apiKey.substring(0, 10) + '...' : 'none',
      isConfigured: this.isConfigured()
    });
  }

  async scrapeProductData(url: string, useCache: boolean = true): Promise<FirecrawlScrapeResult> {
    try {
      console.log('🕷️ Firecrawl scraping product:', url);

      // Check cache first
      if (useCache) {
        const cached = await this.getCachedData(url);
        if (cached) {
          console.log('✅ Using cached product data');
          return { success: true, data: cached, cached: true };
        }
      }

      // Configure scraping for e-commerce sites
      const scrapeConfig = {
        url,
        extractorOptions: {
          mode: 'llm-extraction',
          extractionPrompt: this.getProductExtractionPrompt(),
          extractionSchema: this.getProductExtractionSchema()
        },
        pageOptions: {
          waitFor: 1000, // Reduced wait time
          screenshot: false,
          fullPageScreenshot: false,
          includeHtml: false,
          includeRawHtml: false
        },
        timeout: 30000 // Increased timeout to 30 seconds
      };

      const response = await fetch(`${this.baseUrl}/scrape`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(scrapeConfig)
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Firecrawl API error:', response.status, errorText);
        
        // For timeout errors, return a graceful failure instead of throwing
        if (response.status === 408) {
          console.warn('⏰ Firecrawl timeout - site may be slow, continuing with other products');
          return { success: false, error: 'Request timed out', cached: false };
        }
        
        throw new Error(`Firecrawl API error: ${response.status}`);
      }

      const result = await response.json();
      
      if (!result.success) {
        console.error('❌ Firecrawl scraping failed:', result.error);
        return { success: false, error: result.error };
      }

      // Process and clean the extracted data
      const productData = this.processFirecrawlData(result.data, url);
      
      if (!productData) {
        return { success: false, error: 'No product data extracted' };
      }

      // Cache the result
      if (useCache) {
        await this.cacheData(url, productData);
      }

      console.log('✅ Firecrawl product data extracted:', {
        title: productData.title,
        price: productData.price,
        images: productData.images.length,
        variants: productData.variants?.length || 0
      });

      return { success: true, data: productData };

    } catch (error) {
      console.error('❌ Firecrawl scraping error:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  private getProductExtractionPrompt(): string {
    return `
Extract detailed product information from this e-commerce page. Focus on:

1. Product title and brand name
2. Current price and original price (if on sale)
3. All product images (main image and gallery)
4. Product description and key features
5. Available variants (colors, sizes, styles)
6. Customer reviews (rating and count)
7. Product specifications or details
8. Availability status

Return structured data that would be useful for a shopping app user to make a purchase decision.
    `.trim();
  }

  private getProductExtractionSchema(): any {
    return {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Product title/name' },
        brand: { type: 'string', description: 'Brand or manufacturer name' },
        currentPrice: { type: 'string', description: 'Current selling price with currency' },
        originalPrice: { type: 'string', description: 'Original price if on sale' },
        currency: { type: 'string', description: 'Currency code (USD, EUR, etc.)' },
        mainImage: { type: 'string', description: 'Main product image URL' },
        additionalImages: { 
          type: 'array', 
          items: { type: 'string' },
          description: 'Additional product images' 
        },
        description: { type: 'string', description: 'Product description' },
        features: {
          type: 'array',
          items: { type: 'string' },
          description: 'Key product features or bullet points'
        },
        colors: {
          type: 'array',
          items: { type: 'string' },
          description: 'Available colors'
        },
        sizes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Available sizes'
        },
        rating: { type: 'number', description: 'Average customer rating (1-5)' },
        reviewCount: { type: 'number', description: 'Number of customer reviews' },
        availability: { type: 'string', description: 'Stock status (in stock, out of stock, etc.)' },
        specifications: {
          type: 'object',
          description: 'Product specifications as key-value pairs'
        }
      },
      required: ['title']
    };
  }

  private processFirecrawlData(data: any, originalUrl: string): EnrichedProductData | null {
    try {
      const extracted = data.llm_extraction || data.extract || data;
      
      if (!extracted || !extracted.title) {
        console.warn('⚠️ No valid product data extracted');
        return null;
      }

      // Process images
      const images: string[] = [];
      if (extracted.mainImage) {
        images.push(this.normalizeImageUrl(extracted.mainImage, originalUrl));
      }
      if (extracted.additionalImages && Array.isArray(extracted.additionalImages)) {
        extracted.additionalImages.forEach((img: string) => {
          const normalizedImg = this.normalizeImageUrl(img, originalUrl);
          if (normalizedImg && !images.includes(normalizedImg)) {
            images.push(normalizedImg);
          }
        });
      }

      // Process pricing
      const { price, originalPrice, currency, discount } = this.processPricing(
        extracted.currentPrice,
        extracted.originalPrice,
        extracted.currency
      );

      // Process variants
      const variants = this.processVariants(extracted);

      const productData: EnrichedProductData = {
        title: extracted.title,
        brand: extracted.brand,
        price,
        originalPrice,
        currency,
        discount,
        images,
        description: extracted.description,
        features: Array.isArray(extracted.features) ? extracted.features : undefined,
        variants,
        availability: extracted.availability,
        rating: typeof extracted.rating === 'number' ? extracted.rating : undefined,
        reviewCount: typeof extracted.reviewCount === 'number' ? extracted.reviewCount : undefined,
        specifications: extracted.specifications,
        sizes: Array.isArray(extracted.sizes) ? extracted.sizes : undefined,
        colors: Array.isArray(extracted.colors) ? extracted.colors : undefined,
        url: originalUrl,
        scrapedAt: new Date().toISOString()
      };

      return productData;

    } catch (error) {
      console.error('❌ Error processing Firecrawl data:', error);
      return null;
    }
  }

  private processPricing(currentPrice?: string, originalPrice?: string, currency?: string) {
    let price: string | undefined;
    let origPrice: string | undefined;
    let curr = currency || 'USD';
    let discount: number | undefined;

    if (currentPrice) {
      price = this.normalizePriceString(currentPrice);
      if (!curr && price) {
        curr = this.extractCurrencyFromPrice(price);
      }
    }

    if (originalPrice) {
      origPrice = this.normalizePriceString(originalPrice);
    }

    // Calculate discount if both prices exist
    if (price && origPrice) {
      const currentNum = this.extractNumericPrice(price);
      const originalNum = this.extractNumericPrice(origPrice);
      
      if (currentNum && originalNum && originalNum > currentNum) {
        discount = Math.round((1 - currentNum / originalNum) * 100);
      }
    }

    return { price, originalPrice: origPrice, currency: curr, discount };
  }

  private processVariants(extracted: any): ProductVariant[] | undefined {
    const variants: ProductVariant[] = [];

    // Combine colors and sizes into variants
    const colors = Array.isArray(extracted.colors) ? extracted.colors : [];
    const sizes = Array.isArray(extracted.sizes) ? extracted.sizes : [];

    if (colors.length > 0 && sizes.length > 0) {
      // Create variants for each color-size combination
      colors.forEach((color: string, colorIndex: number) => {
        sizes.forEach((size: string, sizeIndex: number) => {
          variants.push({
            id: `variant_${colorIndex}_${sizeIndex}`,
            name: `${color} - ${size}`,
            attributes: { color, size }
          });
        });
      });
    } else if (colors.length > 0) {
      // Color-only variants
      colors.forEach((color: string, index: number) => {
        variants.push({
          id: `color_${index}`,
          name: color,
          attributes: { color }
        });
      });
    } else if (sizes.length > 0) {
      // Size-only variants
      sizes.forEach((size: string, index: number) => {
        variants.push({
          id: `size_${index}`,
          name: size,
          attributes: { size }
        });
      });
    }

    return variants.length > 0 ? variants : undefined;
  }

  private normalizeImageUrl(imageUrl: string, baseUrl: string): string {
    if (!imageUrl) return '';
    
    // Handle relative URLs
    if (imageUrl.startsWith('//')) {
      return 'https:' + imageUrl;
    }
    if (imageUrl.startsWith('/')) {
      const baseUrlObj = new URL(baseUrl);
      return `${baseUrlObj.protocol}//${baseUrlObj.host}${imageUrl}`;
    }
    if (!imageUrl.startsWith('http')) {
      return new URL(imageUrl, baseUrl).toString();
    }
    
    return imageUrl;
  }

  private normalizePriceString(priceStr: string): string {
    // Clean and standardize price string
    return priceStr.replace(/[^\d.,\$£€¥]/g, '').trim();
  }

  private extractNumericPrice(priceStr: string): number | null {
    const match = priceStr.match(/[\d,]+\.?\d*/);
    if (match) {
      return parseFloat(match[0].replace(/,/g, ''));
    }
    return null;
  }

  private extractCurrencyFromPrice(priceStr: string): string {
    if (priceStr.includes('$')) return 'USD';
    if (priceStr.includes('£')) return 'GBP';
    if (priceStr.includes('€')) return 'EUR';
    if (priceStr.includes('¥')) return 'JPY';
    return 'USD';
  }

  // Caching methods
  private async getCachedData(url: string): Promise<EnrichedProductData | null> {
    try {
      const cacheKey = this.getCacheKey(url);
      const cached = await AsyncStorage.getItem(cacheKey);
      
      if (!cached) return null;
      
      const { data, timestamp } = JSON.parse(cached);
      
      // Check if cache is expired
      if (Date.now() - timestamp > this.cacheExpiry) {
        await AsyncStorage.removeItem(cacheKey);
        return null;
      }
      
      return data;
    } catch (error) {
      console.warn('Cache read error:', error);
      return null;
    }
  }

  private async cacheData(url: string, data: EnrichedProductData): Promise<void> {
    try {
      const cacheKey = this.getCacheKey(url);
      const cacheData = {
        data,
        timestamp: Date.now()
      };
      
      await AsyncStorage.setItem(cacheKey, JSON.stringify(cacheData));
    } catch (error) {
      console.warn('Cache write error:', error);
    }
  }

  private getCacheKey(url: string): string {
    // Create a consistent cache key from URL
    const hash = url.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 50);
    return `${this.cachePrefix}${hash}`;
  }

  // Batch scraping with rate limiting
  async scrapeMultipleProducts(
    urls: string[], 
    maxConcurrent: number = 3,
    delayMs: number = 1000
  ): Promise<Array<{ url: string; result: FirecrawlScrapeResult }>> {
    const results: Array<{ url: string; result: FirecrawlScrapeResult }> = [];
    
    // Process URLs in batches to respect rate limits
    for (let i = 0; i < urls.length; i += maxConcurrent) {
      const batch = urls.slice(i, i + maxConcurrent);
      
      const batchPromises = batch.map(async (url) => {
        const result = await this.scrapeProductData(url);
        return { url, result };
      });
      
      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
      
      // Add delay between batches
      if (i + maxConcurrent < urls.length) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }
    
    return results;
  }

  // Clear old cache entries
  async clearExpiredCache(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const cacheKeys = keys.filter(key => key.startsWith(this.cachePrefix));
      
      for (const key of cacheKeys) {
        const cached = await AsyncStorage.getItem(key);
        if (cached) {
          const { timestamp } = JSON.parse(cached);
          if (Date.now() - timestamp > this.cacheExpiry) {
            await AsyncStorage.removeItem(key);
          }
        }
      }
    } catch (error) {
      console.warn('Cache cleanup error:', error);
    }
  }

  // Check if service is configured
  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey !== 'your-firecrawl-api-key-here');
  }
}

// Export singleton instance
export const firecrawlProductService = new FirecrawlProductService();