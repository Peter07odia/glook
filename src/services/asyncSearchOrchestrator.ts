// Asynchronous Search Orchestrator
// Progressive search with streaming results from multiple providers

import { BraveSearchProvider } from './searchProviders/braveProvider';
import { GoogleShoppingService } from './googleShoppingService';
import { firecrawlProductService } from './firecrawlProductService';
import { FashionSearchResult, SearchResponse } from './basicFashionSearch';

export interface SearchStageResult {
  stage: 'brave' | 'google' | 'firecrawl';
  results: FashionSearchResult[];
  isComplete: boolean;
  stageTiming: number;
  metadata?: {
    keywordsExtracted?: string[];
    urlsFound?: number;
    enrichedCount?: number;
  };
}

export interface ProgressiveSearchState {
  query: string;
  allResults: FashionSearchResult[];
  stageResults: Map<string, SearchStageResult>;
  isComplete: boolean;
  totalTiming: number;
  startTime: number;
}

export type SearchProgressCallback = (stageResult: SearchStageResult) => void;

export class AsyncSearchOrchestrator {
  private currentSearchState: ProgressiveSearchState | null = null;
  private braveProvider: BraveSearchProvider;
  private googleShoppingService: GoogleShoppingService;

  constructor() {
    this.braveProvider = new BraveSearchProvider();
    this.googleShoppingService = new GoogleShoppingService();
  }

  async searchProgressive(
    query: string, 
    onProgress?: SearchProgressCallback
  ): Promise<FashionSearchResult[]> {
    const startTime = Date.now();
    console.log('🚀 Starting progressive search for:', query);

    // Initialize search state
    this.currentSearchState = {
      query,
      allResults: [],
      stageResults: new Map(),
      isComplete: false,
      totalTiming: 0,
      startTime
    };

    // Start all stages concurrently for maximum speed
    const stagePromises = [
      this.executeBraveStage(query, startTime, onProgress),
      this.executeGoogleStage(query, startTime, onProgress),
    ];

    // Wait for Google to complete before starting Firecrawl
    const [braveResult, googleResult] = await Promise.allSettled(stagePromises);

    // Start Firecrawl with Google results (only high-relevance products)
    let googleUrls: string[] = [];
    if (googleResult.status === 'fulfilled' && googleResult.value.results.length > 0) {
      googleUrls = googleResult.value.results
        .filter(r => (r.relevanceScore || 0) >= 0.5) // Only scrape highly relevant products
        .map(r => r.url)
        .filter((url): url is string => Boolean(url))
        .slice(0, 6);
      
      console.log(`🎯 Filtered ${googleResult.value.results.length} → ${googleUrls.length} highly relevant products for enrichment`);
    }

    // Execute Firecrawl stage
    if (googleUrls.length > 0) {
      await this.executeFirecrawlStage(googleUrls, startTime, onProgress);
    }

    // Mark search as complete
    if (this.currentSearchState) {
      this.currentSearchState.isComplete = true;
      this.currentSearchState.totalTiming = Date.now() - startTime;
      
      console.log(`🎉 Progressive search complete: ${this.currentSearchState.allResults.length} total results in ${this.currentSearchState.totalTiming}ms`);
    }

    return this.currentSearchState?.allResults || [];
  }

