interface ProductInfo {
  brand?: string;
  productName?: string;
  keywords?: string[];
}

interface UrlResolutionResult {
  success: boolean;
  url?: string;
  method: 'direct' | 'brand_store' | 'google_shopping' | 'amazon' | 'fallback';
  confidence: number;
  error?: string;
}

class SmartUrlService {
  // Major fashion brand store mappings
  private readonly BRAND_STORES = new Map([
    // Athletic/Sportswear
    ['nike', 'https://www.nike.com/w'],
    ['adidas', 'https://www.adidas.com'],
    ['puma', 'https://us.puma.com'],
    ['under armour', 'https://www.underarmour.com'],
    ['reebok', 'https://www.reebok.com'],
    
    // Fast Fashion
    ['zara', 'https://www.zara.com/us'],
    ['h&m', 'https://www2.hm.com/en_us'],
    ['uniqlo', 'https://www.uniqlo.com/us/en'],
    ['forever 21', 'https://www.forever21.com'],
    ['shein', 'https://us.shein.com'],
    
    // Premium/Luxury
    ['gucci', 'https://www.gucci.com/us/en'],
    ['prada', 'https://www.prada.com/us/en'],
    ['louis vuitton', 'https://us.louisvuitton.com'],
    ['chanel', 'https://www.chanel.com'],
    ['dior', 'https://www.dior.com'],
    ['versace', 'https://www.versace.com/us'],
    ['armani', 'https://www.armani.com/us'],
    
    // American Brands
    ['calvin klein', 'https://www.calvinklein.us'],
    ['tommy hilfiger', 'https://usa.tommy.com'],
    ['ralph lauren', 'https://www.ralphlauren.com'],
    ['gap', 'https://www.gap.com'],
    ['old navy', 'https://oldnavy.gap.com'],
    ['banana republic', 'https://bananarepublic.gap.com'],
    ['american eagle', 'https://www.ae.com'],
    ['hollister', 'https://www.hollisterco.com'],
    ['abercrombie', 'https://www.abercrombie.com'],
    
    // Online Fashion
    ['asos', 'https://www.asos.com/us'],
    ['urban outfitters', 'https://www.urbanoutfitters.com'],
    ['free people', 'https://www.freepeople.com'],
    ['anthropologie', 'https://www.anthropologie.com'],
    
    // Department Stores
    ['nordstrom', 'https://www.nordstrom.com'],
    ['macys', 'https://www.macys.com'],
    ['bloomingdales', 'https://www.bloomingdales.com'],
    ['saks', 'https://www.saksfifthavenue.com'],
    
    // Denim
    ['levis', 'https://www.levi.com/US/en_US'],
    ['wrangler', 'https://www.wrangler.com'],
    ['lee', 'https://www.lee.com'],
  ]);

  // Extract product information from title/description
  private extractProductInfo(title: string, description?: string): ProductInfo {
    const text = `${title} ${description || ''}`.toLowerCase();
    
    // Extract brand
    let brand: string | undefined;
    for (const [brandName] of this.BRAND_STORES) {
      if (text.includes(brandName)) {
        brand = brandName;
        break;
      }
    }
    
    // Extract product keywords
    const fashionKeywords = [
      'dress', 'shirt', 'pants', 'jeans', 'skirt', 'jacket', 'coat', 'sweater', 
      'hoodie', 'shoes', 'boots', 'sneakers', 'heels', 'sandals', 'bag', 'purse',
      'jewelry', 'necklace', 'bracelet', 'earrings', 'watch', 'sunglasses',
      'top', 'blouse', 'cardigan', 'blazer', 'shorts', 'leggings', 'scarf'
    ];
    
    const keywords = fashionKeywords.filter(keyword => text.includes(keyword));
    
    // Clean product name (remove brand and common words)
    let productName = title
      .replace(/pinterest|pin|from|shop|buy|sale|discount/gi, '')
      .replace(new RegExp(brand || '', 'gi'), '')
      .trim();
    
    return {
      brand,
      productName,
      keywords,
    };
  }

  // Check if URL is from social media or image hosting
  private isSocialMediaUrl(url: string): boolean {
    const socialDomains = [
      'pinterest.com',
      'instagram.com',
      'facebook.com',
      'twitter.com',
      'tiktok.com',
      'imgur.com',
      'flickr.com',
      'unsplash.com',
      'pexels.com'
    ];
    
    return socialDomains.some(domain => url.includes(domain));
  }

