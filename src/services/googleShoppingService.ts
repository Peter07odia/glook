// Google Custom Search API for public shopping results
// This searches ALL shopping sites, not just your merchant catalog

export interface GoogleCustomSearchResult {
  title: string;
  link: string;
  snippet: string;
  displayLink: string;
  htmlTitle?: string;
  htmlSnippet?: string;
  pagemap?: {
    cse_image?: Array<{
      src: string;
      width?: string;
      height?: string;
    }>;
    product?: Array<{
      name?: string;
      price?: string;
      brand?: string;
      availability?: string;
      category?: string;
      description?: string;
      image?: string;
    }>;
    offer?: Array<{
      price?: string;
      pricecurrency?: string;
      availability?: string;
    }>;
    metatags?: Array<{
      'og:title'?: string;
      'og:description'?: string;
      'og:image'?: string;
      'og:price:amount'?: string;
      'og:price:currency'?: string;
    }>;
  };
}

export interface GoogleCustomSearchResponse {
  items?: GoogleCustomSearchResult[];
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

export interface GoogleShoppingProduct {
  id: string;
  title: string;
  description?: string;
  brand?: string;
  price?: {
    value: string;
    currency: string;
  };
  salePrice?: {
    value: string;
    currency: string;
  };
  availability: string;
  imageLink?: string;
  link?: string;
  mpn?: string;
  gtin?: string;
  productTypes?: string[];
  googleProductCategory?: string;
  condition: string;
}

export interface GoogleShoppingSearchResponse {
  products: GoogleShoppingProduct[];
  nextPageToken?: string;
  totalResults?: number;
}

export class GoogleShoppingService {
  private readonly apiKey: string;
  private readonly searchEngineId: string;
  private readonly baseUrl = 'https://www.googleapis.com/customsearch/v1';
  
  constructor() {
    this.apiKey = process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY || '';
    this.searchEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || '';
  }

  async initialize(): Promise<void> {
    // No initialization needed for Custom Search API
    console.log('✅ Google Custom Search API initialized (public shopping mode)');
  }

  async isConfigured(): Promise<boolean> {
    try {
      if (!this.apiKey) {
        console.warn('⚠️ Google Shopping API not configured: EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY missing');
        return false;
      }
      
      if (!this.searchEngineId) {
        console.warn('⚠️ Google Shopping API not configured: EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID missing');
        console.log('📋 Setup Guide: See GOOGLE_CUSTOM_SEARCH_SETUP.md for instructions');
        return false;
      }
      
      console.log('✅ Google Custom Search API configured:', {
        searchEngineId: this.searchEngineId.substring(0, 10) + '...',
        hasApiKey: Boolean(this.apiKey)
      });
      
      return true;
    } catch (error) {
      console.warn('⚠️ Google Shopping API not properly configured:', error);
      return false;
    }
  }

  async searchCustom(query: string, options: {
    start?: number;
    num?: number;
    searchType?: 'web' | 'image';
    fashionOnly?: boolean;
  } = {}): Promise<GoogleCustomSearchResponse> {
    try {
      const { start = 1, num = 10, searchType = 'web', fashionOnly = true } = options;
      
      // Enhance query with fashion terms and major retailer focus
      let enhancedQuery = query;
      if (fashionOnly) {
        enhancedQuery = this.enhanceFashionQuery(query);
      }
      
      console.log('🛍️ Google Custom Search (public shopping):', {
        query: enhancedQuery,
        searchType,
        start,
        num
      });

      // Build URL with parameters - focus on product pages
      const params = new URLSearchParams({
        key: this.apiKey,
        cx: this.searchEngineId,
        q: enhancedQuery,
        start: start.toString(),
        num: num.toString(),
        safe: 'active',
        lr: 'lang_en',
        sort: 'date', // Prefer newer product listings
        gl: 'us', // Geographic location
      });
      
      // Don't use both siteSearch parameter AND site: in query - that's redundant
      // Your CSE is already configured with the retailer sites

      // Add search type specific parameters
      if (searchType === 'image') {
        params.append('searchType', 'image');
        params.append('imgType', 'photo');
        params.append('imgSize', 'medium');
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
        throw new Error(`Google Custom Search API error: ${response.status} ${response.statusText}`);
      }

      const data: GoogleCustomSearchResponse = await response.json();

      console.log('✅ Google Custom Search response:', {
        totalResults: data.searchInformation?.totalResults,
        searchTime: data.searchInformation?.searchTime,
        resultCount: data.items?.length || 0
      });

      return data;

    } catch (error) {
      console.error('❌ Google Custom Search error:', error);
      
      if (error instanceof Error) {
        if (error.message.includes('400')) {
          throw new Error('Invalid search query or parameters');
        }
        if (error.message.includes('401') || error.message.includes('403')) {
          throw new Error('Google Custom Search API authentication failed. Check your API key.');
        }
        if (error.message.includes('429')) {
          throw new Error('Google Custom Search API quota exceeded. Try again later.');
        }
        if (error.message.includes('404')) {
          throw new Error('Invalid search engine ID. Check your configuration.');
        }
      }
      
      throw new Error(`Google Custom Search failed: ${error}`);
    }
  }

