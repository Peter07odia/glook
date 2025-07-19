import { supabase } from '../lib/supabase';
import { logger } from '../lib/logger';
import { intelligentSearchService } from './intelligentSearchService';
import { affiliateLinkService } from './affiliateLinkService';
import { mockIntelligentSearchService } from './mockIntelligentSearch';

interface SearchFilters {
  colors?: string[];
  categories?: string[];
  brands?: string[];
  priceRange?: {
    min: number;
    max: number;
  };
  source?: 'web' | 'database' | 'all';
}

interface SearchResult {
  id: string;
  title: string;
  description?: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  discount?: number;
  images?: string[];
  availability?: string;
  url?: string;
  source: 'scraped' | 'web' | 'database' | 'image';
  type?: 'product' | 'fashion_item' | 'web_result' | 'image_result';
  relevanceScore?: number;
  isVideo?: boolean;
  colors?: string[];
  tags?: string[];
  hasImages?: boolean;
  hasPrice?: boolean;
  hasBrand?: boolean;
  scrapedAt?: string;
}

interface SmartSearchResponse {
  success: boolean;
  message?: string;
  query: {
    original: string;
    searchType: 'text' | 'image';
    colors?: string[];
    category?: string;
    style?: string;
    brands?: string[];
    intent?: string;
  };
  results: SearchResult[];
  metadata: {
    totalResults: number;
    scrapedResults: number;
    webResults: number;
    databaseResults: number;
    imageResults?: number;
    sources: string[];
    searchId: string;
    searchType: 'text' | 'image';
    timestamp: string;
    hasMemory: boolean;
    processingTime: number;
    topBrands: string[];
    priceRange?: {
      min: number;
      max: number;
      average: number;
    };
    imageStats?: {
      totalImages: number;
      productsWithImages: number;
      averageImagesPerProduct: number;
    };
  };
  userContext: {
    userId: string;
    sessionId: string | null;
    searchHistory: any[];
    preferences: any;
  };
  debug?: {
    inputsProcessed?: number;
    scrapedResultsFound?: number;
    validResultsAfterProcessing?: number;
    memoryDataFound?: boolean;
    queryDataFound?: boolean;
    averageRelevanceScore?: number;
  };
  imageAnalysis?: {
    analysis?: string;
    model?: string;
    usage?: any;
    type?: string;
    skipped?: boolean;
    reason?: string;
    timestamp?: string;
  };
  suggestions?: {
    tryBroaderTerms: string[];
    popularSearches: string[];
    searchTips: string[];
  };
}

interface SearchParams {
  query: string;
  userId?: string;
  sessionId?: string;
  filters?: SearchFilters;
  limit?: number;
  offset?: number;
  userContext?: any;
}

class SmartSearchService {
  private readonly n8nBaseUrl: string;
  private readonly webhookEndpoint: string;
  private readonly intelligentWebhookEndpoint: string;

  constructor() {
    this.n8nBaseUrl = process.env.EXPO_PUBLIC_N8N_BASE_URL || 'https://jabaranks7.app.n8n.cloud';
    this.webhookEndpoint = '/webhook/enhanced-smart-search';
    this.intelligentWebhookEndpoint = '/webhook/intelligent-search';
  }

