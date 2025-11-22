// Product URL Analysis Service
// Determines if a URL points to a specific product vs category/landing page

export interface URLAnalysis {
  isProduct: boolean;
  confidence: number; // 0-1 score
  indicators: string[];
  siteName?: string;
  extractedData?: {
    productId?: string;
    category?: string;
    brand?: string;
  };
}

export interface ProductURLPattern {
  domain: string;
  productPatterns: RegExp[];
  categoryPatterns: RegExp[];
  idExtractors: RegExp[];
  brandName: string;
}

export class ProductURLAnalyzer {
  private patterns: ProductURLPattern[] = [
    // Amazon
    {
      domain: 'amazon.com',
      productPatterns: [
        /\/dp\/[A-Z0-9]{10}/i,           // /dp/B08N123456
        /\/gp\/product\/[A-Z0-9]{10}/i,  // /gp/product/B08N123456
        /\/exec\/obidos\/ASIN\/[A-Z0-9]{10}/i
      ],
      categoryPatterns: [
        /\/s\?/i,                        // Search results
        /\/b\?/i,                        // Browse nodes
        /\/fashion\/[^/]*$/i,            // Category pages
        /\/clothing-shoes-jewelry/i
      ],
      idExtractors: [/\/dp\/([A-Z0-9]{10})/i, /\/gp\/product\/([A-Z0-9]{10})/i],
      brandName: 'Amazon'
    },
    
    // Zara
    {
      domain: 'zara.com',
      productPatterns: [
        /\/[a-z]{2}\/p\/[^\/]+\?/i,      // /us/p/product-name?v=123456
        /\/product\/\d+/i,               // /product/12345678
        /\/[a-z-]+\?\d+=/i               // /dress-name?v=12345
      ],
      categoryPatterns: [
        /\/[a-z]{2}\/category\/\d+/i,    // /us/category/1234
        /\/[a-z]{2}\/search\?/i,         // /us/search?
        /\/[a-z]{2}\/[^\/]+\/?$/i        // /us/woman/ 
      ],
      idExtractors: [/v=(\d+)/i, /product\/(\d+)/i],
      brandName: 'Zara'
    },
    
    // H&M
    {
      domain: 'hm.com',
      productPatterns: [
        /\/[a-z]{2}_[a-z]{2}\/productpage\.\d+\.html/i,  // /en_us/productpage.123456.html
        /\/product\/[^\/]+$/i                             // /product/dress-name
      ],
      categoryPatterns: [
        /\/[a-z]{2}_[a-z]{2}\/[^\/]+\/?$/i,              // /en_us/women/
        /\/search-results\.html/i,                        // Search results
        /\/category\//i
      ],
      idExtractors: [/productpage\.(\d+)\.html/i],
      brandName: 'H&M'
    },
    
    // Nike
    {
      domain: 'nike.com',
      productPatterns: [
        /\/[a-z\-]+-\/[A-Z0-9\-]+/i,     // /air-jordan-1/DZ5485-612
        /\/t\/[^\/]+\/[A-Z0-9\-]+/i       // /t/product-name/ABC123-456
      ],
      categoryPatterns: [
        /\/[a-z\-]+\/?$/i,                // /mens-shoes/
        /\/w\?/i,                         // Search/filter pages
        /\/browse\//i
      ],
      idExtractors: [/\/([A-Z0-9\-]+)$/i],
      brandName: 'Nike'
    },
    
    // Adidas  
    {
      domain: 'adidas.com',
      productPatterns: [
        /\/[a-z\-]+-\/[A-Z0-9_\-]+\.html/i,  // /product-name/ABC123_456.html
        /\/[a-z\-]+\/[A-Z0-9_\-]+/i           // /category/ABC123_456
      ],
      categoryPatterns: [
        /\/[a-z\-]+\/?$/i,                    // /mens-shoes/
        /\/plp\//i,                           // Product listing pages
        /\/search\?/i
      ],
      idExtractors: [/\/([A-Z0-9_\-]+)\.html$/i, /\/([A-Z0-9_\-]+)$/i],
      brandName: 'Adidas'
    },
    
    // Nordstrom
    {
      domain: 'nordstrom.com',
      productPatterns: [
        /\/product\/[^\/]+\?/i,               // /product/product-name?color=
        /\/s\/[^\/]+\/\d+/i                   // /s/product-name/12345
      ],
      categoryPatterns: [
        /\/browse\//i,                        // Browse categories
        /\/c\//i,                            // Category pages
        /\/search\?/i                        // Search results
      ],
      idExtractors: [/\/s\/[^\/]+\/(\d+)/i],
      brandName: 'Nordstrom'
    },
    
    // Macy's
    {
      domain: 'macys.com',
      productPatterns: [
        /\/product\/[^\/]+\/ID\/\d+/i,        // /product/name/ID/12345
        /\/p\/\d+/i                           // /p/12345
      ],
      categoryPatterns: [
        /\/shop\/[^\/]+\/?$/i,                // /shop/womens-clothing/
        /\/search\/?\?/i                      // Search pages
      ],
      idExtractors: [/\/ID\/(\d+)/i, /\/p\/(\d+)/i],
      brandName: "Macy's"
    },
    
    // J.Crew
    {
      domain: 'jcrew.com',
      productPatterns: [
        /\/p\/[A-Z]\d+/i,                     // /p/K1234
        /\/[^\/]+\/[A-Z]\d+/i                 // /mens-clothing/K1234
      ],
      categoryPatterns: [
        /\/c\/[^\/]+/i,                       // /c/mens-clothing
        /\/plp\//i,                           // Product listing
        /\/search\?/i
      ],
      idExtractors: [/\/([A-Z]\d+)/i],
      brandName: 'J.Crew'
    },
    
    // ASOS
    {
      domain: 'asos.com',
      productPatterns: [
        /\/prd\/\d+/i                         // /prd/123456
      ],
      categoryPatterns: [
        /\/[a-z\-]+\/cat\/?\?/i,              // /womens-clothing/cat/?
        /\/search\/?\?/i                      // Search pages
      ],
      idExtractors: [/\/prd\/(\d+)/i],
      brandName: 'ASOS'
    },
    
    // Fashion Nova
    {
      domain: 'fashionnova.com',
      productPatterns: [
        /\/products\/[^\/]+$/i,               // /products/product-name
        /\/collections\/[^\/]+\/products\/[^\/]+$/i  // /collections/category/products/product-name
      ],
      categoryPatterns: [
        /\/collections\/[^\/]+\/?$/i,         // /collections/category/
        /\/search\?/i,                        // Search pages
        /\/$/i                                // Homepage
      ],
      idExtractors: [/\/products\/([^\/\?]+)/i],
      brandName: 'Fashion Nova'
    }
  ];