  // Enhanced query building for fashion searches
  private enhanceFashionQuery(query: string): string {
    const fashionTerms = ['clothing', 'fashion', 'style', 'apparel', 'dress', 'shirt', 'shoes', 'bag'];
    const qualityTerms = ['brand', 'authentic'];
    
    // Check if query already contains fashion terms
    const hasFashionTerm = fashionTerms.some(term => 
      query.toLowerCase().includes(term)
    );
    
    let enhancedQuery = query;
    
    // Add fashion context if missing
    if (!hasFashionTerm) {
      enhancedQuery += ' fashion';
    }
    
    // Add specific product-focused terms to avoid category pages
    enhancedQuery += ' -category -categories -collection -collections -"shop all" -"view all"';
    
    return enhancedQuery;
  }
  
  // Your CSE is already configured with retailer sites, so this is for reference only
  private getFashionRetailerSites(): string {
    // This list matches your CSE configuration but isn't used in the query
    // since your Programmable Search Engine already handles site filtering
    const configuredRetailers = [
      'amazon.com', 'ebay.com', 'walmart.com', 'target.com', 'etsy.com',
      'nordstrom.com', 'macys.com', 'kohls.com', 'tjmaxx.com', 'marshalls.com', 
      'zara.com', 'hm.com', 'asos.com', 'shein.com', 'forever21.com',
      'boohoo.com', 'prettylittlething.com', 'nastygal.com', 'fashionnova.com',
      'nike.com', 'adidas.com', 'gap.com', 'oldnavy.com', 'levi.com',
      'ralphlauren.com', 'jcrew.com', 'bananarepublic.com', 'urbanoutfitters.com',
      'abercrombie.com', 'hollister.com', 'ae.com', 'uniqlo.com'
    ];
    return configuredRetailers.join(' OR ');
  }

  // Convert Custom Search results to GoogleShoppingProduct format
  private mapCustomSearchToProduct(result: GoogleCustomSearchResult, index: number): GoogleShoppingProduct {
    const price = this.extractPriceFromResult(result);
    const brand = this.extractBrandFromResult(result);
    const images = this.extractImagesFromResult(result); // Extract multiple images but limit to 4
    
    // Clean description by removing timestamps and unnecessary text
    const cleanedDescription = this.cleanDescription(result.snippet);
    
    return {
      id: `google_custom_${Date.now()}_${index}`,
      title: result.title,
      description: cleanedDescription,
      brand,
      price: price ? {
        value: price.replace(/[^\d.]/g, ''),
        currency: this.extractCurrencyFromPrice(price) || 'USD'
      } : undefined,
      availability: 'unknown',
      imageLink: images[0], // Use first image as primary
      link: result.link,
      condition: 'new',
      productTypes: [this.inferCategoryFromResult(result)],
      googleProductCategory: this.inferCategoryFromResult(result),
      mpn: undefined,
      gtin: undefined,
      salePrice: undefined,
    };
  }

