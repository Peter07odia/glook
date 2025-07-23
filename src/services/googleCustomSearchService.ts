// Google Custom Search API Service for React Native
export interface GoogleSearchResult {
  title: string;
  link: string;
  snippet: string;
  displayLink: string;
  pagemap?: {
    cse_image?: Array<{
      src: string;
    }>;
    product?: Array<{
      name?: string;
      price?: string;
      brand?: string;
    }>;
  };
}

export interface GoogleSearchResponse {
  items?: GoogleSearchResult[];
  searchInformation?: {
    totalResults: string;
    searchTime: number;
  };
  queries?: {
    nextPage?: Array<{
      startIndex: number;
    }>;
  };
}

export class GoogleCustomSearchService {
  private readonly apiKey: string;
  private readonly searchEngineId: string;
  private readonly baseUrl = 'https://www.googleapis.com/customsearch/v1';

  constructor() {
    this.apiKey = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_API_KEY || '';
    this.searchEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || '';
  }

  async isConfigured(): Promise<boolean> {
    return Boolean(this.apiKey && this.searchEngineId);
  }

  async searchWeb(query: string, options: {
    start?: number;
    num?: number;
    searchType?: 'web' | 'image';
  } = {}): Promise<GoogleSearchResponse> {
    const { start = 1, num = 10, searchType = 'web' } = options;

    try {
      console.log(`🔍 Google Custom Search (${searchType}):`, query);

      const params = new URLSearchParams({
        key: this.apiKey,
        cx: this.searchEngineId,
        q: `${query} fashion clothing style`,
        start: start.toString(),
        num: num.toString(),
      });

      // Add image search parameters
      if (searchType === 'image') {
        params.append('searchType', 'image');
        params.append('imgType', 'photo');
        params.append('imgSize', 'medium');
        params.append('safe', 'active');
      }

      const url = `${this.baseUrl}?${params.toString()}`;

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Google Custom Search API Error:', {
          status: response.status,
          statusText: response.statusText,
          body: errorText
        });
        throw new Error(`Google Search API error: ${response.status} ${response.statusText}`);
      }

      const data: GoogleSearchResponse = await response.json();

      console.log('✅ Google Custom Search response:', {
        totalResults: data.searchInformation?.totalResults,
        searchTime: data.searchInformation?.searchTime,
        resultCount: data.items?.length || 0
      });

      return data;

    } catch (error) {
      console.error('❌ Google Custom Search error:', error);
      
      if (error instanceof Error) {
        if (error.message.includes('403')) {
          throw new Error('Google Custom Search API quota exceeded or invalid API key');
        }
        if (error.message.includes('404')) {
          throw new Error('Invalid search engine ID');
        }
      }
      
      throw new Error(`Google Custom Search failed: ${error}`);
    }
  }

  async searchImages(query: string, start: number = 1, num: number = 10): Promise<GoogleSearchResponse> {
    return this.searchWeb(query, { start, num, searchType: 'image' });
  }

  extractPriceFromSnippet(snippet: string, pagemap?: any): string | undefined {
    // Check pagemap first
    if (pagemap?.product?.[0]?.price) {
      return pagemap.product[0].price;
    }

    // Extract from snippet text
    const pricePatterns = [
      /\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,
      /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*USD/i,
      /£(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,
      /€(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,
    ];

    for (const pattern of pricePatterns) {
      const match = snippet.match(pattern);
      if (match) {
        return match[0];
      }
    }

    return undefined;
  }

  extractBrandFromResult(result: GoogleSearchResult): string | undefined {
    // Check pagemap first
    if (result.pagemap?.product?.[0]?.brand) {
      return result.pagemap.product[0].brand;
    }

    // Extract from domain
    const domain = result.displayLink.toLowerCase();
    const brandMap: Record<string, string> = {
      'nike.com': 'Nike',
      'adidas.com': 'Adidas',
      'zara.com': 'Zara',
      'hm.com': 'H&M',
      'uniqlo.com': 'Uniqlo',
      'asos.com': 'ASOS',
      'shein.com': 'Shein',
      'amazon.com': 'Amazon',
      'nordstrom.com': 'Nordstrom',
      'macys.com': "Macy's",
    };

    for (const [domainKey, brand] of Object.entries(brandMap)) {
      if (domain.includes(domainKey)) {
        return brand;
      }
    }

    return undefined;
  }

  calculateFashionRelevance(result: GoogleSearchResult): number {
    const combinedText = `${result.title} ${result.snippet}`.toLowerCase();
    let score = 0;

    // Fashion keywords
    const fashionKeywords = [
      'dress', 'shirt', 'pants', 'shoes', 'bag', 'jacket', 'fashion',
      'clothing', 'style', 'apparel', 'outfit', 'designer', 'brand'
    ];

    fashionKeywords.forEach(keyword => {
      if (combinedText.includes(keyword)) {
        score += 1;
      }
    });

    // Bonus for shopping domains
    const fashionDomains = ['shop', 'store', 'fashion', 'clothing'];
    fashionDomains.forEach(domain => {
      if (result.displayLink.toLowerCase().includes(domain)) {
        score += 0.5;
      }
    });

    // Bonus for having product data
    if (result.pagemap?.product) {
      score += 1;
    }

    // Bonus for having images
    if (result.pagemap?.cse_image) {
      score += 0.5;
    }

    return Math.min(1, score / 8); // Normalize to 0-1
  }
}