  /**
   * Perform intelligent search with GPT-4 query parsing and smart caching
   */
  async searchWithIntelligence(params: SearchParams): Promise<SmartSearchResponse> {
    try {
      const { query, userId, sessionId, filters, limit = 20, userContext } = params;

      logger.info('Starting intelligent fashion search', { query, userId }, 'intelligent-search');

      // Use the enhanced n8n intelligent workflow
      const intelligentPayload = {
        query: query.trim(),
        userId: userId || 'anonymous',
        sessionId: sessionId || `session_${userId || 'anonymous'}_${Date.now()}`,
        searchType: 'intelligent',
        filters: {
          colors: filters?.colors || [],
          categories: filters?.categories || [],
          brands: filters?.brands || [],
          priceRange: filters?.priceRange,
          source: 'all'
        },
        maxResults: limit,
        userContext: userContext || {},
        timestamp: new Date().toISOString(),
      };

      logger.info('Calling intelligent n8n workflow', { query, userId }, 'intelligent-search');
      
      const intelligentResponse = await this.callIntelligentN8nWorkflow(intelligentPayload);

      if (intelligentResponse.success) {
        // Always enhance results with your affiliate link for revenue
        const enhancedResults = affiliateLinkService.enhanceResultsWithAffiliateLinks(
          intelligentResponse.results || [],
          query
        );

        // Convert intelligent search response to SmartSearchResponse format
        return {
          success: true,
          query: {
            original: query,
            searchType: 'text' as const,
            colors: intelligentResponse.intent.colors,
            category: intelligentResponse.intent.category,
            style: intelligentResponse.intent.style,
            brands: intelligentResponse.intent.brand ? [intelligentResponse.intent.brand] : [],
            intent: `${intelligentResponse.intent.confidence * 100}% confidence`
          },
          results: enhancedResults.map(result => ({
            id: result.id,
            title: result.title,
            brand: result.brand,
            price: result.price,
            image: result.image,
            source: result.source as any,
            url: result.url,
            relevanceScore: result.relevanceScore,
            hasImages: !!result.image,
            hasPrice: !!result.price,
            hasBrand: !!result.brand,
            affiliate: result.affiliate
          })),
          metadata: {
            totalResults: enhancedResults.length,
            scrapedResults: 0,
            webResults: intelligentResponse.metadata.sources.includes('web') ? intelligentResponse.results.length : 0,
            databaseResults: intelligentResponse.metadata.sources.includes('database') ? intelligentResponse.results.length : 0,
            sources: intelligentResponse.metadata.sources,
            searchId: intelligentResponse.metadata.queryHash,
            searchType: 'text' as const,
            timestamp: new Date().toISOString(),
            hasMemory: !!intelligentResponse.userContext,
            processingTime: intelligentResponse.metadata.processingTime,
            topBrands: [...new Set(enhancedResults.map(r => r.brand).filter(Boolean))].slice(0, 5),
            priceRange: this.calculatePriceRange(enhancedResults)
          },
          userContext: {
            userId: userId || 'anonymous',
            sessionId: sessionId || null,
            searchHistory: intelligentResponse.userContext?.searchHistory || [],
            preferences: intelligentResponse.userContext?.preferences || {}
          },
          suggestions: {
            tryBroaderTerms: intelligentResponse.suggestions || [],
            popularSearches: [],
            searchTips: ['Try adding color or style preferences', 'Be specific about occasion or event']
          }
        };
      }

      // Fallback to mock intelligent search if n8n workflow fails
      logger.info('n8n workflow not available, using mock intelligent search', { query }, 'intelligent-search');
      return await mockIntelligentSearchService.searchWithIntelligence(params);
      
    } catch (error) {
      logger.error('Intelligent search failed, falling back to mock search', error, 'intelligent-search');
      
      try {
        return await mockIntelligentSearchService.searchWithIntelligence(params);
      } catch (mockError) {
        logger.error('Mock search also failed', mockError, 'intelligent-search');
        return this.searchFashion(params);
      }
    }
  }

