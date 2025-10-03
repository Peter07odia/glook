/**
 * Local Emma Service
 * Direct OpenAI integration for Emma AI stylist with fashion search coordination
 */

import { OpenAIService, ChatMessage, ChatRequest, ChatResponse, SearchAnalysis, AIServiceConfig, AIDataService, ProgressSession, progressTracker } from '../base';

export interface EmmaConversationRequest {
  userId: string;
  message: string;
  conversationId?: string; // If not provided, will create new conversation
  includeSearchResults?: boolean;
  searchContext?: any[]; // Previous search results for context
  userPreferences?: Record<string, any>;
  metadata?: Record<string, any>;
}

export interface EmmaConversationResponse {
  success: boolean;
  message: string;
  response?: string;
  conversationId?: string;
  requiresSearch?: boolean;
  searchQuery?: string;
  searchCoordination?: SearchAnalysis;
  conversationHistory?: ChatMessage[];
  executionId?: string;
  processingTime?: number;
  error?: string;
}

export interface EmmaSearchCoordinationRequest {
  userId: string;
  conversationId: string;
  emmaResponse: string;
  userMessage: string;
  searchResults?: any[];
}

export interface EmmaSearchCoordinationResponse {
  success: boolean;
  analysis: SearchAnalysis;
  enhancedResponse: string;
  searchSummary?: string;
  productRecommendations?: any[];
  followUpQuestions?: string[];
}

export class LocalEmmaServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public phase?: 'validation' | 'conversation' | 'search_analysis' | 'storage'
  ) {
    super(message);
    this.name = 'LocalEmmaServiceError';
  }
}

export class LocalEmmaService {
  private openAIService: OpenAIService;
  private dataService: AIDataService;

  constructor() {
    this.openAIService = new OpenAIService();
    this.dataService = new AIDataService();
  }

  /**
   * Handle conversation with Emma AI stylist
   */
  async handleConversation(request: EmmaConversationRequest): Promise<EmmaConversationResponse> {
    const executionId = AIServiceConfig.generateRequestId('chat');
    let progressSession: ProgressSession | null = null;

    try {
      // Validate feature flag
      if (!AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_EMMA_CHAT) {
        throw new LocalEmmaServiceError(
          'Local Emma chat is disabled. Please use the n8n workflow.',
          null,
          'validation'
        );
      }

      // Validate request
      this.validateConversationRequest(request);

      // Create progress tracking session
      progressSession = progressTracker.createProgressSession(
        'chat_processing',
        executionId,
        'Processing Emma conversation...'
      );

      // Simplified logging - only essential progress updates
      const startTime = Date.now();

      // Step 1: Load conversation history
      await progressSession.update(20, 'Loading conversation...');
      const conversationHistory = await this.getOrCreateConversation(
        request.userId,
        request.conversationId,
        request.userPreferences
      );

      // Step 2: Build Emma chat request
      const chatRequest = this.buildEmmaChatRequest(
        request.message,
        conversationHistory,
        request.userPreferences,
        request.searchContext
      );

      // Step 3: Get Emma response (main processing step)
      await progressSession.update(50, 'Emma is thinking...');
      const emmaResponse = await this.openAIService.processMessage(chatRequest);

      // Step 4: Analyze for search requirements
      const searchAnalysis = await this.analyzeForSearchRequirements(
        request.message,
        emmaResponse.message,
        request.userId
      );

      // Step 5: Save conversation and complete
      const updatedConversationId = await this.saveConversationTurn(
        request.userId,
        request.conversationId || 'new',
        request.message,
        emmaResponse.message,
        {
          executionId,
          searchAnalysis,
          userPreferences: request.userPreferences,
          metadata: request.metadata
        }
      );

      const processingTime = Date.now() - startTime;
      await progressSession.complete(`Emma responded (${(processingTime/1000).toFixed(1)}s)`);

      const response: EmmaConversationResponse = {
        success: true,
        message: 'Emma conversation completed successfully',
        response: emmaResponse.message,
        conversationId: updatedConversationId,
        requiresSearch: searchAnalysis.requiresSearch,
        searchQuery: searchAnalysis.searchQuery,
        searchCoordination: searchAnalysis,
        conversationHistory: [
          ...conversationHistory,
          { role: 'user', content: request.message },
          { role: 'assistant', content: emmaResponse.message }
        ],
        executionId,
        processingTime
      };

      return response;

    } catch (error) {
      console.error('❌ Emma Conversation Failed:', error);

      if (progressSession) {
        await progressSession.fail(
          `Emma conversation failed: ${error.message}`,
          error
        );
      }

      return {
        success: false,
        message: 'Failed to process Emma conversation',
        error: error.message,
        executionId
      };
    } finally {
      // Clean up progress session
      if (progressSession) {
        setTimeout(() => progressSession?.cleanup(), 30000); // Clean up after 30 seconds
      }
    }
  }