  // Clean up description text by removing timestamps and unwanted content
  private cleanDescription(snippet: string): string {
    if (!snippet) return '';
    
    // Remove timestamp patterns like "3 days ago", "18 hours ago", etc.
    let cleaned = snippet
      .replace(/\d+\s+(days?|hours?|minutes?|weeks?|months?)\s+ago\s+\.{3}\s*/gi, '')
      .replace(/^\d+\s+(days?|hours?|minutes?|weeks?|months?)\s+ago\s*/gi, '')
      .replace(/\d+\s+(days?|hours?|minutes?|weeks?|months?)\s+ago/gi, '')
      // Remove common unwanted patterns
      .replace(/^Read\s+more\s*/gi, '')
      .replace(/^Shop\s+/gi, '')
      .replace(/^Buy\s+/gi, '')
      .replace(/\s+\.{3}\s*$/, '') // Remove trailing ellipsis
      .replace(/^\s*\.{3}\s*/, '') // Remove leading ellipsis
      .replace(/\.{3}/g, '') // Remove any remaining ellipsis
      .trim();
    
    // If description is too short or empty after cleaning, provide a generic one
    if (cleaned.length < 10) {
      return 'Stylish fashion piece available in multiple sizes and colors.';
    }
    
    return cleaned;
  }

  async listProducts(options: {
    maxResults?: number;
    pageToken?: string;
    query?: string;
  } = {}): Promise<GoogleShoppingSearchResponse> {
    try {
      const { maxResults = 10, query = 'fashion clothing' } = options;
      
      const customSearchResponse = await this.searchCustom(query, {
        num: Math.min(maxResults, 10), // Custom Search API max is 10 per request
        fashionOnly: true
      });

      const products: GoogleShoppingProduct[] = (customSearchResponse.items || [])
        .map((item, index) => this.mapCustomSearchToProduct(item, index))
        .filter(product => this.isFashionRelevant(product))
        .filter(product => this.isHighQualityProduct(product));

      return {
        products,
        nextPageToken: customSearchResponse.queries?.nextPage?.[0]?.startIndex.toString(),
        totalResults: products.length,
      };

    } catch (error) {
      console.error('❌ Google Shopping listProducts error:', error);
      throw error;
    }
  }

  async searchProducts(query: string, maxResults: number = 10): Promise<GoogleShoppingSearchResponse> {
    console.log('🔍 Searching public shopping products for:', query);
    
    try {
      const response = await this.listProducts({ 
        maxResults: Math.min(maxResults, 10), // Custom Search API limit
        query 
      });

      return response;

    } catch (error) {
      console.error('❌ Google Shopping search error:', error);
      throw error;
    }
  }