  private async executeBraveStage(
    query: string,
    startTime: number,
    onProgress?: SearchProgressCallback
  ): Promise<SearchStageResult> {
    console.log('🔍 Stage 1: Starting Brave search...');
    
    try {
      const response = await this.braveProvider.searchFashionWeb(query);
      const stageTiming = Date.now() - startTime;
      
      console.log(`✅ Stage 1 complete: Brave (${stageTiming}ms) - ${response.results.length} results`);

      // Extract trending keywords for potential Google enhancement
      const keywordsExtracted = this.extractTrendingKeywords(response.results);

      const stageResult: SearchStageResult = {
        stage: 'brave',
        results: response.results.map(result => ({
          ...result,
          source: 'web' as const,
          metadata: { searchStage: 1, provider: 'brave' }
        })),
        isComplete: true,
        stageTiming,
        metadata: { keywordsExtracted }
      };

      this.updateSearchState(stageResult);
      onProgress?.(stageResult);

      return stageResult;

    } catch (error) {
      console.error('❌ Stage 1 failed (Brave):', error);
      const stageResult: SearchStageResult = {
        stage: 'brave',
        results: [],
        isComplete: true,
        stageTiming: Date.now() - startTime,
        metadata: { keywordsExtracted: [] }
      };

      this.updateSearchState(stageResult);
      onProgress?.(stageResult);

      return stageResult;
    }
  }

  private async executeGoogleStage(
    query: string,
    startTime: number,
    onProgress?: SearchProgressCallback
  ): Promise<SearchStageResult> {
    console.log('🛍️ Stage 2: Starting Google Custom Search...');
    
    try {
      // Create a more targeted query for Google
      const targetedQuery = this.createTargetedQuery(query);
      console.log(`🎯 Enhanced query: "${query}" → "${targetedQuery}"`);
      
      const response = await this.googleShoppingService.searchProducts(targetedQuery, 10);
      const stageTiming = Date.now() - startTime;
      
      console.log(`✅ Stage 2 complete: Google (${stageTiming}ms) - ${response.products.length} products`);

      // Convert Google products to FashionSearchResult format and filter for relevance
      const allResults: FashionSearchResult[] = response.products.map(product => ({
        id: product.id,
        title: product.title,
        brand: product.brand,
        price: product.price ? this.formatGooglePrice(product.price) : undefined,
        image: product.imageLink,
        url: product.link,
        description: product.description,
        source: 'web' as const,
        relevanceScore: this.calculateQueryRelevance(product.title, product.description || '', query),
        metadata: { searchStage: 2, provider: 'google' }
      }));

      // Filter for relevance and sort by score
      const results = allResults
        .filter(result => (result.relevanceScore || 0) >= 0.3)
        .sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));

      console.log(`🎯 Relevance filtering: ${allResults.length} → ${results.length} relevant products`);
      results.slice(0, 3).forEach((result, i) => {
        console.log(`  ${i+1}. ${result.title} (score: ${(result.relevanceScore || 0).toFixed(2)})`);
      });

      const stageResult: SearchStageResult = {
        stage: 'google',
        results,
        isComplete: true,
        stageTiming,
        metadata: { urlsFound: results.filter(r => r.url).length }
      };

      this.updateSearchState(stageResult);
      onProgress?.(stageResult);