  // Generic product indicators (work across all sites)
  private genericProductIndicators = [
    // URL patterns
    /product/i,
    /item/i,
    /p\/[A-Z0-9]/i,
    /\/dp\//i,
    /\.html$/i,
    /\?.*=.*\d/i,  // Query params with IDs
    
    // Product ID patterns
    /[A-Z]{1,3}\d{3,}/,     // ABC123, K1234
    /\d{6,}/,               // 123456789
    /-\d{3,}-/,             // -123-, -4567-
    /[A-Z0-9]{8,}/          // B08N123456
  ];

  private genericCategoryIndicators = [
    /\/search\?/i,
    /\/browse/i,
    /\/category/i,
    /\/c\//i,
    /\/shop\//i,
    /\/plp\//i,
    /\/collection/i,
    /\/filter/i,
    /\/results/i
  ];

  /**
   * Normalize URL to ensure it has a valid protocol
   */
  private normalizeUrl(url: string): string {
    if (!url) {
      throw new Error('URL is required');
    }

    // Remove any leading/trailing whitespace
    url = url.trim();

    // If URL already has a protocol, return as-is
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }

    // If URL starts with //, add https:
    if (url.startsWith('//')) {
      return 'https:' + url;
    }

    // If URL is just a domain or path, add https://
    if (!url.includes('://')) {
      // Check if it looks like a domain (contains a dot but no slash at the beginning)
      if (url.includes('.') && !url.startsWith('/')) {
        return 'https://' + url;
      }
      // If it starts with a slash, it's a relative path - can't analyze
      if (url.startsWith('/')) {
        throw new Error('Relative URLs cannot be analyzed without a base URL');
      }
      // Default to adding https://
      return 'https://' + url;
    }

