import { supabase } from '../lib/supabase';
import { logger } from '../lib/logger';

interface SearchIntent {
  category?: string;
  style?: string;
  colors?: string[];
  priceRange?: { min: number; max: number };
  occasion?: string;
  brand?: string;
  size?: string;
  material?: string;
  confidence: number;
  expandedQuery: string;
  suggestions?: string[];
}

interface IntelligentSearchParams {
  query: string;
  userId?: string;
  sessionId?: string;
  userContext?: any;
  limit?: number;
}

interface IntelligentSearchResponse {
  success: boolean;
  intent: SearchIntent;
  results: any[];
  metadata: {
    totalResults: number;
    processingTime: number;
    aiProcessingTime: number;
    cacheHit: boolean;
    sources: string[];
    queryHash: string;
  };
  suggestions?: string[];
  userContext?: any;
}

class IntelligentSearchService {
  private readonly openAIApiKey: string;
  private readonly cacheEnabled: boolean = true;
  private readonly cacheExpiryHours: number = 24;

  constructor() {
    this.openAIApiKey = process.env.EXPO_PUBLIC_OPENAI_API_KEY || '';
  }

  /**
   * Main intelligent search method that combines GPT-4 query parsing with smart caching
   */
  async searchWithIntelligence(params: IntelligentSearchParams): Promise<IntelligentSearchResponse> {
    const startTime = Date.now();
    
    try {
      logger.info('Starting intelligent search', { query: params.query, userId: params.userId }, 'intelligent-search');

      // Step 1: Generate query hash for caching
      const queryHash = await this.generateQueryHash(params);
      
      // Step 2: Check cache first
      if (this.cacheEnabled) {
        const cachedResult = await this.getCachedResults(queryHash);
        if (cachedResult) {
          logger.info('Cache hit for intelligent search', { queryHash }, 'intelligent-search');
          return {
            ...cachedResult,
            metadata: {
              ...cachedResult.metadata,
              cacheHit: true,
              processingTime: Date.now() - startTime
            }
          };
        }
      }

      // Step 3: Parse query with GPT-4 intelligence
      const aiStartTime = Date.now();
      const intent = await this.parseQueryWithAI(params.query, params.userContext);
      const aiProcessingTime = Date.now() - aiStartTime;

      // Step 4: Get user context and preferences
      const userContext = await this.getUserContext(params.userId, params.sessionId);

      // Step 5: Execute intelligent search using enhanced query
      const searchResults = await this.executeEnhancedSearch(intent, params, userContext);

      // Step 6: Rank and filter results using AI
      const rankedResults = await this.rankResultsWithAI(searchResults.results, intent, userContext);

      // Step 7: Generate intelligent suggestions
      const suggestions = await this.generateSmartSuggestions(intent, userContext);

      const response: IntelligentSearchResponse = {
        success: true,
        intent,
        results: rankedResults,
        metadata: {
          totalResults: rankedResults.length,
          processingTime: Date.now() - startTime,
          aiProcessingTime,
          cacheHit: false,
          sources: searchResults.sources || ['intelligent'],
          queryHash
        },
        suggestions,
        userContext
      };

      // Step 8: Cache the results
      if (this.cacheEnabled) {
        await this.cacheResults(queryHash, response, params);
      }

      // Step 9: Update user context and analytics
      await this.updateUserContext(params.userId, params.sessionId, intent, response);

      logger.info('Intelligent search completed', {
        query: params.query,
        resultCount: rankedResults.length,
        processingTime: response.metadata.processingTime,
        aiProcessingTime
      }, 'intelligent-search');

      return response;

    } catch (error) {
      logger.error('Intelligent search failed', error, 'intelligent-search');
      
      // Fallback to basic search
      return this.fallbackToBasicSearch(params, startTime);
    }
  }