  /**
   * Perform enhanced smart search using n8n workflow with memory and scraping
   */
  async searchFashion(params: SearchParams): Promise<SmartSearchResponse> {
    try {
      const { query, userId, sessionId, filters, limit = 20, offset = 0, userContext } = params;

      // Generate session ID if not provided
      const finalSessionId = sessionId || `session_${userId || 'anonymous'}_${Date.now()}`;

      // Build enhanced search payload
      const searchPayload = {
        query: query.trim(),
        userId: userId || 'anonymous',
        sessionId: finalSessionId,
        searchType: 'text',
        filters: {
          colors: filters?.colors || [],
          categories: filters?.categories || [],
          brands: filters?.brands || [],
          priceRange: filters?.priceRange,
          source: 'web_only', // Enhanced workflow uses web-only search
        },
        maxResults: limit,
        offset,
        userContext: userContext || {},
        timestamp: new Date().toISOString(),
      };

      logger.info('Starting enhanced smart search', { query, userId, sessionId: finalSessionId, filters }, 'enhanced-search');

      // Call enhanced n8n workflow
      console.log('🚀 Calling enhanced n8n workflow with payload:', JSON.stringify(searchPayload, null, 2));
      const response = await this.callEnhancedN8nWorkflow(searchPayload);
      
      console.log('📥 Received enhanced n8n response:', JSON.stringify(response, null, 2));
      
      if (!response.success) {
        console.log('❌ Enhanced n8n workflow returned success: false, using fallback');
        throw new Error(response.message || 'Enhanced search failed');
      }
      
      // Validate response structure
      if (!response.results) {
        console.log('⚠️ Enhanced n8n workflow returned no results array, using fallback');
        throw new Error('No results from enhanced n8n workflow');
      }
      
      // Log enhanced search results
      console.log(`📊 Enhanced search results received:`, {
        total: response.metadata?.totalResults || 0,
        scraped: response.metadata?.scrapedResults || 0,
        withImages: response.metadata?.imageStats?.productsWithImages || 0,
        withPrices: response.results.filter((r: SearchResult) => r.hasPrice).length,
        topBrands: response.metadata?.topBrands || [],
        processingTime: response.metadata?.processingTime || 0,
        hasMemory: response.metadata?.hasMemory || false
      });

      // Log search for analytics (enhanced)
      await this.logEnhancedSearchQuery(params, response);

      return response;
    } catch (error) {
      logger.error('Enhanced smart search failed', error, 'enhanced-search');
      
      // Fallback to basic search if enhanced fails
      return this.fallbackBasicSearch(params);
    }
  }

  /**
   * Search with enhanced color and style filtering
   */
  async searchWithColors(query: string, colors: string[], userId?: string, sessionId?: string): Promise<SmartSearchResponse> {
    return this.searchFashion({
      query,
      userId,
      sessionId,
      filters: { colors, source: 'web' },
    });
  }

  /**
   * Search similar items by image (enhanced)
   */
  async searchByImage(imageUri: string, userId?: string, sessionId?: string): Promise<SmartSearchResponse> {
    try {
      const finalSessionId = sessionId || `session_${userId || 'anonymous'}_${Date.now()}`;
      
      const searchPayload = {
        query: 'image_search',
        imageUri,
        userId: userId || 'anonymous',
        sessionId: finalSessionId,
        searchType: 'image',
        maxResults: 20,
        offset: 0,
        filters: {},
        userContext: {},
        timestamp: new Date().toISOString(),
      };

      logger.info('Starting enhanced image search', { imageUri, userId, sessionId: finalSessionId }, 'enhanced-search');

      const response = await this.callEnhancedN8nWorkflow(searchPayload);
      
      if (!response.success) {
        throw new Error(response.message || 'Enhanced image search failed');
      }

      return response;
    } catch (error) {
      logger.error('Enhanced image search failed', error, 'enhanced-search');
      
      // Return empty results for image search fallback
      return {
        success: false,
        query: {
          original: 'image_search',
          searchType: 'image',
        },
        results: [],
        metadata: {
          totalResults: 0,
          scrapedResults: 0,
          webResults: 0,
          databaseResults: 0,
          sources: [],
          searchId: `search_${Date.now()}`,
          searchType: 'image',
          timestamp: new Date().toISOString(),
          hasMemory: false,
          processingTime: 0,
          topBrands: []
        },
        userContext: {
          userId: userId || 'anonymous',
          sessionId: sessionId || null,
          searchHistory: [],
          preferences: {}
        },
        message: 'Image search temporarily unavailable'
      };
    }
  }

  /**
   * Get user search history and preferences
   */
  async getUserSearchContext(userId: string, sessionId?: string): Promise<any> {
    try {
      const { data, error } = await supabase
        .from('user_search_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) {
        logger.error('Failed to get user search context', error, 'enhanced-search');
        return { searchHistory: [], preferences: {} };
      }

      return {
        searchHistory: data?.map(session => ({
          sessionId: session.session_id,
          context: session.search_context,
          timestamp: session.created_at
        })) || [],
        preferences: data?.[0]?.preferences || {}
      };
    } catch (error) {
      logger.error('Error getting user search context', error, 'enhanced-search');
      return { searchHistory: [], preferences: {} };
    }
  }