    return url;
  }

  analyzeURL(url: string): URLAnalysis {
    try {
      // Normalize URL to ensure it has a protocol
      const normalizedUrl = this.normalizeUrl(url);
      const urlObj = new URL(normalizedUrl);
      const domain = urlObj.hostname.toLowerCase();
      const pathname = urlObj.pathname;
      const search = urlObj.search;
      
      // Find matching site pattern
      const sitePattern = this.patterns.find(p => domain.includes(p.domain));
      
      let isProduct = false;
      let confidence = 0;
      const indicators: string[] = [];
      let extractedData: URLAnalysis['extractedData'] = {};
      
      if (sitePattern) {
        // Site-specific analysis
        const result = this.analyzeSiteSpecific(normalizedUrl, sitePattern);
        isProduct = result.isProduct;
        confidence = result.confidence;
        indicators.push(...result.indicators);
        extractedData = { ...extractedData, ...result.extractedData };
        extractedData.brand = sitePattern.brandName;
      } else {
        // Generic analysis
        const result = this.analyzeGeneric(normalizedUrl);
        isProduct = result.isProduct;
        confidence = result.confidence;
        indicators.push(...result.indicators);
      }
      
      return {
        isProduct,
        confidence,
        indicators,
        siteName: sitePattern?.brandName || this.extractSiteName(domain),
        extractedData
      };
      
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.warn(`URL analysis failed for "${url}":`, errorMessage);
      
      return {
        isProduct: false,
        confidence: 0,
        indicators: ['invalid_url', `error: ${errorMessage}`],
        siteName: 'Unknown'
      };
    }
  }

  private analyzeSiteSpecific(url: string, pattern: ProductURLPattern): URLAnalysis {
    const urlObj = new URL(url);
    const fullPath = urlObj.pathname + urlObj.search;
    
    let isProduct = false;
    let confidence = 0;
    const indicators: string[] = [];
    const extractedData: URLAnalysis['extractedData'] = {};
    
    // Check product patterns
    for (const productPattern of pattern.productPatterns) {
      if (productPattern.test(fullPath)) {
        isProduct = true;
        confidence += 0.4;
        indicators.push(`product_pattern_${productPattern.source}`);
        
        // Extract product ID
        for (const extractor of pattern.idExtractors) {
          const match = fullPath.match(extractor);
          if (match && match[1]) {
            extractedData.productId = match[1];
            confidence += 0.2;
            indicators.push('product_id_extracted');
            break;
          }
        }
        break;
      }
    }
    
    // Check category patterns (negative indicators)
    for (const categoryPattern of pattern.categoryPatterns) {
      if (categoryPattern.test(fullPath)) {
        isProduct = false;
        confidence = Math.max(0, confidence - 0.3);
        indicators.push(`category_pattern_${categoryPattern.source}`);
        break;
      }
    }
    
    // Additional scoring
    if (!isProduct) {
      // Check for generic product indicators
      const genericResult = this.analyzeGeneric(url);
      if (genericResult.isProduct && genericResult.confidence > 0.3) {
        isProduct = true;
        confidence = Math.min(0.6, genericResult.confidence); // Cap at 0.6 for generic
        indicators.push('generic_product_indicators');
      }
    }
    
    return {
      isProduct,
      confidence: Math.min(1, confidence),
      indicators,
      extractedData
    };
  }

  private analyzeGeneric(url: string): URLAnalysis {
    const urlObj = new URL(url);
    const fullPath = urlObj.pathname + urlObj.search;
    
    let productScore = 0;
    let categoryScore = 0;
    const indicators: string[] = [];
    
    // Check generic product indicators
    for (const indicator of this.genericProductIndicators) {
      if (indicator.test(fullPath)) {
        productScore += 0.15;
        indicators.push(`generic_product_${indicator.source}`);
      }
    }
    
    // Check generic category indicators  
    for (const indicator of this.genericCategoryIndicators) {
      if (indicator.test(fullPath)) {
        categoryScore += 0.2;
        indicators.push(`generic_category_${indicator.source}`);
      }
    }
    
    // Additional heuristics
    const pathSegments = urlObj.pathname.split('/').filter(s => s.length > 0);
    
    // Long paths often indicate specific products
    if (pathSegments.length >= 3) {
      productScore += 0.1;
      indicators.push('deep_path');
    }
    
    // Query parameters often indicate specific products
    if (urlObj.search.length > 10) {
      productScore += 0.1;
      indicators.push('query_params');
    }
    
    // File extensions suggest product pages
    if (/\.(html|htm|php|aspx)$/i.test(urlObj.pathname)) {
      productScore += 0.15;
      indicators.push('file_extension');
    }
    
    const isProduct = productScore > categoryScore && productScore > 0.2;
    const confidence = Math.min(1, Math.max(productScore - categoryScore, 0));
    
    return {
      isProduct,
      confidence,
      indicators
    };
  }

  private extractSiteName(domain: string): string {
    // Remove www. and common TLDs to get brand name
    return domain
      .replace(/^www\./, '')
      .replace(/\.(com|net|org|co\.uk|de|fr)$/, '')
      .split('.')[0]
      .replace(/[^a-zA-Z]/g, '')
      .toLowerCase();
  }

  // Batch analyze multiple URLs
  analyzeURLs(urls: string[]): URLAnalysis[] {
    return urls.map(url => this.analyzeURL(url));
  }

  // Filter URLs to get only high-confidence products
  filterProductURLs(urls: string[], minConfidence: number = 0.4): Array<{url: string, analysis: URLAnalysis}> {
    return urls
      .map(url => ({ url, analysis: this.analyzeURL(url) }))
      .filter(item => item.analysis.isProduct && item.analysis.confidence >= minConfidence)
      .sort((a, b) => b.analysis.confidence - a.analysis.confidence);
  }
}

// Export singleton instance
export const productURLAnalyzer = new ProductURLAnalyzer();