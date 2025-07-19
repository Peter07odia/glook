import { supabase } from '../lib/supabase';
import { logger } from '../lib/logger';

interface InternetSearchFilters {
  safeSearch?: 'off' | 'moderate' | 'strict';
  country?: string;
  freshness?: string;
  count?: number;
  provider?: 'brave' | 'serpapi';
  useAI?: boolean; // Enable/disable AI processing
}

interface InternetSearchResult {
  id: string;
  title: string;
  description?: string;
  url: string;
  image?: string;
  source: 'web';
  type?: 'web' | 'shopping' | 'news' | 'image';
  brand?: string;
  price?: string;
  originalPrice?: string;
  discount?: number;
  favicon?: string;
  publishedDate?: string;
  relevanceScore?: number;
  isVideo?: boolean;
  colors?: string[];
  tags?: string[];
  hasImages?: boolean;
  hasPrice?: boolean;
  hasBrand?: boolean;
  fashionRelevance?: number; // AI-computed fashion relevance score
  qualityScore?: number; // AI-computed quality score
  aiFiltered?: boolean; // Whether result was processed by AI
}

interface InternetSearchResponse {
  success: boolean;
  message?: string;
  query: {
    original: string;
    searchType: 'internet';
    provider: string;
    filters?: InternetSearchFilters;
  };
  results: InternetSearchResult[];
  metadata: {
    totalResults: number;
    searchTime: number;
    timestamp: string;
    page: number;
    hasNextPage: boolean;
    sources: string[];
    searchId: string;
    processingTime: number;
    aiProcessingTime?: number;
    originalResultCount?: number;
    filteredResultCount?: number;
  };
  userContext: {
    userId: string;
    sessionId: string | null;
    searchHistory: any[];
    preferences: any;
  };
  suggestions?: {
    relatedSearches: string[];
    searchTips: string[];
  };
  aiOptimization?: {
    optimizedQuery: string;
    originalQuery: string;
    intent: 'shopping' | 'browsing' | 'research' | 'comparison';
    fashionCategory: string[];
    suggestedBrands: string[];
    styleContext: string[];
    confidence: number;
    processingTime: number;
  };
  queryInsights?: {
    suggestedFilters: string[];
    relatedQueries: string[];
    fashionTips: string[];
  };
}

interface InternetSearchParams {
  query: string;
  userId?: string;
  sessionId?: string;
  filters?: InternetSearchFilters;
  limit?: number;
  userContext?: any;
}

class InternetSearchService {
  private readonly maxRetries = 2;
  private readonly requestTimeout = 30000; // 30 seconds