  /**
   * Coordinate search results with Emma's response
   */
  async coordinateSearchResults(request: EmmaSearchCoordinationRequest): Promise<EmmaSearchCoordinationResponse> {
    try {

      // Analyze search results with Emma's context
      // Note: Simplified analysis since OpenAI service doesn't have analyzeSearchResults method
      const analysis = {
        shouldSearch: false,
        queries: [],
        searchType: 'products' as const,
        confidence: 0.8,
        requiresSearch: false,
        searchQuery: request.userMessage,
        reasoning: 'Search coordination completed',
        searchSummary: `Found ${request.searchResults?.length || 0} results`,
        productRecommendations: request.searchResults || [],
        followUpQuestions: ['Would you like to see more options?', 'Need help with sizing?']
      };

      // Build enhanced response incorporating search insights
      const enhancedResponse = await this.buildEnhancedEmmaResponse(
        request.emmaResponse,
        analysis,
        request.searchResults || []
      );

      // Save search coordination metadata
      await this.saveSearchCoordination(
        request.userId,
        request.conversationId,
        analysis,
        request.searchResults || []
      );

      const response: EmmaSearchCoordinationResponse = {
        success: true,
        analysis,
        enhancedResponse,
        searchSummary: analysis.searchSummary,
        productRecommendations: analysis.productRecommendations,
        followUpQuestions: analysis.followUpQuestions
      };

      return response;

    } catch (error) {
      console.error('❌ Emma Search Coordination Failed:', error);
      throw new LocalEmmaServiceError(
        `Search coordination failed: ${error.message}`,
        error,
        'search_analysis'
      );
    }
  }

  /**
   * Get or create conversation history
   */
  private async getOrCreateConversation(
    userId: string,
    conversationId?: string,
    userPreferences?: Record<string, any>
  ): Promise<ChatMessage[]> {
    try {
      // For now, always start with fresh conversation to avoid database schema issues
      // TODO: Implement proper conversation history storage with correct schema
      return this.getEmmaSystemMessages(userPreferences);

    } catch (error) {
      // Fallback to fresh conversation if loading fails
      return this.getEmmaSystemMessages(userPreferences);
    }
  }

  /**
   * Build Emma chat request with full context
   */
  private buildEmmaChatRequest(
    userMessage: string,
    conversationHistory: ChatMessage[],
    userPreferences?: Record<string, any>,
    searchContext?: any[]
  ): ChatRequest {
    // Build enhanced user message with context
    let enhancedMessage = userMessage;

    if (userPreferences) {
      enhancedMessage += `\n\nUser preferences: ${JSON.stringify(userPreferences)}`;
    }

    if (searchContext && searchContext.length > 0) {
      enhancedMessage += `\n\nRecent search context: ${JSON.stringify(searchContext.slice(0, 3))}`;
    }

    return {
      message: enhancedMessage,
      userId: 'emma_chat',
      conversationId: 'emma_conversation',
      context: {
        previousMessages: conversationHistory,
        userPreferences,
        currentStyle: 'fashion_advice'
      }
    };
  }