  /**
   * Update user search preferences
   */
  async updateUserPreferences(userId: string, sessionId: string, preferences: any): Promise<void> {
    try {
      const { error } = await supabase
        .rpc('update_search_session_context', {
          p_session_id: sessionId,
          p_user_id: userId,
          p_preferences: preferences
        });

      if (error) {
        logger.error('Failed to update user preferences', error, 'enhanced-search');
      }
    } catch (error) {
      logger.error('Error updating user preferences', error, 'enhanced-search');
    }
  }

  /**
   * Get search suggestions based on user history
   */
  async getSearchSuggestions(query: string, userId?: string): Promise<string[]> {
    try {
      // Get user's recent searches for personalized suggestions
      const userContext = userId ? await this.getUserSearchContext(userId) : null;
      
      // Basic suggestions based on query
      const suggestions = await this.getBasicSuggestions(query);
      
      // Add personalized suggestions from user history
      if (userContext?.searchHistory) {
        const historySuggestions = userContext.searchHistory
          .slice(0, 5)
          .map((session: any) => session.context?.lastQuery)
          .filter((q: string) => q && q !== query);
        
        suggestions.push(...historySuggestions);
      }
      
      return [...new Set(suggestions)].slice(0, 10);
    } catch (error) {
      logger.error('Error getting search suggestions', error, 'enhanced-search');
      return [];
    }
  }