  // Generate Google Shopping search URL
  private createGoogleShoppingUrl(productInfo: ProductInfo): string {
    const searchTerms = [
      productInfo.brand,
      productInfo.productName,
      ...productInfo.keywords
    ].filter(Boolean).join(' ');
    
    const encodedSearch = encodeURIComponent(searchTerms);
    return `https://www.google.com/search?tbm=shop&q=${encodedSearch}`;
  }

  // Generate Amazon search URL
  private createAmazonSearchUrl(productInfo: ProductInfo): string {
    const searchTerms = [
      productInfo.brand,
      productInfo.productName,
      ...productInfo.keywords
    ].filter(Boolean).join(' ');
    
    const encodedSearch = encodeURIComponent(searchTerms);
    return `https://www.amazon.com/s?k=${encodedSearch}&i=fashion`;
  }

  // Generate brand store search URL
  private createBrandStoreUrl(brand: string, productInfo: ProductInfo): string {
    const storeUrl = this.BRAND_STORES.get(brand.toLowerCase());
    if (!storeUrl) return '';
    
    // For most stores, we'll just go to their main page or women's section
    // In a real implementation, you'd add specific search functionality per store
    return storeUrl;
  }

  // Main method to resolve product URL
  async resolveProductUrl(
    originalUrl: string, 
    title: string, 
    description?: string
  ): Promise<UrlResolutionResult> {
    console.log('🔍 Resolving product URL:', originalUrl);
    
    try {
      // If it's already a direct store URL, use it
      if (!this.isSocialMediaUrl(originalUrl)) {
        const domain = new URL(originalUrl).hostname;
        if (domain.includes('amazon.') || domain.includes('ebay.') || 
            Array.from(this.BRAND_STORES.values()).some(store => store.includes(domain))) {
          return {
            success: true,
            url: originalUrl,
            method: 'direct',
            confidence: 0.9
          };
        }
      }
      
      // Extract product information
      const productInfo = this.extractProductInfo(title, description);
      console.log('📊 Extracted product info:', productInfo);
      
      // Try brand store first if we have a brand
      if (productInfo.brand && this.BRAND_STORES.has(productInfo.brand.toLowerCase())) {
        const brandStoreUrl = this.createBrandStoreUrl(productInfo.brand, productInfo);
        if (brandStoreUrl) {
          return {
            success: true,
            url: brandStoreUrl,
            method: 'brand_store',
            confidence: 0.8
          };
        }
      }
      
      // Fallback to Google Shopping
      const googleShoppingUrl = this.createGoogleShoppingUrl(productInfo);
      return {
        success: true,
        url: googleShoppingUrl,
        method: 'google_shopping',
        confidence: 0.6
      };
      
    } catch (error) {
      console.error('❌ Error resolving product URL:', error);
      
      // Last resort: Amazon search
      try {
        const productInfo = this.extractProductInfo(title, description);
        const amazonUrl = this.createAmazonSearchUrl(productInfo);
        return {
          success: true,
          url: amazonUrl,
          method: 'amazon',
          confidence: 0.4
        };
      } catch (fallbackError) {
        return {
          success: false,
          method: 'fallback',
          confidence: 0,
          error: 'Failed to resolve product URL'
        };
      }
    }
  }

  // Batch resolve multiple URLs (for search results)
  async resolveMultipleUrls(
    items: Array<{ url?: string; title: string; description?: string }>
  ): Promise<Array<UrlResolutionResult & { originalIndex: number }>> {
    const promises = items.map(async (item, index) => {
      if (!item.url) {
        return {
          success: false,
          method: 'fallback' as const,
          confidence: 0,
          error: 'No URL provided',
          originalIndex: index
        };
      }
      
      const result = await this.resolveProductUrl(item.url, item.title, item.description);
      return { ...result, originalIndex: index };
    });
    
    return Promise.all(promises);
  }

  // Get brand suggestions for search enhancement
  getBrandSuggestions(query: string): string[] {
    const lowerQuery = query.toLowerCase();
    return Array.from(this.BRAND_STORES.keys())
      .filter(brand => brand.includes(lowerQuery) || lowerQuery.includes(brand))
      .slice(0, 5);
  }

  // Check if a brand has a direct store
  hasBrandStore(brand: string): boolean {
    return this.BRAND_STORES.has(brand.toLowerCase());
  }
}

export const smartUrlService = new SmartUrlService();
export type { ProductInfo, UrlResolutionResult };