  /**
   * Perform internet search using Supabase Edge Function
   */
  async searchInternet(params: InternetSearchParams): Promise<InternetSearchResponse> {
    const searchStartTime = Date.now();
    
    try {
      const { query, userId, sessionId, filters, limit = 20, userContext } = params;

      if (!query || query.trim().length === 0) {
        throw new Error('Search query is required');
      }

      // Generate session ID if not provided
      const finalSessionId = sessionId || `internet_session_${userId || 'anonymous'}_${Date.now()}`;

      // Build search payload with fashion-focused defaults
      const searchPayload = {
        query: query.trim(),
        provider: filters?.provider || 'brave',
        useAI: filters?.useAI !== false, // Default to true (enable AI)
        searchType: 'web', // Use web search (hybrid causes rate limit issues on free plan)
        filters: {
          safeSearch: filters?.safeSearch || 'moderate',
          country: filters?.country || 'US',
          freshness: filters?.freshness,
          count: Math.min(limit, 50), // Cap at 50 results
          fashionOnly: true, // Enable strict fashion filtering
        },
      };

      logger.info('Starting internet search', { 
        query, 
        userId, 
        sessionId: finalSessionId, 
        provider: searchPayload.provider,
        useAI: searchPayload.useAI
      }, 'internet-search');

      console.log('🔍 Internet Search Starting:', {
        query: query.trim(),
        provider: searchPayload.provider,
        useAI: searchPayload.useAI,
        userId: userId || 'anonymous',
        sessionId: finalSessionId
      });

      // Call Supabase Edge Function with retry logic
      const response = await this.callEdgeFunctionWithRetry(searchPayload);

      if (!response.success) {
        throw new Error(response.error || 'Internet search failed');
      }

      // Transform results to match app interface
      const transformedResults = this.transformResults(response.results);

      // Build response in app format
      const searchResponse: InternetSearchResponse = {
        success: true,
        query: {
          original: query,
          searchType: 'internet',
          provider: response.provider,
          filters,
        },
        results: transformedResults,
        metadata: {
          totalResults: response.metadata.totalResults,
          searchTime: response.metadata.searchTime,
          timestamp: response.metadata.timestamp,
          page: response.metadata.page,
          hasNextPage: response.metadata.hasNextPage,
          sources: ['internet', response.provider],
          searchId: `internet_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          processingTime: response.metadata.searchTime,
          aiProcessingTime: response.metadata.aiProcessingTime,
          originalResultCount: response.metadata.originalResultCount,
          filteredResultCount: response.metadata.filteredResultCount,
        },
        userContext: {
          userId: userId || 'anonymous',
          sessionId: finalSessionId,
          searchHistory: [],
          preferences: userContext || {},
        },
        suggestions: {
          relatedSearches: this.generateRelatedSearches(query),
          searchTips: this.generateSearchTips(query),
        },
        aiOptimization: response.aiOptimization,
        queryInsights: response.queryInsights,
      };

      // Log search for analytics
      await this.logSearchQuery(params, searchResponse);

      logger.info('Internet search completed', {
        query,
        provider: response.provider,
        totalResults: response.metadata.totalResults,
        searchTime: response.metadata.searchTime,
        aiProcessingTime: response.metadata.aiProcessingTime,
        originalResultCount: response.metadata.originalResultCount,
        filteredResultCount: response.metadata.filteredResultCount,
        resultsWithImages: transformedResults.filter(r => r.hasImages).length,
        resultsWithPrices: transformedResults.filter(r => r.hasPrice).length,
        aiOptimized: !!response.aiOptimization,
        aiConfidence: response.aiOptimization?.confidence,
      }, 'internet-search');

      // Ensure minimum processing time for better UX (handled by frontend)
      // The search timing is managed by the SearchScreen component
      
      return searchResponse;

    } catch (error) {
      console.error('🚨 INTERNET SEARCH FAILED:', error);
      logger.error('Internet search failed', error, 'internet-search');
      
      // Return empty response with error message
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Internet search failed',
        query: {
          original: params.query,
          searchType: 'internet',
          provider: params.filters?.provider || 'brave',
          filters: params.filters,
        },
        results: [],
        metadata: {
          totalResults: 0,
          searchTime: 0,
          timestamp: new Date().toISOString(),
          page: 1,
          hasNextPage: false,
          sources: ['internet'],
          searchId: `error_${Date.now()}`,
          processingTime: 0,
        },
        userContext: {
          userId: params.userId || 'anonymous',
          sessionId: params.sessionId || null,
          searchHistory: [],
          preferences: {},
        },
      };
    }
  }

  /**
   * Search with specific provider
   */
  async searchWithProvider(query: string, provider: 'brave' | 'serpapi', userId?: string): Promise<InternetSearchResponse> {
    return this.searchInternet({
      query,
      userId,
      filters: { provider },
    });
  }

  /**
   * Search for shopping results specifically
   */
  async searchShopping(query: string, userId?: string): Promise<InternetSearchResponse> {
    return this.searchInternet({
      query: `${query} shop buy purchase`,
      userId,
      filters: { provider: 'serpapi' }, // SerpAPI has better shopping results
    });
  }

  /**
   * Search without AI optimization (for testing or performance)
   */
  async searchWithoutAI(query: string, provider: 'brave' | 'serpapi' = 'brave', userId?: string): Promise<InternetSearchResponse> {
    return this.searchInternet({
      query,
      userId,
      filters: { 
        provider,
        useAI: false // Explicitly disable AI
      },
    });
  }

  /**
   * Get search suggestions
   */
  async getSearchSuggestions(query: string): Promise<string[]> {
    try {
      if (query.length < 2) return [];
      
      // Generate basic suggestions based on query
      const suggestions = this.generateRelatedSearches(query);
      return suggestions.slice(0, 8);
    } catch (error) {
      logger.error('Failed to get search suggestions', error, 'internet-search');
      return [];
    }
  }

  /**
   * Call Edge Function with retry logic
   */
  private async callEdgeFunctionWithRetry(payload: any, retryCount = 0): Promise<any> {
    try {
      console.log('🚀 Calling Edge Function with payload:', JSON.stringify(payload, null, 2));
      
      const { data, error } = await supabase.functions.invoke('internet-search', {
        body: payload,
      });

      console.log('📥 Edge Function Response:', { 
        hasData: !!data, 
        hasError: !!error, 
        errorMessage: error?.message,
        dataKeys: data ? Object.keys(data) : [],
        dataSuccess: data?.success
      });

      if (error) {
        console.error('❌ Edge Function Error Details:', error);
        throw new Error(`Edge function error: ${error.message}`);
      }

      if (!data) {
        console.error('❌ No data returned from Edge function');
        throw new Error('No data returned from Edge function');
      }

      if (!data.success && data.message) {
        console.error('❌ Edge Function returned error:', data.message);
        throw new Error(data.message);
      }

      console.log('✅ Edge Function Success:', {
        resultCount: data.results?.length || 0,
        provider: data.provider,
        searchTime: data.metadata?.searchTime
      });

      return data;
    } catch (error) {
      console.error(`❌ Edge Function Call Failed (attempt ${retryCount + 1}):`, error);
      
      if (retryCount < this.maxRetries) {
        logger.warn(`Internet search retry ${retryCount + 1}/${this.maxRetries}`, error, 'internet-search');
        await new Promise(resolve => setTimeout(resolve, 1000 * (retryCount + 1))); // Exponential backoff
        return this.callEdgeFunctionWithRetry(payload, retryCount + 1);
      }
      throw error;
    }
  }

  /**
   * Transform raw search results to app format
   */
  private transformResults(rawResults: any[]): InternetSearchResult[] {
    return rawResults.map((item, index) => {
      const hasImages = !!(item.image || item.thumbnail);
      const hasPrice = !!item.price;
      const hasBrand = !!item.brand;

      return {
        id: item.id || `internet_${index}`,
        title: item.title || 'Untitled',
        description: item.description,
        url: item.url,
        image: item.image || item.thumbnail,
        source: 'web' as const,
        type: item.type || 'web',
        brand: item.brand,
        price: item.price,
        originalPrice: this.extractOriginalPrice(item.description),
        discount: this.calculateDiscount(item.price, item.originalPrice),
        favicon: item.favicon,
        publishedDate: item.publishedDate,
        relevanceScore: this.calculateRelevanceScore(item, index),
        isVideo: false, // Internet search doesn't return videos in this implementation
        colors: this.extractColors(item.title, item.description),
        tags: this.extractTags(item.title, item.description),
        hasImages,
        hasPrice,
        hasBrand,
        fashionRelevance: item.fashionRelevance,
        qualityScore: item.qualityScore,
        aiFiltered: item.aiFiltered,
      };
    });
  }

  /**
   * Calculate relevance score based on result position and content quality
   */
  private calculateRelevanceScore(item: any, index: number): number {
    let score = Math.max(0, 100 - (index * 5)); // Base score decreases with position
    
    // Boost score for results with images
    if (item.image) score += 10;
    
    // Boost score for shopping results with prices
    if (item.price) score += 15;
    
    // Boost score for branded items
    if (item.brand) score += 10;
    
    // Boost score for recent content
    if (item.publishedDate) score += 5;
    
    return Math.min(100, score);
  }

  /**
   * Extract colors from text
   */
  private extractColors(title?: string, description?: string): string[] {
    if (!title && !description) return [];
    
    const text = (title + ' ' + (description || '')).toLowerCase();
    const colors = [];
    
    const colorPatterns = [
      /\b(red|blue|green|yellow|orange|purple|pink|black|white|gray|grey|brown|navy|beige|tan|maroon|olive|teal|turquoise|coral|salmon|magenta|cyan|lime|indigo|violet|crimson|scarlet|azure|amber|gold|silver|bronze)\b/g
    ];
    
    colorPatterns.forEach(pattern => {
      const matches = text.match(pattern);
      if (matches) {
        colors.push(...matches);
      }
    });
    
    return [...new Set(colors)]; // Remove duplicates
  }

  /**
   * Extract tags from text
   */
  private extractTags(title?: string, description?: string): string[] {
    if (!title && !description) return [];
    
    const text = (title + ' ' + (description || '')).toLowerCase();
    const tags = [];
    
    // Fashion-related tags
    const fashionTerms = [
      'dress', 'shirt', 'pants', 'jeans', 'skirt', 'jacket', 'coat', 'sweater',
      'shoes', 'boots', 'sneakers', 'heels', 'sandals', 'accessories', 'bag',
      'jewelry', 'watch', 'casual', 'formal', 'vintage', 'modern', 'trendy'
    ];
    
    fashionTerms.forEach(term => {
      if (text.includes(term)) {
        tags.push(term);
      }
    });
    
    return tags;
  }

  /**
   * Extract original price from description
   */
  private extractOriginalPrice(description?: string): string | undefined {
    if (!description) return undefined;
    
    // Look for crossed out prices or "was" prices
    const patterns = [
      /was\s*\$?[\d,]+\.?\d*/gi,
      /originally\s*\$?[\d,]+\.?\d*/gi,
      /\$[\d,]+\.?\d*\s*\(was\s*\$[\d,]+\.?\d*\)/gi
    ];
    
    for (const pattern of patterns) {
      const match = description.match(pattern);
      if (match) {
        const numbers = match[0].match(/\$?[\d,]+\.?\d*/);
        if (numbers) {
          return numbers[0].startsWith('$') ? numbers[0] : `$${numbers[0]}`;
        }
      }
    }
    
    return undefined;
  }

  /**
   * Calculate discount percentage
   */
  private calculateDiscount(currentPrice?: string, originalPrice?: string): number | undefined {
    if (!currentPrice || !originalPrice) return undefined;
    
    const current = parseFloat(currentPrice.replace(/[$,]/g, ''));
    const original = parseFloat(originalPrice.replace(/[$,]/g, ''));
    
    if (current && original && original > current) {
      return Math.round(((original - current) / original) * 100);
    }
    
    return undefined;
  }

  /**
   * Generate related search suggestions
   */
  private generateRelatedSearches(query: string): string[] {
    const suggestions = [];
    const lowerQuery = query.toLowerCase();
    
    // Add color variations
    if (!lowerQuery.includes('black')) suggestions.push(`black ${query}`);
    if (!lowerQuery.includes('white')) suggestions.push(`white ${query}`);
    if (!lowerQuery.includes('red')) suggestions.push(`red ${query}`);
    if (!lowerQuery.includes('blue')) suggestions.push(`blue ${query}`);
    
    // Add style variations
    if (!lowerQuery.includes('casual')) suggestions.push(`casual ${query}`);
    if (!lowerQuery.includes('formal')) suggestions.push(`formal ${query}`);
    if (!lowerQuery.includes('vintage')) suggestions.push(`vintage ${query}`);
    
    // Add shopping-specific terms
    suggestions.push(`${query} sale`);
    suggestions.push(`${query} discount`);
    suggestions.push(`${query} cheap`);
    suggestions.push(`${query} designer`);
    
    return suggestions;
  }

  /**
   * Generate search tips
   */
  private generateSearchTips(query: string): string[] {
    return [
      'Try adding color keywords like "red" or "blue"',
      'Include brand names for specific results',
      'Use "sale" or "discount" to find deals',
      'Add size information for better matches',
      'Try style terms like "casual" or "formal"',
    ];
  }

  /**
   * Log search query for analytics
   */
  private async logSearchQuery(params: InternetSearchParams, response: InternetSearchResponse) {
    try {
      logger.info('Internet search analytics', {
        query: params.query,
        userId: params.userId,
        provider: response.query.provider,
        totalResults: response.metadata.totalResults,
        searchTime: response.metadata.searchTime,
        hasResults: response.results.length > 0,
      }, 'internet-search-analytics');
    } catch (error) {
      logger.error('Failed to log search analytics', error, 'internet-search');
    }
  }
}

export const internetSearchService = new InternetSearchService();
export default internetSearchService;