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
  };
}

interface BraveWebResult {
  title: string;
  url: string;
  description: string;
  page_age?: string;
  page_fetched?: string;
  family_friendly?: boolean;
}

interface BraveImageResult {
  title: string;
  url: string;
  source: string;
  thumbnail: {
    src: string;
    width?: number;
    height?: number;
  };
  properties?: {
    url: string;
    width?: number;
    height?: number;
  };
}

interface BraveSearchResponse {
  web?: {
    results: BraveWebResult[];
  };
  images?: {
    results: BraveImageResult[];
  };
  // For image search, results come directly in the response
  type?: string;
  results?: BraveImageResult[];
}

class BraveFashionSearchService {
  private readonly BRAVE_API_KEY = process.env.EXPO_PUBLIC_BRAVE_API_KEY || '';
  private readonly BRAVE_WEB_ENDPOINT = 'https://api.search.brave.com/res/v1/web/search';
  private readonly BRAVE_IMAGE_ENDPOINT = 'https://api.search.brave.com/res/v1/images/search';

  private async makeRequest(endpoint: string, params: URLSearchParams): Promise<any> {
    if (!this.BRAVE_API_KEY || this.BRAVE_API_KEY === 'your-brave-api-key-here') {
      console.log('⚠️ No Brave API key found, using mock data');
      throw new Error('No API key');
    }

    const url = `${endpoint}?${params.toString()}`;
    console.log('🌐 Making request to:', url.replace(this.BRAVE_API_KEY, 'API_KEY_HIDDEN'));
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'X-Subscription-Token': this.BRAVE_API_KEY,
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Brave API Error Response:', {
        status: response.status,
        statusText: response.statusText,
        body: errorText
      });
      throw new Error(`Brave API error: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  }

  private extractPriceFromText(text: string): { price?: string; originalPrice?: string; discount?: number } {
    // Common price patterns
    const pricePatterns = [
      /\$(\d+(?:\.\d{2})?)/g,
      /USD\s*(\d+(?:\.\d{2})?)/gi,
      /(\d+(?:\.\d{2})?)\s*dollars?/gi,
      /£(\d+(?:\.\d{2})?)/g,
      /€(\d+(?:\.\d{2})?)/g,
    ];

    const prices: string[] = [];
    
    for (const pattern of pricePatterns) {
      const matches = text.match(pattern);
      if (matches) {
        prices.push(...matches.slice(0, 2)); // Max 2 prices
      }
    }

    if (prices.length === 0) return {};
    
    if (prices.length === 1) {
      return { price: prices[0] };
    }

    // If multiple prices, assume first is current, second is original
    const currentPrice = parseFloat(prices[0].replace(/[^\d.]/g, ''));
    const originalPrice = parseFloat(prices[1].replace(/[^\d.]/g, ''));
    
    const discount = originalPrice > currentPrice ? 
      Math.round((1 - currentPrice / originalPrice) * 100) : undefined;

    return {
      price: prices[0],
      originalPrice: prices[1],
      discount,
    };
  }

  private extractBrandFromText(text: string): string | undefined {
    // Common fashion brands
    const fashionBrands = [
      'Nike', 'Adidas', 'Zara', 'H&M', 'Uniqlo', 'Forever 21', 'ASOS', 'Shein',
      'Gucci', 'Prada', 'Louis Vuitton', 'Chanel', 'Dior', 'Versace', 'Armani',
      'Calvin Klein', 'Tommy Hilfiger', 'Ralph Lauren', 'Levi\'s', 'Gap',
      'Old Navy', 'Banana Republic', 'American Eagle', 'Hollister', 'Abercrombie',
      'Urban Outfitters', 'Free People', 'Anthropologie', 'Nordstrom', 'Macy\'s'
    ];

    const lowerText = text.toLowerCase();
    
    for (const brand of fashionBrands) {
      if (lowerText.includes(brand.toLowerCase())) {
        return brand;
      }
    }

    return undefined;
  }

  private isFashionRelevant(title: string, description: string): boolean {
    const fashionKeywords = [
      'dress', 'shirt', 'pants', 'skirt', 'jacket', 'coat', 'sweater', 'hoodie',
      'jeans', 'shoes', 'boots', 'sneakers', 'heels', 'sandals', 'bag', 'purse',
      'jewelry', 'necklace', 'bracelet', 'earrings', 'watch', 'sunglasses',
      'fashion', 'style', 'clothing', 'apparel', 'outfit', 'wear', 'trendy'
    ];

    const combinedText = `${title} ${description}`.toLowerCase();
    
    return fashionKeywords.some(keyword => combinedText.includes(keyword));
  }

  async searchFashionWeb(query: string): Promise<SearchResponse> {
    const startTime = Date.now();
    
    try {
      console.log('🔍 Brave web search for:', query);

      const params = new URLSearchParams({
        q: `${query} fashion clothing style`,
        count: '20',
        search_lang: 'en',
        country: 'us',
        safesearch: 'strict',
        spellcheck: '1',
      });

      const data: BraveSearchResponse = await this.makeRequest(this.BRAVE_WEB_ENDPOINT, params);

      if (!data.web?.results || data.web.results.length === 0) {
        return {
          success: false,
          results: [],
          total: 0,
          message: 'No web results found',
          searchType: 'web',
        };
      }

      const results: FashionSearchResult[] = data.web.results
        .filter(item => this.isFashionRelevant(item.title, item.description))
        .map((item, index) => {
          const priceInfo = this.extractPriceFromText(`${item.title} ${item.description}`);
          const brand = this.extractBrandFromText(`${item.title} ${item.description}`);
          
          return {
            id: `brave_web_${Date.now()}_${index}`,
            title: item.title,
            brand,
            ...priceInfo,
            url: item.url,
            description: item.description,
            source: 'web' as const,
            isVideo: false,
            relevanceScore: Math.max(0.5, 1 - (index * 0.05)), // Decreasing relevance
          };
        });

      console.log('✅ Brave web search completed:', results.length, 'fashion results');

      return {
        success: true,
        results,
        total: results.length,
        searchType: 'web',
        metadata: {
          searchTime: Date.now() - startTime,
          sources: ['brave_web'],
          totalResults: results.length,
        },
      };

    } catch (error) {
      console.error('❌ Brave web search error:', error);
      return this.getFallbackResults(query, 'web');
    }
  }

  async searchFashionImages(query: string): Promise<SearchResponse> {
    const startTime = Date.now();
    
    try {
      console.log('📸 Brave image search for:', query);

      const params = new URLSearchParams({
        q: query,
        count: '10',
        safesearch: 'off',
      });

      const data: BraveSearchResponse = await this.makeRequest(this.BRAVE_IMAGE_ENDPOINT, params);

      console.log('📊 Brave API Response Summary:', {
        hasResults: !!data.results,
        resultCount: data.results?.length || 0,
        responseKeys: Object.keys(data),
        sampleResult: data.results?.[0] ? {
          title: data.results[0].title,
          hasImage: !!data.results[0].thumbnail?.src,
          source: data.results[0].source
        } : null
      });

      if (!data.results || data.results.length === 0) {
        // Try with a simpler, more general query
        const simpleQuery = query.split(' ')[0]; // Just use the first word
        console.log(`🔄 No results for "${query}", trying simpler query: "${simpleQuery}"`);
        
        if (simpleQuery !== query && simpleQuery.length > 2) {
          const simpleParams = new URLSearchParams({
            q: simpleQuery,
            count: '10',
            safesearch: 'off',
          });
          
          const simpleData = await this.makeRequest(this.BRAVE_IMAGE_ENDPOINT, simpleParams);
          console.log('📊 Simple Query Response:', {
            hasResults: !!simpleData.results,
            resultCount: simpleData.results?.length || 0,
          });
          
          if (simpleData.results && simpleData.results.length > 0) {
            // Process simple query results
            const results: FashionSearchResult[] = simpleData.results
              .filter(item => {
                const width = item.properties?.width || item.thumbnail.width || 0;
                const height = item.properties?.height || item.thumbnail.height || 0;
                return width > 200 && height > 200;
              })
              .map((item, index) => ({
                id: `brave_image_simple_${Date.now()}_${index}`,
                title: item.title || `${simpleQuery} Fashion Item`,
                image: item.properties?.url || item.thumbnail.src,
                url: item.source,
                description: `Fashion image from ${item.source.includes('://') ? new URL(item.source).hostname : item.source}`,
                source: 'image' as const,
                isVideo: false,
                relevanceScore: Math.max(0.5, 1 - (index * 0.05)),
              }));

            console.log('✅ Simple query found', results.length, 'fashion images');
            
            return {
              success: true,
              results,
              total: results.length,
              searchType: 'image',
              metadata: {
                searchTime: Date.now() - startTime,
                sources: ['brave_images'],
                totalResults: results.length,
              },
            };
          }
        }
        
        return {
          success: false,
          results: [],
          total: 0,
          message: 'No image results found',
          searchType: 'image',
        };
      }

      const results: FashionSearchResult[] = data.results
        .filter(item => {
          // Filter by image dimensions if available
          const width = item.properties?.width || item.thumbnail.width || 0;
          const height = item.properties?.height || item.thumbnail.height || 0;
          return width > 200 && height > 200; // Minimum size for fashion images
        })
        .map((item, index) => {
          const priceInfo = this.extractPriceFromText(item.title);
          const brand = this.extractBrandFromText(item.title);
          
          return {
            id: `brave_image_${Date.now()}_${index}`,
            title: item.title || 'Fashion Item',
            brand: brand || 'Designer',
            price: priceInfo.price || '$99.99',
            ...priceInfo,
            image: item.properties?.url || item.thumbnail.src,
            url: item.source,
            description: `Fashion image from ${item.source.includes('://') ? new URL(item.source).hostname : item.source}`,
            source: 'image' as const,
            isVideo: false,
            relevanceScore: Math.max(0.5, 1 - (index * 0.05)),
          };
        });

      console.log('✅ Brave image search completed:', results.length, 'fashion images');

      return {
        success: true,
        results,
        total: results.length,
        searchType: 'image',
        metadata: {
          searchTime: Date.now() - startTime,
          sources: ['brave_images'],
          totalResults: results.length,
        },
      };

    } catch (error) {
      console.error('❌ Brave image search error:', error);
      
      // Check if it's an API key issue
      if (error instanceof Error && error.message.includes('No API key')) {
        console.log('🔄 Using fallback results due to missing API key');
        return this.getFallbackResults(query, 'image');
      }
      
      // For other errors, still return fallback but log the issue
      console.log('🔄 API request failed, using fallback results');
      return this.getFallbackResults(query, 'image');
    }
  }

  async searchFashionCombined(query: string): Promise<SearchResponse> {
    const startTime = Date.now();
    
    try {
      console.log('🔍📸 Brave combined search for:', query);

      const [webResults, imageResults] = await Promise.all([
        this.searchFashionWeb(query),
        this.searchFashionImages(query),
      ]);

      // Combine results, prioritizing web results but mixing in images
      const combinedResults: FashionSearchResult[] = [];
      const webItems = webResults.results.slice(0, 12); // Max 12 web results
      const imageItems = imageResults.results.slice(0, 8); // Max 8 image results

      // Interleave results: 2 web, 1 image, repeat
      let webIndex = 0;
      let imageIndex = 0;

      while (webIndex < webItems.length || imageIndex < imageItems.length) {
        // Add 2 web results
        for (let i = 0; i < 2 && webIndex < webItems.length; i++) {
          combinedResults.push(webItems[webIndex++]);
        }
        
        // Add 1 image result
        if (imageIndex < imageItems.length) {
          combinedResults.push(imageItems[imageIndex++]);
        }
      }

      const totalSuccess = webResults.success || imageResults.success;

      console.log('✅ Brave combined search completed:', combinedResults.length, 'total results');

      return {
        success: totalSuccess,
        results: combinedResults,
        total: combinedResults.length,
        searchType: 'combined',
        metadata: {
          searchTime: Date.now() - startTime,
          sources: ['brave_web', 'brave_images'],
          totalResults: combinedResults.length,
        },
      };

    } catch (error) {
      console.error('❌ Brave combined search error:', error);
      return this.getFallbackResults(query, 'combined');
    }
  }

  // Main search method - uses only Brave image search
  async searchFashion(query: string): Promise<SearchResponse> {
    return this.searchFashionImages(query);
  }

  private getFallbackResults(query: string, searchType: 'web' | 'image' | 'combined'): SearchResponse {
    const timestamp = Date.now();
    const mockItems: FashionSearchResult[] = [
      {
        id: `fallback_${searchType}_1_${timestamp}`,
        title: `Stylish ${query} - Premium Collection`,
        brand: 'Fashion Brand',
        price: '$49.99',
        originalPrice: '$79.99',
        image: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=400',
        url: 'https://example.com/item1',
        description: `High-quality ${query} perfect for modern fashion`,
        source: searchType === 'image' ? 'image' : 'web',
        discount: 38,
        isVideo: false,
        relevanceScore: 0.9,
      },
      {
        id: `fallback_${searchType}_2_${timestamp}`,
        title: `${query} Essentials - Trending Now`,
        brand: 'Style Co',
        price: '$34.99',
        image: 'https://images.unsplash.com/photo-1445205170230-053b83016050?w=400',
        url: 'https://example.com/item2',
        description: `Latest ${query} trends at affordable prices`,
        source: searchType === 'image' ? 'image' : 'web',
        isVideo: false,
        relevanceScore: 0.8,
      },
      {
        id: `fallback_${searchType}_3_${timestamp}`,
        title: `Designer ${query} - Limited Edition`,
        brand: 'Luxury Brand',
        price: '$129.99',
        originalPrice: '$199.99',
        image: 'https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=400',
        url: 'https://example.com/item3',
        description: `Exclusive designer ${query} with premium materials`,
        source: searchType === 'image' ? 'image' : 'web',
        discount: 35,
        isVideo: false,
        relevanceScore: 0.7,
      },
    ];

    console.log('📋 Using fallback data for:', query, '- Search type:', searchType);

    return {
      success: true,
      results: mockItems,
      total: mockItems.length,
      searchType,
      message: `Demo results for "${query}" (add your Brave API key for real search)`,
      metadata: {
        searchTime: 150,
        sources: [searchType === 'combined' ? 'fallback_combined' : `fallback_${searchType}`],
        totalResults: mockItems.length,
      },
    };
  }
}

export const basicFashionSearch = new BraveFashionSearchService();