  // Helper methods for extracting data from Custom Search results
  private extractPriceFromResult(result: GoogleCustomSearchResult): string | undefined {
    console.log('💰 Extracting price from result:', {
      title: result.title,
      hasPagemap: Boolean(result.pagemap),
      hasProduct: Boolean(result.pagemap?.product),
      hasOffer: Boolean(result.pagemap?.offer),
      snippet: result.snippet?.substring(0, 100)
    });
    
    // Check structured data first
    if (result.pagemap?.product?.[0]?.price) {
      console.log('💰 Found product price:', result.pagemap.product[0].price);
      return result.pagemap.product[0].price;
    }
    
    if (result.pagemap?.offer?.[0]?.price) {
      const price = result.pagemap.offer[0].price;
      const currency = result.pagemap.offer[0].pricecurrency || 'USD';
      const formattedPrice = currency === 'USD' ? `$${price}` : `${price} ${currency}`;
      console.log('💰 Found offer price:', formattedPrice);
      return formattedPrice;
    }

    if (result.pagemap?.metatags?.[0]?.['og:price:amount']) {
      const amount = result.pagemap.metatags[0]['og:price:amount'];
      const currency = result.pagemap.metatags[0]['og:price:currency'] || 'USD';
      return currency === 'USD' ? `$${amount}` : `${amount} ${currency}`;
    }

    // Extract from snippet text and title
    const searchText = `${result.snippet} ${result.title}`;
    const pricePatterns = [
      /\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,
      /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*USD/i,
      /£(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,
      /€(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,
      /¥(\d{1,3}(?:,\d{3})*)/,
      // More patterns for product pages
      /price[:\s]*\$?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
      /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*off/i,
      /sale[:\s]*\$?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    ];

    for (const pattern of pricePatterns) {
      const match = searchText.match(pattern);
      if (match) {
        const price = match[1] || match[0];
        console.log('💰 Found price in text:', price);
        // Ensure proper currency formatting with dollar sign
        const numericPrice = price.replace(/[^\d.]/g, '');
        return `$${numericPrice}`;
      }
    }
    
    console.log('💰 No price found in:', searchText.substring(0, 100));

    return undefined;
  }

  private extractCurrencyFromPrice(price: string): string {
    if (price.includes('$')) return 'USD';
    if (price.includes('£')) return 'GBP';
    if (price.includes('€')) return 'EUR';
    if (price.includes('¥')) return 'JPY';
    if (price.includes('CAD')) return 'CAD';
    if (price.includes('AUD')) return 'AUD';
    return 'USD';
  }

  private extractBrandFromResult(result: GoogleCustomSearchResult): string | undefined {
    // Check structured data first
    if (result.pagemap?.product?.[0]?.brand) {
      return result.pagemap.product[0].brand;
    }

    // Enhanced domain-based brand detection
    const domain = result.displayLink.toLowerCase();
    const brandMap: Record<string, string> = {
      // Athletic Brands
      'nike.com': 'Nike',
      'adidas.com': 'Adidas',
      'puma.com': 'Puma',
      'underarmour.com': 'Under Armour',
      'reebok.com': 'Reebok',
      'vans.com': 'Vans',
      'converse.com': 'Converse',
      'newbalance.com': 'New Balance',
      'asics.com': 'ASICS',
      'fila.com': 'Fila',
      'champion.com': 'Champion',
      'ellesse.com': 'Ellesse',
      
      // Fast Fashion
      'zara.com': 'Zara',
      'hm.com': 'H&M',
      'uniqlo.com': 'Uniqlo',
      'asos.com': 'ASOS',
      'shein.com': 'Shein',
      'forever21.com': 'Forever 21',
      'boohoo.com': 'Boohoo',
      'prettylittlething.com': 'PrettyLittleThing',
      'nastygal.com': 'Nasty Gal',
      'fashionnova.com': 'Fashion Nova',
      'www.fashionnova.com/en-pe': 'Fashion Nova',
      'www.fashionnova.com/en-uk': 'Fashion Nova',
      'www.fashionnova.com/en-ca': 'Fashion Nova',
      'mango.com': 'Mango',
      'pullbear.com': 'Pull & Bear',
      'bershka.com': 'Bershka',
      'stradivarius.com': 'Stradivarius',
      'massimodutti.com': 'Massimo Dutti',
      'cosstores.com': 'COS',
      'weekday.com': 'Weekday',
      'stories.com': '& Other Stories',
      'arket.com': 'ARKET',
      'monki.com': 'Monki',
      
      // American Brands
      'gap.com': 'Gap',
      'oldnavy.com': 'Old Navy',
      'levi.com': "Levi's",
      'ralphlauren.com': 'Ralph Lauren',
      'jcrew.com': 'J.Crew',
      'bananarepublic.com': 'Banana Republic',
      'ae.com': 'American Eagle',
      'hollister.com': 'Hollister',
      'abercrombie.com': 'Abercrombie & Fitch',
      'urbanoutfitters.com': 'Urban Outfitters',
      'freepeople.com': 'Free People',
      'anthropologie.com': 'Anthropologie',
      
      // Luxury & Designer
      'gucci.com': 'Gucci',
      'prada.com': 'Prada',
      'louisvuitton.com': 'Louis Vuitton',
      'chanel.com': 'Chanel',
      'dior.com': 'Dior',
      'versace.com': 'Versace',
      'armani.com': 'Armani',
      'calvinklein.com': 'Calvin Klein',
      'tommy.com': 'Tommy Hilfiger',
      'ysl.com': 'Saint Laurent',
      'balenciaga.com': 'Balenciaga',
      'givenchy.com': 'Givenchy',
      'fendi.com': 'Fendi',
      'celine.com': 'Celine',
      'valentino.com': 'Valentino',
      'bottegaveneta.com': 'Bottega Veneta',
      'alexandermcqueen.com': 'Alexander McQueen',
      'stellamccartney.com': 'Stella McCartney',
      'marcjacobs.com': 'Marc Jacobs',
      'michaelkors.com': 'Michael Kors',
      'katespade.com': 'Kate Spade',
      'coach.com': 'Coach',
      'toryburch.com': 'Tory Burch',
      
      // Streetwear & Contemporary
      'offwhite.com': 'Off-White',
      'supremenewyork.com': 'Supreme',
      'stussy.com': 'Stussy',
      'acnestudios.com': 'Acne Studios',
      'ganni.com': 'GANNI',
      'jacquemus.com': 'Jacquemus',
      'isabelmarant.com': 'Isabel Marant',
      'mm6maison.com': 'MM6 Maison Margiela',
      
      // Department Stores
      'nordstrom.com': 'Nordstrom',
      'macys.com': "Macy's",
      'kohls.com': "Kohl's",
      'tjmaxx.com': 'TJ Maxx',
      'marshalls.com': 'Marshalls',
      'bloomingdales.com': "Bloomingdale's",
      'saksfifthavenue.com': 'Saks Fifth Avenue',
      'neimanmarcus.com': 'Neiman Marcus',
      'bergdorfgoodman.com': 'Bergdorf Goodman',
      
      // Online Luxury Retailers
      'net-a-porter.com': 'NET-A-PORTER',
      'mrporter.com': 'MR PORTER',
      'farfetch.com': 'Farfetch',
      'ssense.com': 'SSENSE',
      'matchesfashion.com': 'MATCHES',
      'mytheresa.com': 'Mytheresa',
      '24s.com': '24S',
      'luisaviaroma.com': 'Luisa Via Roma',
      
      // Major Marketplaces
      'amazon.com': 'Amazon',
      'target.com': 'Target',
      'walmart.com': 'Walmart',
      'ebay.com': 'eBay',
      'etsy.com': 'Etsy',
      
      // Activewear & Athleisure
      'lululemon.com': 'Lululemon',
      'alo.com': 'ALO Yoga',
      'beyond-yoga.com': 'Beyond Yoga',
      'outdoor-voices.com': 'Outdoor Voices',
      'sweaty-betty.com': 'Sweaty Betty',
      
      // Specialty & Lifestyle
      'patagonia.com': 'Patagonia',
      'thenorthface.com': 'The North Face',
      'columbia.com': 'Columbia',
      'victoriassecret.com': "Victoria's Secret",
      'bathandbodyworks.com': 'Bath & Body Works',
    };

    for (const [domainKey, brand] of Object.entries(brandMap)) {
      if (domain.includes(domainKey)) {
        return brand;
      }
    }

    // Handle international domain variations more flexibly
    if (domain.includes('fashionnova.com')) {
      return 'Fashion Nova';
    }
    if (domain.includes('zara.')) {
      return 'Zara';
    }
    if (domain.includes('hm.')) {
      return 'H&M';
    }

    // Enhanced brand extraction from title and description (matches your CSE sites)
    const text = `${result.title} ${result.snippet}`.toLowerCase();
    const fashionBrands = [
      // Athletic
      'nike', 'adidas', 'puma', 'under armour', 'reebok', 'vans', 'converse',
      'new balance', 'asics', 'fila', 'champion', 'ellesse',
      
      // Fast Fashion
      'zara', 'h&m', 'uniqlo', 'forever 21', 'shein', 'asos',
      'boohoo', 'prettylittlething', 'nasty gal', 'fashion nova',
      'mango', 'pull & bear', 'bershka', 'stradivarius', 'massimo dutti',
      'cos', 'weekday', '& other stories', 'arket', 'monki',
      
      // American Brands
      'gap', 'old navy', 'levi\'s', 'levis', 'ralph lauren', 'polo',
      'j.crew', 'jcrew', 'banana republic', 'american eagle',
      'hollister', 'abercrombie', 'urban outfitters', 'free people', 'anthropologie',
      
      // Luxury & Designer
      'gucci', 'prada', 'louis vuitton', 'chanel', 'dior',
      'versace', 'armani', 'calvin klein', 'tommy hilfiger',
      'saint laurent', 'ysl', 'balenciaga', 'givenchy', 'fendi',
      'celine', 'valentino', 'bottega veneta', 'alexander mcqueen',
      'stella mccartney', 'marc jacobs', 'michael kors', 'kate spade',
      'coach', 'tory burch',
      
      // Streetwear & Contemporary
      'off-white', 'off white', 'supreme', 'stussy', 'acne studios',
      'ganni', 'jacquemus', 'isabel marant', 'mm6 maison margiela',
      
      // Department Stores
      'nordstrom', 'macy\'s', 'macys', 'kohl\'s', 'kohls',
      'tj maxx', 'tjmaxx', 'marshalls', 'bloomingdale\'s', 'bloomingdales',
      'saks fifth avenue', 'neiman marcus', 'bergdorf goodman',
      
      // Online Luxury Retailers
      'net-a-porter', 'mr porter', 'farfetch', 'ssense', 'matches',
      'mytheresa', '24s', 'luisa via roma',
      
      // Activewear & Athleisure
      'lululemon', 'alo yoga', 'beyond yoga', 'outdoor voices', 'sweaty betty',
      
      // Specialty & Lifestyle
      'patagonia', 'the north face', 'north face', 'columbia',
      'victoria\'s secret', 'bath & body works',
      
      // Other Heritage Brands
      'wrangler', 'lee', 'dockers', 'timberland', 'dr. martens'
    ];
    
    for (const brand of fashionBrands) {
      if (text.includes(brand)) {
        // Capitalize properly
        return brand.split(' ').map(word => 
          word.charAt(0).toUpperCase() + word.slice(1)
        ).join(' ');
      }
    }

    // Extract brand from title using patterns like "Brand Name - Product"
    const titleBrandMatch = result.title.match(/^([A-Z][a-zA-Z\s&]+?)\s*[-:]/);
    if (titleBrandMatch && titleBrandMatch[1].length < 30) {
      return titleBrandMatch[1].trim();
    }

    return undefined;
  }

  // Extract multiple images from result, limited to 4 maximum
  private extractImagesFromResult(result: GoogleCustomSearchResult): string[] {
    const imageOptions = [];
    
    // Collect all possible image URLs from multiple sources
    if (result.pagemap?.cse_image) {
      result.pagemap.cse_image.forEach((img, index) => {
        if (img.src && index < 4) { // Limit to 4 images max
          imageOptions.push({
            url: img.src,
            width: parseInt(img.width || '0'),
            height: parseInt(img.height || '0'),
            source: 'cse_image'
          });
        }
      });
    }

    if (result.pagemap?.product?.[0]?.image) {
      imageOptions.push({
        url: result.pagemap.product[0].image,
        width: 0,
        height: 0,
        source: 'product'
      });
    }

    if (result.pagemap?.metatags?.[0]?.['og:image']) {
      imageOptions.push({
        url: result.pagemap.metatags[0]['og:image'],
        width: 0,
        height: 0,
        source: 'og_image'
      });
    }
    
    // Filter out small or invalid images
    const validImages = imageOptions
      .filter(img => {
        const url = img.url;
        if (!url || url.includes('placeholder') || url.includes('logo')) {
          return false;
        }
        
        // Prefer images with good dimensions
        if (img.width > 0 && img.height > 0) {
          return img.width >= 200 && img.height >= 200;
        }
        
        return true; // Include if no dimension info
      })
      .slice(0, 4); // Enforce maximum of 4 images
    
    // Sort by quality (size) and return URLs
    const sortedImages = validImages
      .sort((a, b) => {
        const aSize = a.width * a.height;
        const bSize = b.width * b.height;
        return bSize - aSize;
      })
      .map(img => img.url);

    return sortedImages.length > 0 ? sortedImages : [];
  }

  // Legacy method for backward compatibility  
  private extractImageFromResult(result: GoogleCustomSearchResult): string | undefined {
    const images = this.extractImagesFromResult(result);
    return images.length > 0 ? images[0] : undefined;
  }

  private inferCategoryFromResult(result: GoogleCustomSearchResult): string {
    const text = `${result.title} ${result.snippet}`.toLowerCase();
    
    // Category mapping based on keywords
    const categories = [
      { keywords: ['dress', 'gown', 'frock'], category: 'Dresses' },
      { keywords: ['shirt', 'blouse', 'top'], category: 'Tops' },
      { keywords: ['pants', 'jeans', 'trousers'], category: 'Bottoms' },
      { keywords: ['shoes', 'boots', 'sneakers', 'heels', 'sandals'], category: 'Footwear' },
      { keywords: ['bag', 'purse', 'backpack', 'handbag'], category: 'Bags' },
      { keywords: ['jacket', 'coat', 'blazer'], category: 'Outerwear' },
      { keywords: ['jewelry', 'necklace', 'bracelet', 'earrings'], category: 'Jewelry' },
      { keywords: ['watch', 'sunglasses', 'belt', 'hat'], category: 'Accessories' },
    ];

    for (const { keywords, category } of categories) {
      if (keywords.some(keyword => text.includes(keyword))) {
        return category;
      }
    }

    return 'Fashion';
  }

  // Enhanced fashion relevance checking
  private isFashionRelevant(product: GoogleShoppingProduct): boolean {
    const text = `${product.title} ${product.description || ''}`.toLowerCase();
    
    const primaryFashionKeywords = [
      'dress', 'shirt', 'pants', 'jeans', 'skirt', 'jacket', 'coat',
      'sweater', 'hoodie', 'shoes', 'boots', 'sneakers', 'heels',
      'sandals', 'bag', 'purse', 'top', 'blouse', 'cardigan', 'blazer'
    ];
    
    const secondaryFashionKeywords = [
      'fashion', 'clothing', 'style', 'apparel', 'wear', 'outfit',
      'accessories', 'jewelry', 'watch', 'sunglasses', 'belt', 'scarf'
    ];
    
    const negativeKeywords = [
      'pattern', 'sewing', 'diy', 'tutorial', 'craft', 'fabric',
      'kids', 'baby', 'toddler', 'maternity', 'costume', 'cosplay'
    ];
    
    // Check for negative keywords first
    if (negativeKeywords.some(keyword => text.includes(keyword))) {
      return false;
    }
    
    // Must have at least one primary fashion keyword OR brand + secondary keyword
    const hasPrimaryKeyword = primaryFashionKeywords.some(keyword => text.includes(keyword));
    const hasSecondaryKeyword = secondaryFashionKeywords.some(keyword => text.includes(keyword));
    const hasBrand = Boolean(product.brand);
    
    return hasPrimaryKeyword || (hasBrand && hasSecondaryKeyword);
  }
  
  // New method to filter for high-quality products
  private isHighQualityProduct(product: GoogleShoppingProduct): boolean {
    // Must have essential product information
    if (!product.title || !product.imageLink) {
      return false;
    }
    
    // Must have either brand or price information
    if (!product.brand && !product.price) {
      return false;
    }
    
    // Filter out suspicious titles
    const title = product.title.toLowerCase();
    const suspiciousTerms = [
      'replica', 'fake', 'knockoff', 'copy', 'imitation',
      'wholesale', 'bulk', 'lot of', 'clearance', 'liquidation'
    ];
    
    if (suspiciousTerms.some(term => title.includes(term))) {
      return false;
    }
    
    // Validate price range if available
    if (product.price) {
      const priceValue = parseFloat(product.price.value);
      if (priceValue < 5 || priceValue > 5000) {
        return false; // Suspiciously low or high prices
      }
    }
    
    return true;
  }

  formatPrice(price: { value: string; currency: string }): string {
    const currencySymbols: Record<string, string> = {
      'USD': '$',
      'EUR': '€',
      'GBP': '£',
      'JPY': '¥',
      'CAD': 'CAD$',
      'AUD': 'AUD$',
    };

    const symbol = currencySymbols[price.currency] || price.currency;
    const value = parseFloat(price.value);
    
    if (price.currency === 'JPY') {
      return `${symbol}${Math.round(value)}`;
    }
    
    return `${symbol}${value.toFixed(2).replace(/\.00$/, '')}`;
  }

  calculateDiscount(originalPrice: { value: string; currency: string }, salePrice: { value: string; currency: string }): number {
    const original = parseFloat(originalPrice.value);
    const sale = parseFloat(salePrice.value);
    
    if (original <= sale) return 0;
    
    return Math.round((1 - sale / original) * 100);
  }
}