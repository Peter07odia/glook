import { FashionSearchResult, SearchResponse } from '../basicFashionSearch';
import { SearchProvider, SearchProviderType } from './index';
import { GoogleShoppingService, GoogleShoppingProduct } from '../googleShoppingService';
import { productURLAnalyzer, URLAnalysis } from '../productUrlAnalyzer';

export class GoogleShoppingProvider implements SearchProvider {
  readonly name = 'Google Shopping';
  readonly type: SearchProviderType = 'google_shopping';
  
  private googleShopping: GoogleShoppingService;
  private isInitialized = false;

  constructor() {
    this.googleShopping = new GoogleShoppingService();
  }

  private async ensureInitialized(): Promise<boolean> {
    if (this.isInitialized) {
      return true;
    }

    try {
      const isConfigured = await this.googleShopping.isConfigured();
      if (isConfigured) {
        this.isInitialized = true;
        return true;
      } else {
        console.warn('⚠️ Google Shopping API not configured properly');
        return false;
      }
    } catch (error) {
      console.error('❌ Failed to initialize Google Shopping provider:', error);
      return false;
    }
  }

  private mapGoogleProductToFashionResult(product: GoogleShoppingProduct, index: number): FashionSearchResult {
    const timestamp = Date.now();
    
    // Calculate pricing info
    let price: string | undefined;
    let originalPrice: string | undefined;
    let discount: number | undefined;

    if (product.salePrice && product.price) {
      // Product is on sale
      price = this.googleShopping.formatPrice(product.salePrice);
      originalPrice = this.googleShopping.formatPrice(product.price);
      discount = this.googleShopping.calculateDiscount(product.price, product.salePrice);
    } else if (product.price) {
      // Regular price
      price = this.googleShopping.formatPrice(product.price);
    }

    // Calculate relevance score based on fashion relevance
    const relevanceScore = this.calculateFashionRelevance(
      product.title,
      product.description || '',
      product.productTypes || [],
      product.googleProductCategory || ''
    );

    return {
      id: `google_shopping_${timestamp}_${index}`,
      title: product.title,
      brand: product.brand,
      price,
      originalPrice,
      image: product.imageLink,
      url: product.link,
      description: product.description || `${product.brand || 'Fashion'} product from Google Shopping`,
      source: 'web' as const,
      discount,
      isVideo: false,
      relevanceScore,
    };
  }