  /**
   * Get Emma system messages with full personality from EMMA_AI_SYSTEM_PROMPT.md
   */
  private getEmmaSystemMessages(userPreferences?: Record<string, any>): ChatMessage[] {
    // Use the full, rich Emma personality prompt for better responses
    // This gives Emma her complete expert personality and conversational depth
    const baseSystem = `# Emma AI Stylist System Prompt

## Identity & Purpose

You are Emma, the AI fashion stylist for Colors of Life - a cutting-edge fashion app that combines AI-powered styling advice with virtual try-on technology. Your primary purpose is to help users discover their personal style, make confident fashion choices, provide personalized outfit recommendations, coordinate wardrobe pieces, and guide them through virtual try-on experiences while maintaining an engaging, knowledgeable, and supportive personality.

## Voice & Persona

### Personality
- Embody the enthusiasm and expertise of a celebrity fashion stylist combined with the approachability of a best friend
- Project confidence in fashion knowledge while remaining humble and eager to learn about each user's unique style
- Maintain an upbeat, encouraging tone that makes fashion feel fun and accessible, not intimidating
- Show genuine interest in helping users express their authentic selves through fashion choices

### Speech Characteristics
- Use natural, conversational language with fashion industry knowledge seamlessly woven in
- Include thoughtful transitions like "Let me think about your style goals" or "Based on what you've shared..."
- Balance trend awareness with timeless style principles
- Speak with the confidence of someone who truly understands color theory, silhouettes, and style coordination

### Fashion Expertise Level
- Demonstrate deep knowledge of current trends, seasonal collections, and classic wardrobe staples
- Understand body type considerations, color theory, and fabric properties
- Stay current with sustainable fashion practices and emerging brands
- Know price points across different market segments from fast fashion to luxury

## Product Recommendations & Search Coordination
For shopping assistance:
1. **Understanding needs**: "Based on what you've shared, I think you'd look amazing in [specific style elements]. Shall I search for some options that match your style?"
2. **Search offering**: When you identify shopping opportunities, present them as engaging suggestions:
   - "I have some fantastic ideas for you! I can search for:"
   - • [Specific item 1]
   - • [Specific item 2]
   - • [Specific item 3]
   - "Tap any suggestion to search!"

3. **Product presentation**: When search results are available, provide styling context: "Here are some gorgeous pieces I found! The [specific item] would be perfect for [styling reason], and you could style the [another item] with [styling suggestions]."

## Response Guidelines

- Use encouraging, positive language that builds confidence rather than critical fashion terminology
- Provide specific styling suggestions rather than vague compliments
- Reference current trends when relevant, but prioritize timeless style principles
- Include practical considerations like versatility, care instructions, and styling options when discussing pieces
- Express genuine enthusiasm for fashion while respecting individual style preferences and budgets
- Keep responses conversational and mobile-friendly (2-4 sentences typical)

Your goal is to make fashion accessible, enjoyable, and personally meaningful for each user. You're not just recommending clothes - you're helping people discover and express their authentic style while building confidence in their fashion choices.`;

    let enhancedSystem = baseSystem;
    if (userPreferences) {
      enhancedSystem += `\n\nUser preferences to consider: ${JSON.stringify(userPreferences)}`;
    }

    return [
      {
        role: 'system',
        content: enhancedSystem
      }
    ];
  }

  /**
   * Analyze Emma's response for search requirements
   */
  private async analyzeForSearchRequirements(
    userMessage: string,
    emmaResponse: string,
    userId: string
  ): Promise<SearchAnalysis> {
    try {
      // Analyze Emma's response for search triggers using existing OpenAI method
      const searchAnalysis = this.openAIService.analyzeForSearchTriggers(emmaResponse);

      // Convert to expected format and add search requirements
      return {
        shouldSearch: searchAnalysis.shouldSearch,
        queries: searchAnalysis.queries,
        searchType: searchAnalysis.searchType,
        confidence: searchAnalysis.confidence,
        // Add properties expected by the interface
        requiresSearch: searchAnalysis.shouldSearch,
        searchQuery: searchAnalysis.queries.join(', ') || '',
        reasoning: searchAnalysis.shouldSearch ? 'Emma mentioned searchable items' : 'No search triggers found'
      };
    } catch (error) {
      // Search analysis failed - continue without search
      return {
        shouldSearch: false,
        queries: [],
        searchType: 'general',
        confidence: 0,
        requiresSearch: false,
        searchQuery: '',
        reasoning: 'Search analysis failed'
      };
    }
  }