  /**
   * Call intelligent n8n workflow with GPT-4 optimization
   */
  private async callIntelligentN8nWorkflow(payload: any): Promise<SmartSearchResponse> {
    const url = `${this.n8nBaseUrl}${this.intelligentWebhookEndpoint}`;
    
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'ColorsOfLife-IntelligentSearch/2.0',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Intelligent n8n workflow HTTP error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      // Validate response structure
      if (!data || typeof data !== 'object') {
        throw new Error('Invalid response format from intelligent n8n workflow');
      }

      logger.info('Intelligent n8n workflow completed successfully', {
        success: data.success,
        resultCount: data.results?.length || 0,
        aiConfidence: data.metadata?.aiConfidence,
        processingTime: data.metadata?.processingTime
      }, 'intelligent-search');

      return data as SmartSearchResponse;
    } catch (error) {
      logger.error('Intelligent n8n workflow call failed', error, 'intelligent-search');
      throw error;
    }
  }

  /**
   * Call enhanced n8n workflow
   */
  private async callEnhancedN8nWorkflow(payload: any): Promise<SmartSearchResponse> {
    const url = `${this.n8nBaseUrl}${this.webhookEndpoint}`;
    
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'ColorsOfLife-EnhancedSearch/2.0',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Enhanced n8n workflow HTTP error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      // Validate response structure
      if (!data || typeof data !== 'object') {
        throw new Error('Invalid response format from enhanced n8n workflow');
      }

      return data as SmartSearchResponse;
    } catch (error) {
      logger.error('Enhanced n8n workflow call failed', error, 'enhanced-search');
      throw error;
    }
  }

  /**
   * Fallback to basic search if enhanced fails
   */
  private async fallbackBasicSearch(params: SearchParams): Promise<SmartSearchResponse> {
    try {
      // Try the old workflow as fallback
      const fallbackPayload = {
        query: params.query,
        userId: params.userId || 'anonymous',
        searchType: 'text',
        filters: params.filters || {},
        maxResults: params.limit || 20,
        offset: params.offset || 0,
        timestamp: new Date().toISOString(),
      };

      const fallbackUrl = `${this.n8nBaseUrl}/webhook/smart-search-fixed`;
      const response = await fetch(fallbackUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(fallbackPayload),
      });

      if (response.ok) {
        const data = await response.json();
        
        // Convert old format to new format
        return {
          success: true,
          query: {
            original: params.query,
            searchType: 'text',
          },
          results: data.results || [],
          metadata: {
            totalResults: data.metadata?.totalResults || 0,
            scrapedResults: 0,
            webResults: data.metadata?.webResults || 0,
            databaseResults: data.metadata?.databaseResults || 0,
            sources: data.metadata?.sources || ['web'],
            searchId: data.metadata?.searchId || `fallback_${Date.now()}`,
            searchType: 'text',
            timestamp: new Date().toISOString(),
            hasMemory: false,
            processingTime: 0,
            topBrands: data.metadata?.topBrands || []
          },
          userContext: {
            userId: params.userId || 'anonymous',
            sessionId: params.sessionId || null,
            searchHistory: [],
            preferences: {}
          }
        };
      }
    } catch (error) {
      logger.error('Fallback search also failed', error, 'enhanced-search');
    }

    // Ultimate fallback - return empty results
    return {
      success: false,
      query: {
        original: params.query,
        searchType: 'text',
      },
      results: [],
      metadata: {
        totalResults: 0,
        scrapedResults: 0,
        webResults: 0,
        databaseResults: 0,
        sources: [],
        searchId: `empty_${Date.now()}`,
        searchType: 'text',
        timestamp: new Date().toISOString(),
        hasMemory: false,
        processingTime: 0,
        topBrands: []
      },
      userContext: {
        userId: params.userId || 'anonymous',
        sessionId: params.sessionId || null,
        searchHistory: [],
        preferences: {}
      },
      message: 'Search temporarily unavailable'
    };
  }

  /**
   * Log enhanced search query for analytics
   */
  private async logEnhancedSearchQuery(params: SearchParams, response: SmartSearchResponse) {
    try {
      // Store in user search history
      if (params.userId && params.sessionId) {
        await this.updateUserPreferences(params.userId, params.sessionId, {
          lastQuery: params.query,
          lastSearchTime: new Date().toISOString(),
          searchCount: (response.userContext.preferences?.searchCount || 0) + 1
        });
      }

      // Log search event
      logger.info('Enhanced search completed', {
        query: params.query,
        userId: params.userId,
        sessionId: params.sessionId,
        resultCount: response.results.length,
        processingTime: response.metadata.processingTime,
        hasMemory: response.metadata.hasMemory,
        topBrands: response.metadata.topBrands
      }, 'enhanced-search');
    } catch (error) {
      logger.error('Failed to log enhanced search query', error, 'enhanced-search');
    }
  }

  /**
   * Calculate price range from results
   */
  private calculatePriceRange(results: any[]): { min: number; max: number; average: number } | undefined {
    const prices = results
      .map(r => r.price)
      .filter(Boolean)
      .map(p => parseFloat(p.replace(/[^0-9.]/g, '')))
      .filter(p => !isNaN(p) && p > 0);

    if (prices.length === 0) return undefined;

    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const average = prices.reduce((sum, price) => sum + price, 0) / prices.length;

    return { min, max, average: Math.round(average * 100) / 100 };
  }

  /**
   * Get basic search suggestions
   */
  private async getBasicSuggestions(query: string): Promise<string[]> {
    const suggestions = [];
    const lowerQuery = query.toLowerCase();

    // Color-based suggestions
    if (lowerQuery.includes('red')) suggestions.push('red dress', 'red shoes', 'red jacket');
    if (lowerQuery.includes('blue')) suggestions.push('blue jeans', 'blue shirt', 'blue dress');
    if (lowerQuery.includes('black')) suggestions.push('black dress', 'black shoes', 'black jacket');

    // Category-based suggestions
    if (lowerQuery.includes('dress')) suggestions.push('summer dress', 'party dress', 'casual dress');
    if (lowerQuery.includes('shoe')) suggestions.push('sneakers', 'boots', 'heels');
    if (lowerQuery.includes('jacket')) suggestions.push('leather jacket', 'denim jacket', 'winter jacket');

    // Style-based suggestions
    if (lowerQuery.includes('casual')) suggestions.push('casual wear', 'casual shoes', 'casual dress');
    if (lowerQuery.includes('formal')) suggestions.push('formal wear', 'formal dress', 'formal shoes');

    return suggestions.slice(0, 5);
  }
}

export const smartSearchService = new SmartSearchService();
export default smartSearchService;