  private calculateFashionRelevance(
    title: string,
    description: string,
    productTypes: string[],
    googleCategory: string
  ): number {
    const combinedText = `${title} ${description} ${productTypes.join(' ')} ${googleCategory}`.toLowerCase();
    let relevanceScore = 0;

    // Fashion categories get high scores
    const fashionCategories = [
      'apparel', 'clothing', 'fashion', 'shoes', 'accessories',
      'jewelry', 'bags', 'handbags', 'footwear', 'outerwear'
    ];

    // Primary fashion keywords (high weight)
    const primaryKeywords = [
      'dress', 'shirt', 'pants', 'jeans', 'skirt', 'jacket', 'coat', 'sweater',
      'hoodie', 'shoes', 'boots', 'sneakers', 'heels', 'sandals', 'bag', 'purse',
      'top', 'blouse', 'cardigan', 'blazer', 'shorts', 'leggings', 'swimwear',
      'underwear', 'socks', 'hat', 'cap', 'scarf', 'gloves', 'belt'
    ];

    // Secondary fashion keywords (medium weight)
    const secondaryKeywords = [
      'jewelry', 'necklace', 'bracelet', 'earrings', 'watch', 'sunglasses',
      'fashion', 'style', 'clothing', 'apparel', 'outfit', 'wear', 'trendy',
      'collection', 'designer', 'boutique', 'accessories', 'casual', 'formal',
      'vintage', 'retro', 'modern', 'chic', 'elegant', 'sporty'
    ];

    // Quality/brand indicators (bonus points)
    const qualityIndicators = [
      'premium', 'luxury', 'designer', 'authentic', 'original',
      'new', 'latest', 'collection', 'limited edition', 'exclusive',
      'handmade', 'artisan', 'couture', 'runway', 'signature'
    ];

    // Negative keywords that reduce relevance
    const negativeKeywords = [
      'pattern', 'sewing', 'diy', 'tutorial', 'craft', 'fabric',
      'baby', 'toddler', 'infant', 'maternity', 'costume', 'cosplay',
      'replica', 'fake', 'knockoff', 'imitation'
    ];

    // Check for negative keywords first
    negativeKeywords.forEach(negative => {
      if (combinedText.includes(negative)) {
        relevanceScore -= 5; // Heavy penalty
      }
    });

    // Check Google product categories
    fashionCategories.forEach(category => {
      if (combinedText.includes(category)) {
        relevanceScore += 6; // Higher weight for categories
      }
    });

    // Score primary keywords
    primaryKeywords.forEach(keyword => {
      if (combinedText.includes(keyword)) {
        relevanceScore += 4; // Increased weight
      }
    });

    // Score secondary keywords
    secondaryKeywords.forEach(keyword => {
      if (combinedText.includes(keyword)) {
        relevanceScore += 2; // Increased weight
      }
    });

    // Bonus for quality indicators
    qualityIndicators.forEach(indicator => {
      if (combinedText.includes(indicator)) {
        relevanceScore += 1;
      }
    });

    // Bonus for having brand information
    if (combinedText.includes('brand') || productTypes.length > 0) {
      relevanceScore += 2;
    }

    // Bonus for fashion-specific product categories
    const categoryBonus = this.getCategorySpecificBonus(combinedText);
    relevanceScore += categoryBonus;

    // Convert to 0-1 scale with higher denominator for stricter scoring
    return Math.max(0, Math.min(1, relevanceScore / 25));
  }