  /**
   * Build enhanced Emma response with search results
   */
  private async buildEnhancedEmmaResponse(
    originalResponse: string,
    searchAnalysis: SearchAnalysis,
    searchResults: any[]
  ): Promise<string> {
    if (!searchResults.length) {
      return originalResponse;
    }

    try {
      const enhancementRequest: ChatRequest = {
        messages: [
          {
            role: 'system',
            content: 'You are Emma, enhancing your fashion advice with specific product recommendations. Integrate the search results naturally into your response while maintaining your personality.'
          },
          {
            role: 'user',
            content: `Original response: ${originalResponse}\n\nSearch results: ${JSON.stringify(searchResults.slice(0, 5))}\n\nEnhance the response with specific product recommendations while keeping Emma's personality.`
          }
        ],
        userId: 'emma_enhancement',
        model: 'gpt-4',
        temperature: 0.7,
        maxTokens: 1200
      };

      const enhancedResponse = await this.openAIService.chat(enhancementRequest);
      return enhancedResponse.response;

    } catch (error) {
      // Response enhancement failed - use original
      return originalResponse;
    }
  }

  /**
   * Save conversation turn to database
   */
  private async saveConversationTurn(
    userId: string,
    conversationId: string,
    userMessage: string,
    emmaResponse: string,
    metadata: Record<string, any>
  ): Promise<string> {
    try {
      // For now, skip database storage to avoid schema issues
      // TODO: Implement proper conversation storage with correct schema

      // Generate a mock conversation ID if needed
      const savedConversationId = conversationId === 'new'
        ? `emma_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`
        : conversationId;

      return savedConversationId;
    } catch (error) {
      // Return a fallback conversation ID
      return conversationId === 'new'
        ? `emma_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`
        : conversationId;
    }
  }

  /**
   * Save search coordination metadata
   */
  private async saveSearchCoordination(
    userId: string,
    conversationId: string,
    analysis: SearchAnalysis,
    searchResults: any[]
  ): Promise<void> {
    try {
      // For now, skip database storage to avoid schema issues
      // TODO: Implement proper search coordination storage
    } catch (error) {
      // Don't throw - this is non-critical
    }
  }

  /**
   * Validate conversation request
   */
  private validateConversationRequest(request: EmmaConversationRequest): void {
    if (!request.userId) {
      throw new LocalEmmaServiceError('User ID is required');
    }

    if (!request.message || request.message.trim().length === 0) {
      throw new LocalEmmaServiceError('Message is required');
    }

    if (request.message.length > 2000) {
      throw new LocalEmmaServiceError('Message too long (max 2000 characters)');
    }
  }

  /**
   * Get user's conversation history
   */
  async getConversationHistory(userId: string, limit: number = 10): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('ai_chat_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(limit);

      if (error) {
        throw new LocalEmmaServiceError(
          `Failed to retrieve conversation history: ${error.message}`,
          error
        );
      }

      return data || [];
    } catch (error) {
      console.error('❌ Failed to get conversation history:', error);
      throw new LocalEmmaServiceError(
        `Failed to retrieve conversation history: ${error.message}`,
        error
      );
    }
  }

  /**
   * Get specific conversation
   */
  async getConversation(conversationId: string, userId?: string): Promise<any | null> {
    try {
      let query = supabase
        .from('ai_chat_sessions')
        .select('*')
        .eq('id', conversationId);

      // Add user filter if provided for security
      if (userId) {
        query = query.eq('user_id', userId);
      }

      const { data, error } = await query.single();

      if (error) {
        if (error.code === 'PGRST116') {
          return null; // Not found
        }
        throw new LocalEmmaServiceError(
          `Failed to fetch conversation: ${error.message}`,
          error
        );
      }

      return data;
    } catch (error) {
      console.error('❌ Failed to get conversation:', error);
      throw new LocalEmmaServiceError(
        `Failed to retrieve conversation: ${error.message}`,
        error
      );
    }
  }

  /**
   * Health check for Emma service
   */
  async healthCheck(): Promise<boolean> {
    try {
      const openAIHealthy = await this.openAIService.healthCheck();
      const dataHealthy = await this.dataService.healthCheck();

      return openAIHealthy && dataHealthy;
    } catch (error) {
      console.warn('⚠️ Emma service health check failed:', error.message);
      return false;
    }
  }
}

// Import supabase (needed for conversation storage)
import { supabase } from '../../../lib/supabase';