  /**
   * Parse user query using GPT-4 to extract intent and enhance search terms
   */
  private async parseQueryWithAI(query: string, userContext?: any): Promise<SearchIntent> {
    try {
      const prompt = this.buildQueryParsingPrompt(query, userContext);
      
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.openAIApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4-turbo-preview',
          messages: [
            {
              role: 'system',
              content: 'You are a fashion search intelligence AI that parses user queries and extracts structured search intent. Always respond with valid JSON.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          functions: [
            {
              name: 'parse_fashion_query',
              description: 'Parse a fashion search query and extract structured intent',
              parameters: {
                type: 'object',
                properties: {
                  category: { type: 'string', description: 'Product category (dress, shoes, tops, etc.)' },
                  style: { type: 'string', description: 'Style preference (casual, formal, vintage, etc.)' },
                  colors: { type: 'array', items: { type: 'string' }, description: 'Colors mentioned' },
                  priceRange: { 
                    type: 'object', 
                    properties: { 
                      min: { type: 'number' }, 
                      max: { type: 'number' } 
                    } 
                  },
                  occasion: { type: 'string', description: 'Occasion or event' },
                  brand: { type: 'string', description: 'Brand preference' },
                  size: { type: 'string', description: 'Size preference' },
                  material: { type: 'string', description: 'Material preference' },
                  confidence: { type: 'number', minimum: 0, maximum: 1, description: 'Confidence in parsing' },
                  expandedQuery: { type: 'string', description: 'Enhanced search terms' },
                  suggestions: { type: 'array', items: { type: 'string' }, description: 'Related search suggestions' }
                },
                required: ['confidence', 'expandedQuery']
              }
            }
          ],
          function_call: { name: 'parse_fashion_query' },
          temperature: 0.3,
          max_tokens: 500
        })
      });

      if (!response.ok) {
        throw new Error(`OpenAI API error: ${response.status}`);
      }

      const data = await response.json();
      const functionCall = data.choices[0]?.message?.function_call;
      
      if (functionCall?.arguments) {
        const intent = JSON.parse(functionCall.arguments);
        logger.info('AI query parsing successful', { 
          originalQuery: query, 
          parsedIntent: intent 
        }, 'intelligent-search');
        
        return intent;
      }

      throw new Error('No function call response from GPT-4');

    } catch (error) {
      logger.error('AI query parsing failed', error, 'intelligent-search');
      
      // Fallback to basic parsing
      return this.fallbackQueryParsing(query);
    }
  }

  /**
   * Execute enhanced search using multiple sources and AI-enhanced query
   */
  private async executeEnhancedSearch(
    intent: SearchIntent, 
    params: IntelligentSearchParams, 
    userContext: any
  ): Promise<{ results: any[]; sources: string[] }> {
    const searchPromises: Promise<any>[] = [];
    const sources: string[] = [];

    // Search affiliate products if available
    searchPromises.push(this.searchAffiliateProducts(intent, params.limit));
    sources.push('affiliate');

    // Search existing fashion items
    searchPromises.push(this.searchExistingFashionItems(intent, params.limit));
    sources.push('database');

    // Search web if needed (using existing service)
    if (intent.confidence < 0.8 || !intent.category) {
      const { smartSearchService } = await import('./smartSearchService');
      searchPromises.push(
        smartSearchService.searchFashion({
          query: intent.expandedQuery,
          userId: params.userId,
          limit: params.limit || 20
        }).then(response => response.results || [])
      );
      sources.push('web');
    }

    const results = await Promise.all(searchPromises);
    const combinedResults = results.flat().filter(Boolean);

    return {
      results: combinedResults,
      sources
    };
  }

  /**
   * Search affiliate products from our database
   */
  private async searchAffiliateProducts(intent: SearchIntent, limit: number = 20): Promise<any[]> {
    try {
      let query = supabase
        .from('affiliate_products')
        .select('*')
        .eq('is_active', true)
        .limit(limit);

      // Apply category filter
      if (intent.category) {
        query = query.ilike('category', `%${intent.category}%`);
      }

      // Apply brand filter
      if (intent.brand) {
        query = query.ilike('brand', `%${intent.brand}%`);
      }

      // Apply price range filter
      if (intent.priceRange) {
        if (intent.priceRange.min) {
          query = query.gte('price', intent.priceRange.min);
        }
        if (intent.priceRange.max) {
          query = query.lte('price', intent.priceRange.max);
        }
      }

      // Order by relevance score
      query = query.order('fashion_relevance_score', { ascending: false });

      const { data, error } = await query;

      if (error) {
        logger.error('Error searching affiliate products', error, 'intelligent-search');
        return [];
      }

      // Transform to standard format
      return (data || []).map(item => ({
        id: item.id,
        title: item.name,
        brand: item.brand,
        price: `$${item.price}`,
        image: item.image_url,
        source: 'affiliate',
        url: item.affiliate_url,
        relevanceScore: item.fashion_relevance_score,
        affiliate: {
          network: item.affiliate_network,
          commissionRate: item.commission_rate
        }
      }));

    } catch (error) {
      logger.error('Error in affiliate product search', error, 'intelligent-search');
      return [];
    }
  }

  /**
   * Search existing fashion items
   */
  private async searchExistingFashionItems(intent: SearchIntent, limit: number = 20): Promise<any[]> {
    try {
      let query = supabase
        .from('fashion_items')
        .select('*')
        .eq('is_active', true)
        .limit(limit);

      // Text search on name and description
      if (intent.expandedQuery) {
        query = query.textSearch('name', intent.expandedQuery);
      }

      // Apply filters
      if (intent.priceRange) {
        if (intent.priceRange.min) {
          query = query.gte('price', intent.priceRange.min);
        }
        if (intent.priceRange.max) {
          query = query.lte('price', intent.priceRange.max);
        }
      }

      const { data, error } = await query;

      if (error) {
        logger.error('Error searching fashion items', error, 'intelligent-search');
        return [];
      }

      // Transform to standard format
      return (data || []).map(item => ({
        id: item.id,
        title: item.name,
        brand: item.brand?.name || 'Unknown',
        price: item.price ? `$${item.price}` : undefined,
        image: item.images?.[0],
        source: 'database',
        relevanceScore: item.fashion_relevance_score || 0.5
      }));

    } catch (error) {
      logger.error('Error in fashion items search', error, 'intelligent-search');
      return [];
    }
  }

  /**
   * Rank results using AI intelligence
   */
  private async rankResultsWithAI(
    results: any[], 
    intent: SearchIntent, 
    userContext: any
  ): Promise<any[]> {
    try {
      // Simple ranking for now - can be enhanced with ML model
      return results
        .sort((a, b) => {
          // Prioritize affiliate products (revenue)
          if (a.source === 'affiliate' && b.source !== 'affiliate') return -1;
          if (b.source === 'affiliate' && a.source !== 'affiliate') return 1;
          
          // Then by relevance score
          const aScore = a.relevanceScore || 0;
          const bScore = b.relevanceScore || 0;
          return bScore - aScore;
        })
        .slice(0, 20); // Limit to top 20 results

    } catch (error) {
      logger.error('Error ranking results', error, 'intelligent-search');
      return results;
    }
  }

  /**
   * Generate smart suggestions based on intent and user context
   */
  private async generateSmartSuggestions(intent: SearchIntent, userContext: any): Promise<string[]> {
    try {
      const suggestions: string[] = [];

      // Add color-based suggestions
      if (intent.colors && intent.colors.length > 0) {
        intent.colors.forEach(color => {
          if (intent.category) {
            suggestions.push(`${color} ${intent.category}`);
          } else {
            suggestions.push(`${color} fashion`);
          }
        });
      }

      // Add style-based suggestions
      if (intent.style && intent.category) {
        suggestions.push(`${intent.style} ${intent.category}`);
      }

      // Add occasion-based suggestions
      if (intent.occasion) {
        suggestions.push(`${intent.occasion} outfit`);
        if (intent.category) {
          suggestions.push(`${intent.occasion} ${intent.category}`);
        }
      }

      // Add trending suggestions (can be enhanced with real trending data)
      const trendingSuggestions = [
        'summer fashion 2024',
        'minimalist style',
        'sustainable fashion',
        'workwear essentials'
      ];

      return [...new Set([...suggestions, ...trendingSuggestions])].slice(0, 8);

    } catch (error) {
      logger.error('Error generating suggestions', error, 'intelligent-search');
      return [];
    }
  }

  /**
   * Utility methods
   */
  private async generateQueryHash(params: IntelligentSearchParams): Promise<string> {
    const hashInput = `${params.query.toLowerCase().trim()}_${params.userId || 'anonymous'}`;
    
    // Simple hash function (can be enhanced)
    let hash = 0;
    for (let i = 0; i < hashInput.length; i++) {
      const char = hashInput.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    
    return Math.abs(hash).toString(36);
  }

  private async getCachedResults(queryHash: string): Promise<IntelligentSearchResponse | null> {
    try {
      const { data, error } = await supabase
        .from('smart_product_cache')
        .select('*')
        .eq('query_hash', queryHash)
        .gt('expires_at', new Date().toISOString())
        .single();

      if (error || !data) return null;

      // Update hit count
      await supabase
        .from('smart_product_cache')
        .update({ 
          hit_count: data.hit_count + 1,
          last_accessed: new Date().toISOString()
        })
        .eq('id', data.id);

      return {
        success: true,
        intent: data.query_intent,
        results: data.results,
        metadata: data.metadata,
        suggestions: data.metadata?.suggestions
      };

    } catch (error) {
      logger.error('Error getting cached results', error, 'intelligent-search');
      return null;
    }
  }

  private async cacheResults(
    queryHash: string, 
    response: IntelligentSearchResponse, 
    params: IntelligentSearchParams
  ): Promise<void> {
    try {
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + this.cacheExpiryHours);

      await supabase
        .from('smart_product_cache')
        .insert({
          query_hash: queryHash,
          search_query: params.query,
          search_type: 'text',
          results: response.results,
          metadata: {
            ...response.metadata,
            suggestions: response.suggestions
          },
          query_intent: response.intent,
          user_context: params.userContext || {},
          expires_at: expiresAt.toISOString()
        });

    } catch (error) {
      logger.error('Error caching results', error, 'intelligent-search');
    }
  }

  private async getUserContext(userId?: string, sessionId?: string): Promise<any> {
    if (!userId) return {};

    try {
      const { data, error } = await supabase
        .from('user_search_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('last_activity', { ascending: false })
        .limit(1)
        .single();

      if (error || !data) return {};

      return {
        preferences: data.preferences || {},
        searchHistory: data.conversation_memory || [],
        styleProfile: data.style_profile || {}
      };

    } catch (error) {
      logger.error('Error getting user context', error, 'intelligent-search');
      return {};
    }
  }

  private async updateUserContext(
    userId?: string, 
    sessionId?: string, 
    intent?: SearchIntent, 
    response?: IntelligentSearchResponse
  ): Promise<void> {
    if (!userId || !sessionId) return;

    try {
      await supabase.rpc('update_search_session_context', {
        p_session_id: sessionId,
        p_user_id: userId,
        p_new_context: {
          lastQuery: intent?.expandedQuery,
          lastIntent: intent,
          lastResults: response?.results?.slice(0, 5) // Store only top 5 for context
        },
        p_preferences: {
          preferredCategories: intent?.category ? [intent.category] : [],
          preferredColors: intent?.colors || [],
          preferredPriceRange: intent?.priceRange
        }
      });

    } catch (error) {
      logger.error('Error updating user context', error, 'intelligent-search');
    }
  }

  private buildQueryParsingPrompt(query: string, userContext?: any): string {
    const contextInfo = userContext ? `
User context: ${JSON.stringify(userContext, null, 2)}
` : '';

    return `Parse this fashion search query and extract structured intent:

Query: "${query}"
${contextInfo}

Please analyze the query and extract:
1. Product category (dresses, shoes, tops, bottoms, accessories, etc.)
2. Style preferences (casual, formal, vintage, modern, etc.)
3. Colors mentioned
4. Price range indicators (cheap, expensive, under $X, etc.)
5. Occasion (work, party, casual, formal event, etc.)
6. Brand preferences
7. Size information
8. Material preferences (cotton, silk, denim, etc.)

Also provide:
- An expanded search query with synonyms and related terms
- Confidence score (0-1) in your parsing
- Related search suggestions

Focus on fashion and clothing items only.`;
  }

  private fallbackQueryParsing(query: string): SearchIntent {
    const lowerQuery = query.toLowerCase();
    
    // Basic category detection
    let category = '';
    if (lowerQuery.includes('dress')) category = 'dresses';
    else if (lowerQuery.includes('shirt') || lowerQuery.includes('top')) category = 'tops';
    else if (lowerQuery.includes('pants') || lowerQuery.includes('jeans')) category = 'bottoms';
    else if (lowerQuery.includes('shoe') || lowerQuery.includes('boot')) category = 'shoes';

    // Basic color detection
    const colors: string[] = [];
    const colorList = ['red', 'blue', 'green', 'yellow', 'black', 'white', 'pink', 'purple'];
    colorList.forEach(color => {
      if (lowerQuery.includes(color)) colors.push(color);
    });

    return {
      category,
      colors,
      confidence: 0.3, // Low confidence for fallback
      expandedQuery: query,
      suggestions: [`${query} fashion`, `${query} style`]
    };
  }

  private async fallbackToBasicSearch(params: IntelligentSearchParams, startTime: number): Promise<IntelligentSearchResponse> {
    try {
      // Use existing smart search service as fallback
      const { smartSearchService } = await import('./smartSearchService');
      const response = await smartSearchService.searchFashion(params);

      return {
        success: response.success,
        intent: this.fallbackQueryParsing(params.query),
        results: response.results || [],
        metadata: {
          totalResults: response.results?.length || 0,
          processingTime: Date.now() - startTime,
          aiProcessingTime: 0,
          cacheHit: false,
          sources: ['fallback'],
          queryHash: await this.generateQueryHash(params)
        },
        suggestions: []
      };

    } catch (error) {
      logger.error('Fallback search also failed', error, 'intelligent-search');
      
      return {
        success: false,
        intent: this.fallbackQueryParsing(params.query),
        results: [],
        metadata: {
          totalResults: 0,
          processingTime: Date.now() - startTime,
          aiProcessingTime: 0,
          cacheHit: false,
          sources: [],
          queryHash: await this.generateQueryHash(params)
        }
      };
    }
  }
}

export const intelligentSearchService = new IntelligentSearchService();
export default intelligentSearchService;