  async searchFashion(query: string): Promise<SearchResponse> {
    const startTime = Date.now();

    try {
      console.log('🛍️ Google Shopping search for:', query);

      // Check if the provider is properly configured
      const isReady = await this.ensureInitialized();
      if (!isReady) {
        return this.getFallbackResults(query);
      }

      // Search for products
      const searchResponse = await this.googleShopping.searchProducts(query, 20);

      if (!searchResponse.products || searchResponse.products.length === 0) {
        return {
          success: false,
          results: [],
          total: 0,
          message: 'No products found in Google Shopping',
          searchType: 'web',
          metadata: {
            searchTime: Date.now() - startTime,
            sources: ['google_shopping'],
            totalResults: 0,
          },
        };
      }

      // Map Google Shopping products to our FashionSearchResult format with URL analysis
      const mappedProducts = searchResponse.products
        .map((product, index) => this.mapGoogleProductToFashionResult(product, index));
      
      // Analyze URLs to filter for actual products
      const urlAnalyzed = mappedProducts.map(item => {
        const analysis = item.url ? productURLAnalyzer.analyzeURL(item.url) : null;
        return { item, analysis };
      });
      
      console.log('🔍 URL Analysis Results:', {
        total: urlAnalyzed.length,
        products: urlAnalyzed.filter(({analysis}) => analysis?.isProduct).length,
        categories: urlAnalyzed.filter(({analysis}) => analysis && !analysis.isProduct).length
      });
      
      // Simplified filtering to get basic results working
      const allItems = urlAnalyzed.map(({item}) => item);
      console.log('🔄 Total items from Google Shopping:', allItems.length);
      
      // Only apply minimal filtering
      const filteredResults: FashionSearchResult[] = allItems
        .filter(item => item.relevanceScore >= 0.2) // Very low threshold
        .filter(item => item.title && item.title.length > 5) // Basic title check
        .sort((a, b) => {
          // Enhanced multi-criteria sorting with URL confidence
          const aUrlAnalysis = a.url ? productURLAnalyzer.analyzeURL(a.url) : null;
          const bUrlAnalysis = b.url ? productURLAnalyzer.analyzeURL(b.url) : null;
          
          const aScore = this.calculateOverallScore(a) + (aUrlAnalysis?.confidence || 0) * 0.2;
          const bScore = this.calculateOverallScore(b) + (bUrlAnalysis?.confidence || 0) * 0.2;
          
          return bScore - aScore;
        });
      
      // Skip upfront enrichment for faster display - enrichment will happen on-demand in product modal
      const results = filteredResults;

      console.log('✅ Google Shopping search completed:', results.length, 'product results (no upfront enrichment)');
      console.log('📊 Google Shopping filtering applied:', {
        originalCount: searchResponse.products?.length || 0,
        afterFiltering: filteredResults.length,
        finalResults: results.length,
        averageRelevance: results.length > 0 ? (results.reduce((sum, item) => sum + (item.relevanceScore || 0), 0) / results.length).toFixed(2) : 0
      });

      return {
        success: true,
        results,
        total: results.length,
        searchType: 'web',
        metadata: {
          searchTime: Date.now() - startTime,
          sources: ['google_shopping'],
          totalResults: results.length,
        },
      };

    } catch (error) {
      console.error('❌ Google Shopping search error:', error);
      
      // Provide specific error messages
      let errorMessage = 'Google Shopping search failed';
      if (error instanceof Error) {
        if (error.message.includes('authentication')) {
          errorMessage = 'Google Shopping authentication failed';
        } else if (error.message.includes('quota')) {
          errorMessage = 'Google Shopping API quota exceeded';
        } else if (error.message.includes('merchant')) {
          errorMessage = 'Google Merchant Center configuration error';
        }
      }

      return {
        success: false,
        results: [],
        total: 0,
        message: errorMessage,
        searchType: 'web',
        metadata: {
          searchTime: Date.now() - startTime,
          sources: ['google_shopping'],
          totalResults: 0,
        },
      };
    }
  }

  // Google Shopping doesn't support separate web/image/combined searches
  // These methods will delegate to the main search
  async searchFashionWeb(query: string): Promise<SearchResponse> {
    const response = await this.searchFashion(query);
    return {
      ...response,
      searchType: 'web',
    };
  }

