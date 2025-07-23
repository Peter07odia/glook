import { FashionSearchResult, SearchResponse } from '../basicFashionSearch';
import { SearchProvider, SearchProviderType } from './index';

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
  type?: string;
  results?: BraveImageResult[];
}

export class BraveSearchProvider implements SearchProvider {
  readonly name = 'Brave Search';
  readonly type: SearchProviderType = 'brave';
  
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
    const pricePatterns = [
      { pattern: /\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g, currency: '$' },
      { pattern: /USD\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi, currency: '$' },
      { pattern: /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*USD/gi, currency: '$' },
      { pattern: /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*dollars?/gi, currency: '$' },
      { pattern: /£(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g, currency: '£' },
      { pattern: /GBP\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi, currency: '£' },
      { pattern: /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*GBP/gi, currency: '£' },
      { pattern: /€(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g, currency: '€' },
      { pattern: /EUR\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi, currency: '€' },
      { pattern: /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*EUR/gi, currency: '€' },
      { pattern: /¥(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g, currency: '¥' },
      { pattern: /CAD\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi, currency: 'CAD$' },
      { pattern: /AUD\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi, currency: 'AUD$' },
      { pattern: /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/g, currency: '$' },
    ];

    const foundPrices: Array<{ value: string; numeric: number; currency: string }> = [];
    
    for (const { pattern, currency } of pricePatterns) {
      const matches = Array.from(text.matchAll(pattern));
      for (const match of matches) {
        const priceStr = match[1] || match[0];
        const numericValue = parseFloat(priceStr.replace(/[^\d.]/g, ''));
        
        if (numericValue >= 1 && numericValue <= 10000) {
          // Ensure consistent currency formatting with proper symbols
          let formattedPrice: string;
          if (currency === '$') {
            formattedPrice = `$${numericValue.toFixed(2).replace(/\.00$/, '')}`;
          } else {
            formattedPrice = currency + numericValue.toFixed(2).replace(/\.00$/, '');
          }
          foundPrices.push({
            value: formattedPrice,
            numeric: numericValue,
            currency
          });
        }
      }
    }

    if (foundPrices.length === 0) return {};
    
    const uniquePrices = foundPrices
      .filter((price, index, self) => 
        index === self.findIndex(p => p.numeric === price.numeric)
      )
      .sort((a, b) => a.numeric - b.numeric);
    
    if (uniquePrices.length === 1) {
      return { price: uniquePrices[0].value };
    }

    const saleKeywords = ['was', 'orig', 'original', 'msrp', 'retail', 'sale', 'now', 'reduced'];
    const hasSaleContext = saleKeywords.some(keyword => 
      text.toLowerCase().includes(keyword)
    );
    
    if (hasSaleContext && uniquePrices.length >= 2) {
      const currentPrice = uniquePrices[0];
      const originalPrice = uniquePrices[uniquePrices.length - 1];
      
      const discount = Math.round((1 - currentPrice.numeric / originalPrice.numeric) * 100);
      
      return {
        price: currentPrice.value,
        originalPrice: originalPrice.value,
        discount: discount > 0 ? discount : undefined,
      };
    }
    
    return { price: uniquePrices[0].value };
  }

  private extractBrandFromText(text: string): string | undefined {
    const fashionBrands = [
      { name: 'Nike', variations: ['nike', 'just do it'] },
      { name: 'Adidas', variations: ['adidas', 'three stripes'] },
      { name: 'Puma', variations: ['puma'] },
      { name: 'Under Armour', variations: ['under armour', 'underarmour', 'ua'] },
      { name: 'Reebok', variations: ['reebok'] },
      { name: 'Zara', variations: ['zara'] },
      { name: 'H&M', variations: ['h&m', 'hm', 'hennes mauritz'] },
      { name: 'Uniqlo', variations: ['uniqlo'] },
      { name: 'Forever 21', variations: ['forever 21', 'forever21', 'f21'] },
      { name: 'Shein', variations: ['shein', 'she in'] },
      { name: 'Gucci', variations: ['gucci'] },
      { name: 'Prada', variations: ['prada'] },
      { name: 'Louis Vuitton', variations: ['louis vuitton', 'lv', 'vuitton'] },
      { name: 'Chanel', variations: ['chanel', 'coco chanel'] },
      { name: 'Dior', variations: ['dior', 'christian dior'] },
      { name: 'Versace', variations: ['versace'] },
      { name: 'Armani', variations: ['armani', 'giorgio armani'] },
      { name: 'Calvin Klein', variations: ['calvin klein', 'ck', 'calvin'] },
      { name: 'Tommy Hilfiger', variations: ['tommy hilfiger', 'tommy', 'hilfiger'] },
      { name: 'Ralph Lauren', variations: ['ralph lauren', 'polo ralph lauren', 'polo'] },
      { name: 'Levi\'s', variations: ['levis', 'levi\'s', 'levi'] },
      { name: 'Gap', variations: ['gap'] },
      { name: 'Old Navy', variations: ['old navy', 'oldnavy'] },
      { name: 'Banana Republic', variations: ['banana republic', 'br'] },
      { name: 'American Eagle', variations: ['american eagle', 'ae', 'aeo'] },
      { name: 'Hollister', variations: ['hollister', 'hco'] },
      { name: 'Abercrombie', variations: ['abercrombie', 'a&f', 'abercrombie & fitch'] },
      { name: 'ASOS', variations: ['asos'] },
      { name: 'Urban Outfitters', variations: ['urban outfitters', 'uo'] },
      { name: 'Free People', variations: ['free people', 'fp'] },
      { name: 'Anthropologie', variations: ['anthropologie', 'anthro'] },
      { name: 'Nordstrom', variations: ['nordstrom'] },
      { name: 'Macy\'s', variations: ['macys', 'macy\'s'] },
      { name: 'Bloomingdale\'s', variations: ['bloomingdales', 'bloomingdale\'s', 'bloomies'] },
      { name: 'Saks', variations: ['saks', 'saks fifth avenue'] },
      { name: 'Victoria\'s Secret', variations: ['victoria\'s secret', 'vs', 'victorias secret'] },
      { name: 'Bath & Body Works', variations: ['bath & body works', 'bbw'] },
      { name: 'Lululemon', variations: ['lululemon', 'lulu'] },
      { name: 'Patagonia', variations: ['patagonia'] },
      { name: 'The North Face', variations: ['north face', 'the north face', 'tnf'] },
    ];

    const lowerText = text.toLowerCase();
    
    for (const brand of fashionBrands) {
      for (const variation of brand.variations) {
        if (lowerText.includes(variation)) {
          return brand.name;
        }
      }
    }

    return undefined;
  }

  private createTargetedQuery(originalQuery: string): string {
    const lowerQuery = originalQuery.toLowerCase();
    
    // Fashion item mappings for more specific searches
    const fashionMappings: Record<string, string[]> = {
      'jeans': ['jeans', 'denim', 'blue jeans', 'black jeans'],
      'baggy jeans': ['baggy jeans', 'loose fit jeans', 'relaxed jeans', 'oversized jeans', 'wide leg jeans'],
      'skinny jeans': ['skinny jeans', 'slim fit jeans', 'tight jeans', 'fitted jeans'],
      'straight jeans': ['straight jeans', 'straight leg jeans', 'regular fit jeans'],
      'mom jeans': ['mom jeans', 'high waisted jeans', 'vintage jeans'],
      'dress': ['dress', 'midi dress', 'maxi dress', 'mini dress', 'sundress'],
      'shirt': ['shirt', 'blouse', 'top', 'button up', 'button down'],
      'jacket': ['jacket', 'blazer', 'coat', 'outerwear'],
      'sneakers': ['sneakers', 'athletic shoes', 'running shoes', 'trainers'],
      'boots': ['boots', 'ankle boots', 'knee boots', 'combat boots'],
      'bag': ['bag', 'handbag', 'purse', 'tote', 'backpack'],
      'hoodie': ['hoodie', 'sweatshirt', 'pullover'],
      'sweater': ['sweater', 'jumper', 'cardigan', 'knitwear'],
    };
    
    // Find the most specific mapping
    for (const [key, terms] of Object.entries(fashionMappings)) {
      if (lowerQuery.includes(key)) {
        // Use specific terms with better targeting
        const specificTerms = terms.slice(0, 3).join(' OR '); // Limit to top 3 variations
        return `(${specificTerms}) fashion clothing style -recipe -tutorial -pattern -diy`;
      }
    }
    
    // Color + item combinations
    const colors = ['black', 'white', 'blue', 'red', 'green', 'yellow', 'pink', 'purple', 'brown', 'gray', 'grey'];
    const items = ['jeans', 'dress', 'shirt', 'jacket', 'pants', 'skirt', 'top', 'shoes', 'boots'];
    
    for (const color of colors) {
      for (const item of items) {
        if (lowerQuery.includes(color) && lowerQuery.includes(item)) {
          return `"${color} ${item}" fashion clothing style -recipe -tutorial -pattern -diy`;
        }
      }
    }
    
    // Fallback: use original query with better exclusions
    return `${originalQuery} fashion clothing style -recipe -tutorial -pattern -diy -blog -news`;
  }

  private calculateFashionRelevance(title: string, description: string, url?: string): number {
    const combinedText = `${title} ${description}`.toLowerCase();
    let relevanceScore = 0;
    
    const primaryKeywords = [
      'dress', 'shirt', 'pants', 'jeans', 'skirt', 'jacket', 'coat', 'sweater', 
      'hoodie', 'shoes', 'boots', 'sneakers', 'heels', 'sandals', 'bag', 'purse',
      'top', 'blouse', 'cardigan', 'blazer', 'shorts', 'leggings'
    ];
    
    const secondaryKeywords = [
      'jewelry', 'necklace', 'bracelet', 'earrings', 'watch', 'sunglasses',
      'fashion', 'style', 'clothing', 'apparel', 'outfit', 'wear', 'trendy',
      'collection', 'designer', 'boutique', 'accessories'
    ];
    
    const qualityIndicators = [
      'premium', 'luxury', 'designer', 'brand', 'authentic', 'original',
      'new', 'latest', 'collection', 'limited edition'
    ];
    
    const negativeKeywords = [
      'diy', 'tutorial', 'how to', 'pattern', 'sewing', 'craft', 'homemade',
      'kids', 'baby', 'toddler', 'maternity', 'plus size'
    ];
    
    primaryKeywords.forEach(keyword => {
      if (combinedText.includes(keyword)) {
        relevanceScore += 3;
      }
    });
    
    secondaryKeywords.forEach(keyword => {
      if (combinedText.includes(keyword)) {
        relevanceScore += 1;
      }
    });
    
    qualityIndicators.forEach(indicator => {
      if (combinedText.includes(indicator)) {
        relevanceScore += 0.5;
      }
    });
    
    negativeKeywords.forEach(negative => {
      if (combinedText.includes(negative)) {
        relevanceScore -= 2;
      }
    });
    
    if (url) {
      const fashionDomains = [
        'zara.com', 'hm.com', 'nike.com', 'adidas.com', 'asos.com',
        'nordstrom.com', 'macys.com', 'amazon.com/fashion'
      ];
      
      if (fashionDomains.some(domain => url.includes(domain))) {
        relevanceScore += 2;
      }
    }
    
    return Math.max(0, Math.min(1, relevanceScore / 10));
  }
  
  private inferBrandFromUrl(url: string): string | undefined {
    try {
      const hostname = new URL(url).hostname.toLowerCase();
      
      const brandDomains = new Map([
        ['nike.com', 'Nike'],
        ['adidas.com', 'Adidas'],
        ['zara.com', 'Zara'],
        ['hm.com', 'H&M'],
        ['uniqlo.com', 'Uniqlo'],
        ['forever21.com', 'Forever 21'],
        ['asos.com', 'ASOS'],
        ['shein.com', 'Shein'],
        ['gucci.com', 'Gucci'],
        ['prada.com', 'Prada'],
        ['louisvuitton.com', 'Louis Vuitton'],
        ['chanel.com', 'Chanel'],
        ['dior.com', 'Dior'],
        ['versace.com', 'Versace'],
        ['armani.com', 'Armani'],
        ['calvinklein.com', 'Calvin Klein'],
        ['tommy.com', 'Tommy Hilfiger'],
        ['ralphlauren.com', 'Ralph Lauren'],
        ['levi.com', 'Levi\'s'],
        ['gap.com', 'Gap'],
        ['oldnavy.com', 'Old Navy'],
        ['bananarepublic.com', 'Banana Republic'],
        ['ae.com', 'American Eagle'],
        ['hollisterco.com', 'Hollister'],
        ['abercrombie.com', 'Abercrombie'],
        ['urbanoutfitters.com', 'Urban Outfitters'],
        ['freepeople.com', 'Free People'],
        ['anthropologie.com', 'Anthropologie'],
        ['nordstrom.com', 'Nordstrom'],
        ['macys.com', 'Macy\'s'],
        ['fashionnova.com', 'Fashion Nova'],
      ]);
      
      for (const domain of Array.from(brandDomains.keys())) {
        if (hostname.includes(domain)) {
          return brandDomains.get(domain);
        }
      }
      
      // Handle international domain variations flexibly
      if (hostname.includes('fashionnova.com')) return 'Fashion Nova';
      if (hostname.includes('zara.')) return 'Zara';
      if (hostname.includes('hm.')) return 'H&M';
      
      if (hostname.includes('pinterest')) return undefined;
      if (hostname.includes('amazon')) return 'Amazon';
      if (hostname.includes('ebay')) return 'eBay';
      
      return undefined;
    } catch {
      return undefined;
    }
  }

  async searchFashionWeb(query: string): Promise<SearchResponse> {
    const startTime = Date.now();
    
    try {
      console.log('🔍 Brave web search for:', query);

      // Create targeted query for better results
      const enhancedQuery = this.createTargetedQuery(query);
      console.log(`🎯 Enhanced Brave query: "${query}" → "${enhancedQuery}"`);

      const params = new URLSearchParams({
        q: enhancedQuery,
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
        .map((item, index) => {
          const priceInfo = this.extractPriceFromText(`${item.title} ${item.description}`);
          const brand = this.extractBrandFromText(`${item.title} ${item.description}`);
          const relevanceScore = this.calculateFashionRelevance(item.title, item.description, item.url);
          
          return {
            id: `brave_web_${Date.now()}_${index}`,
            title: item.title,
            brand,
            ...priceInfo,
            url: item.url,
            description: item.description,
            source: 'web' as const,
            isVideo: false,
            relevanceScore,
          };
        })
        .filter(item => item.relevanceScore >= 0.3)
        .sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));

      console.log(`🎯 Brave relevance filtering: ${data.web.results.length} → ${results.length} relevant results`);
      results.slice(0, 3).forEach((result, i) => {
        console.log(`  ${i+1}. ${result.title} (score: ${(result.relevanceScore || 0).toFixed(2)})`);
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
        count: '4', // Limit to 4 images maximum as requested
        safesearch: 'off',
      });

      const data: BraveSearchResponse = await this.makeRequest(this.BRAVE_IMAGE_ENDPOINT, params);

      if (!data.results || data.results.length === 0) {
        const simpleQuery = query.split(' ')[0];
        console.log(`🔄 No results for "${query}", trying simpler query: "${simpleQuery}"`);
        
        if (simpleQuery !== query && simpleQuery.length > 2) {
          const simpleParams = new URLSearchParams({
            q: simpleQuery,
            count: '4', // Limit to 4 images maximum as requested
            safesearch: 'off',
          });
          
          const simpleData = await this.makeRequest(this.BRAVE_IMAGE_ENDPOINT, simpleParams);
          
          if (simpleData.results && simpleData.results.length > 0) {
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
          const width = item.properties?.width || item.thumbnail.width || 0;
          const height = item.properties?.height || item.thumbnail.height || 0;
          return width > 200 && height > 200;
        })
        .map((item, index) => {
          const priceInfo = this.extractPriceFromText(item.title);
          const brand = this.extractBrandFromText(item.title);
          const description = `Fashion image from ${item.source.includes('://') ? new URL(item.source).hostname : item.source}`;
          const relevanceScore = this.calculateFashionRelevance(item.title || 'Fashion Item', description, item.source);
          
          return {
            id: `brave_image_${Date.now()}_${index}`,
            title: item.title || 'Fashion Item',
            brand: brand || this.inferBrandFromUrl(item.source),
            price: priceInfo.price,
            ...priceInfo,
            image: item.properties?.url || item.thumbnail.src,
            url: item.source,
            description,
            source: 'image' as const,
            isVideo: false,
            relevanceScore,
          };
        })
        .filter(item => item.relevanceScore >= 0.2)
        .sort((a, b) => {
          const aScore = (a.relevanceScore || 0) + (a.brand ? 0.1 : 0) + (a.price ? 0.1 : 0);
          const bScore = (b.relevanceScore || 0) + (b.brand ? 0.1 : 0) + (b.price ? 0.1 : 0);
          return bScore - aScore;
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
      
      if (error instanceof Error && error.message.includes('No API key')) {
        console.log('🔄 Using fallback results due to missing API key');
        return this.getFallbackResults(query, 'image');
      }
      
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

      const combinedResults: FashionSearchResult[] = [];
      const webItems = webResults.results.slice(0, 12);
      const imageItems = imageResults.results.slice(0, 4); // Limit to 4 images maximum

      let webIndex = 0;
      let imageIndex = 0;

      while (webIndex < webItems.length || imageIndex < imageItems.length) {
        for (let i = 0; i < 2 && webIndex < webItems.length; i++) {
          combinedResults.push(webItems[webIndex++]);
        }
        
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