      return stageResult;

    } catch (error) {
      console.error('❌ Stage 2 failed (Google):', error);
      const stageResult: SearchStageResult = {
        stage: 'google',
        results: [],
        isComplete: true,
        stageTiming: Date.now() - startTime,
        metadata: { urlsFound: 0 }
      };

      this.updateSearchState(stageResult);
      onProgress?.(stageResult);

      return stageResult;
    }
  }

  private async executeFirecrawlStage(
    productUrls: string[],
    startTime: number,
    onProgress?: SearchProgressCallback
  ): Promise<SearchStageResult> {
    console.log(`🕷️ Stage 3: Enriching ${productUrls.length} products with Firecrawl...`);
    
    try {
      // Add a small delay to let Google results render first
      await new Promise(resolve => setTimeout(resolve, 500));

      const firecrawlResults = await firecrawlProductService.scrapeMultipleProducts(productUrls, 2, 800);
      const stageTiming = Date.now() - startTime;
      
      const enrichedResults: FashionSearchResult[] = [];

      firecrawlResults.forEach(({ url, result }) => {
        if (result.success && result.data) {
          const enrichedProduct: FashionSearchResult = {
            id: `firecrawl_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            title: result.data.title,
            brand: result.data.brand,
            price: result.data.price,
            originalPrice: result.data.originalPrice,
            discount: result.data.discount,
            image: result.data.images[0],
            url: result.data.url,
            description: result.data.description,
            source: 'web' as const,
            relevanceScore: 0.9, // Firecrawl results are highest quality
            enriched: true,
            enrichedData: {
              images: result.data.images,
              variants: result.data.variants,
              features: result.data.features,
              specifications: result.data.specifications,
              rating: result.data.rating,
              reviewCount: result.data.reviewCount,
              availability: result.data.availability,
              sizes: result.data.sizes,
              colors: result.data.colors,
              scrapedAt: result.data.scrapedAt
            },
            metadata: { searchStage: 3, provider: 'firecrawl' }
          };
          enrichedResults.push(enrichedProduct);
        }
      });

      console.log(`✅ Stage 3 complete: Firecrawl (${stageTiming}ms) - ${enrichedResults.length} enriched`);

      const stageResult: SearchStageResult = {
        stage: 'firecrawl',
        results: enrichedResults,
        isComplete: true,
        stageTiming,
        metadata: { enrichedCount: enrichedResults.length }
      };

      this.updateSearchState(stageResult);
      onProgress?.(stageResult);

      return stageResult;

    } catch (error) {
      console.error('❌ Stage 3 failed (Firecrawl):', error);
      const stageResult: SearchStageResult = {
        stage: 'firecrawl',
        results: [],
        isComplete: true,
        stageTiming: Date.now() - startTime,
        metadata: { enrichedCount: 0 }
      };

      this.updateSearchState(stageResult);
      onProgress?.(stageResult);

      return stageResult;
    }
  }

  private updateSearchState(stageResult: SearchStageResult): void {
    if (!this.currentSearchState) return;

    // Update stage results
    this.currentSearchState.stageResults.set(stageResult.stage, stageResult);

    // Merge new results with existing ones (prevent duplicates)
    const newResults = stageResult.results.filter(newResult => 
      !this.currentSearchState!.allResults.some(existing => 
        existing.url === newResult.url || existing.title === newResult.title
      )
    );
    
    this.currentSearchState.allResults.push(...newResults);

    // Sort by relevance score and stage priority
    this.currentSearchState.allResults.sort((a, b) => {
      const aScore = (a.relevanceScore || 0) + this.getStageBonus(a.metadata?.searchStage);
      const bScore = (b.relevanceScore || 0) + this.getStageBonus(b.metadata?.searchStage);
      return bScore - aScore;
    });

    // Update timing
    this.currentSearchState.totalTiming = Date.now() - this.currentSearchState.startTime;
  }

  private getStageBonus(stage?: number): number {
    // Bonus points for higher-quality stages
    switch (stage) {
      case 3: return 0.3; // Firecrawl (highest quality)
      case 2: return 0.2; // Google (medium quality)  
      case 1: return 0.1; // Brave (initial context)
      default: return 0;
    }
  }

  private createTargetedQuery(originalQuery: string): string {
    const lowerQuery = originalQuery.toLowerCase();
    
    // Fashion item mappings for more specific searches
    const fashionMappings: Record<string, string[]> = {
      'jeans': ['jeans', 'denim'],
      'baggy jeans': ['baggy jeans', 'loose fit jeans', 'relaxed jeans', 'oversized jeans'],
      'skinny jeans': ['skinny jeans', 'slim fit jeans', 'tight jeans'],
      'dress': ['dress', 'midi dress', 'maxi dress', 'mini dress'],
      'shirt': ['shirt', 'blouse', 'top'],
      'jacket': ['jacket', 'blazer', 'coat'],
      'sneakers': ['sneakers', 'athletic shoes', 'running shoes'],
      'boots': ['boots', 'ankle boots', 'knee boots'],
      'bag': ['bag', 'handbag', 'purse', 'tote'],
    };
    
    // Find the most specific mapping
    for (const [key, terms] of Object.entries(fashionMappings)) {
      if (lowerQuery.includes(key)) {
        // Use the most specific terms and add size/style context
        const specificTerms = terms.join(' OR ');
        return `(${specificTerms}) -category -categories -collection -sale -clearance`;
      }
    }
    
    // Fallback: use original query with better exclusions
    return `${originalQuery} -category -categories -collection -collections -"shop all" -sale -clearance -gift -card`;
  }

  private calculateQueryRelevance(title: string, description: string, originalQuery: string): number {
    const searchTerms = originalQuery.toLowerCase().split(' ');
    const text = `${title} ${description}`.toLowerCase();
    
    let score = 0;
    let maxScore = 0;
    
    // Exact phrase match gets highest score
    if (text.includes(originalQuery.toLowerCase())) {
      score += 1.0;
    }
    maxScore += 1.0;
    
    // Individual term matches
    searchTerms.forEach(term => {
      if (text.includes(term)) {
        score += 0.3;
      }
      maxScore += 0.3;
    });
    
    // Bonus for fashion-specific terms
    const fashionTerms = ['jeans', 'denim', 'dress', 'shirt', 'top', 'jacket', 'pants', 'skirt'];
    fashionTerms.forEach(term => {
      if (text.includes(term) && searchTerms.some(st => st.includes(term))) {
        score += 0.2;
      }
    });
    maxScore += 0.2;
    
    // Penalty for irrelevant categories
    const irrelevantTerms = ['gift card', 'clearance', 'sale', 'promotion', 'category', 'collection'];
    irrelevantTerms.forEach(term => {
      if (text.includes(term)) {
        score -= 0.3;
      }
    });
    
    return Math.max(0, Math.min(1, score / maxScore));
  }

  private extractTrendingKeywords(braveResults: FashionSearchResult[]): string[] {
    const keywords: string[] = [];
    
    braveResults.slice(0, 5).forEach(result => {
      // Extract meaningful keywords from titles and descriptions
      const text = `${result.title} ${result.description || ''}`.toLowerCase();
      
      // Fashion-specific keyword patterns
      const fashionTerms = text.match(/\b(oversized|cropped|vintage|retro|minimalist|boho|preppy|streetwear|athleisure|sustainable|eco-friendly|organic|cotton|linen|silk|cashmere|denim|leather|suede|velvet)\b/g) || [];
      
      // Style descriptors
      const styleTerms = text.match(/\b(flowy|fitted|loose|tight|baggy|slim|wide-leg|high-waisted|low-rise|midi|maxi|mini|ankle|knee-length)\b/g) || [];
      
      // Color and pattern terms
      const visualTerms = text.match(/\b(floral|striped|polka dot|geometric|solid|neutral|pastel|neon|metallic|matte|glossy|textured)\b/g) || [];
      
      keywords.push(...fashionTerms, ...styleTerms, ...visualTerms);
    });

    // Return unique keywords, limit to top 10
    return Array.from(new Set(keywords)).slice(0, 10);
  }

  private formatGooglePrice(price: { value: string; currency: string }): string {
    const currencySymbols: Record<string, string> = {
      'USD': '$',
      'EUR': '€',
      'GBP': '£',
      'JPY': '¥'
    };
    
    const symbol = currencySymbols[price.currency] || '$';
    const value = parseFloat(price.value);
    
    return `${symbol}${value.toFixed(2).replace(/\.00$/, '')}`;
  }

  // Helper method to get current search state
  getCurrentState(): ProgressiveSearchState | null {
    return this.currentSearchState;
  }

  // Helper method to get results from a specific stage
  getStageResults(stage: 'brave' | 'google' | 'firecrawl'): FashionSearchResult[] {
    if (!this.currentSearchState) return [];
    
    const stageResult = this.currentSearchState.stageResults.get(stage);
    return stageResult?.results || [];
  }

  // Clean up method
  cleanup(): void {
    this.currentSearchState = null;
  }
}

// Export singleton instance
export const asyncSearchOrchestrator = new AsyncSearchOrchestrator();