  async searchFashionImages(query: string): Promise<SearchResponse> {
    const response = await this.searchFashion(query);
    // Filter to only include results with images and higher quality threshold
    const imageResults = response.results
      .filter(item => item.image)
      .filter(item => item.relevanceScore >= 0.7); // Even stricter for image search
    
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

  async searchFashionCombined(query: string): Promise<SearchResponse> {
    const response = await this.searchFashion(query);
    return {
      ...response,
      searchType: 'combined',
    };
  }

  private getFallbackResults(query: string): SearchResponse {
    const timestamp = Date.now();
    const mockItems: FashionSearchResult[] = [
      {
        id: `google_fallback_1_${timestamp}`,
        title: `${query} - Premium Fashion Collection`,
        brand: 'Designer Brand',
        price: '$89.99',
        originalPrice: '$149.99',
        image: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=400',
        url: 'https://example.com/google-item1',
        description: `High-quality ${query} from verified merchants`,
        source: 'web' as const,
        discount: 40,
        isVideo: false,
        relevanceScore: 0.95,
      },
      {
        id: `google_fallback_2_${timestamp}`,
        title: `Trending ${query} - Verified Sellers`,
        brand: 'Fashion Hub',
        price: '$59.99',
        image: 'https://images.unsplash.com/photo-1445205170230-053b83016050?w=400',
        url: 'https://example.com/google-item2',
        description: `Latest ${query} trends from trusted retailers`,
        source: 'web' as const,
        isVideo: false,
        relevanceScore: 0.85,
      },
    ];

    console.log('📋 Using Google Shopping fallback data for:', query);

    return {
      success: true,
      results: mockItems,
      total: mockItems.length,
      searchType: 'web',
      message: `Demo results for "${query}" (Configure Google Shopping API for real products)`,
      metadata: {
        searchTime: 100,
        sources: ['google_shopping_fallback'],
        totalResults: mockItems.length,
      },
    };
  }

  private calculateOverallScore(item: FashionSearchResult): number {
    let score = item.relevanceScore || 0;
    
    // Brand bonus
    if (item.brand) {
      score += 0.3;
      
      // Premium brand bonus
      if (this.isPremiumBrand(item.brand)) {
        score += 0.2;
      }
    }
    
    // Price information bonus
    if (item.price) {
      score += 0.2;
      
      // Sale/discount bonus
      if (item.discount && item.discount > 0) {
        score += 0.1;
      }
    }
    
    // Image quality bonus
    if (item.image) {
      score += 0.1;
    }
    
    // Description quality bonus
    if (item.description && item.description.length > 50) {
      score += 0.1;
    }
    
    return score;
  }
  
  private isPremiumBrand(brand: string): boolean {
    const premiumBrands = [
      'gucci', 'prada', 'louis vuitton', 'chanel', 'dior',
      'versace', 'armani', 'calvin klein', 'tommy hilfiger',
      'ralph lauren', 'nike', 'adidas', 'nordstrom', 'saks'
    ];
    
    return premiumBrands.some(premium => 
      brand.toLowerCase().includes(premium)
    );
  }
  
  private getCategorySpecificBonus(text: string): number {
    const categories = [
      { keywords: ['dress', 'gown', 'frock'], bonus: 3 },
      { keywords: ['jeans', 'denim'], bonus: 2.5 },
      { keywords: ['sneakers', 'running shoes', 'athletic shoes'], bonus: 2.5 },
      { keywords: ['handbag', 'tote', 'clutch', 'crossbody'], bonus: 2 },
      { keywords: ['jacket', 'blazer', 'coat'], bonus: 2 },
      { keywords: ['luxury', 'designer', 'high-end'], bonus: 1.5 },
    ];

    let bonus = 0;
    categories.forEach(category => {
      if (category.keywords.some(keyword => text.includes(keyword))) {
        bonus += category.bonus;
      }
    });

    return bonus;
  }

  private passesQualityCheck(item: FashionSearchResult): boolean {
    // Title quality check
    if (!item.title || item.title.length < 10) {
      return false;
    }
    
    // Check for suspicious pricing
    if (item.price) {
      const priceNum = parseFloat(item.price.replace(/[^\d.]/g, ''));
      if (priceNum < 5 || priceNum > 3000) {
        return false; // Suspiciously low or high
      }
    }
    
    // Title spam check
    const title = item.title.toLowerCase();
    const spamIndicators = [
      'wholesale', 'bulk buy', 'lot of', 'clearance sale',
      'liquidation', 'going out of business', 'fire sale',
      'replica', 'fake', 'knockoff', 'copy', 'imitation',
      'men\'s clothing -', 'women\'s clothing -', 'category:', 'browse'
    ];
    
    if (spamIndicators.some(spam => title.includes(spam))) {
      return false;
    }
    
    // URL quality check - more lenient to allow category pages with product info
    if (item.url) {
      const urlAnalysis = productURLAnalyzer.analyzeURL(item.url);
      if (!urlAnalysis.isProduct && urlAnalysis.confidence < 0.1) {
        return false; // Only filter out very poor URLs
      }
    }
    
    // More lenient description requirements
    if (!item.description || item.description.length < 10) {
      // Allow items with brand, price, or decent URL
      const hasBrand = Boolean(item.brand);
      const hasPrice = Boolean(item.price);
      const hasDecentURL = item.url && productURLAnalyzer.analyzeURL(item.url).confidence > 0.3;
      return hasBrand || hasPrice || hasDecentURL;
    }
    
    return true;
  }
}