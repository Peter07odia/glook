/**
 * Local Emma Service
 * Google Gemini integration for Emma AI stylist with fashion search coordination
 */

import { GeminiService, ChatMessage, ChatRequest, ChatResponse, SearchAnalysis, AIServiceConfig, AIDataService, ProgressSession, progressTracker, StreamCallbacks } from '../base';
import { supabase } from '../../../lib/supabase';

const isUuid = (value?: string) => {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
};

export interface EmmaConversationRequest {
  userId: string;
  message: string;
  conversationId?: string; // If not provided, will create new conversation
  includeSearchResults?: boolean;
  searchContext?: any[]; // Previous search results for context
  userPreferences?: Record<string, any>;
  metadata?: Record<string, any>;
  contextSummary?: string;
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
  private geminiService: GeminiService;
  private dataService: AIDataService;

  constructor() {
    this.geminiService = new GeminiService();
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
          'Local Emma chat is disabled. Enable EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT to turn it on.',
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
        request.searchContext,
        request.contextSummary
      );

      // Step 3: Get Emma response (main processing step)
      await progressSession.update(50, 'Emma is thinking...');
      const emmaResponse = await this.geminiService.processMessage(chatRequest);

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
      if (request.contextSummary) {
        console.log('🧭 Persisted intent summary for Emma:', request.contextSummary);
      }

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
   * Handle streaming conversation with Emma AI stylist
   */
  async handleStreamingConversation(
    request: EmmaConversationRequest,
    onChunk: (chunkText: string, accumulated: string) => void
  ): Promise<EmmaConversationResponse> {
    const executionId = AIServiceConfig.generateRequestId('chat_stream');

    try {
      if (!AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_EMMA_CHAT) {
        throw new LocalEmmaServiceError(
          'Local Emma chat is disabled.',
          null,
          'validation'
        );
      }

      this.validateConversationRequest(request);
      const startTime = Date.now();

      // Load conversation history
      const conversationHistory = await this.getOrCreateConversation(
        request.userId,
        request.conversationId,
        request.userPreferences
      );

      // Build chat request
      const chatRequest = this.buildEmmaChatRequest(
        request.message,
        conversationHistory,
        request.userPreferences,
        request.searchContext,
        request.contextSummary
      );

      // Stream Emma response
      const emmaResponse = await this.geminiService.streamMessage(
        chatRequest,
        {
          onChunk: (chunk, accumulated) => {
            onChunk(chunk, accumulated);
          },
          onComplete: () => {},
          onError: (error) => {
            console.error('Stream error:', error.message);
          }
        }
      );

      // Analyze for search requirements
      const searchAnalysis = await this.analyzeForSearchRequirements(
        request.message,
        emmaResponse.message,
        request.userId
      );

      // Save conversation turn
      const updatedConversationId = await this.saveConversationTurn(
        request.userId,
        request.conversationId || 'new',
        request.message,
        emmaResponse.message,
        { executionId, searchAnalysis, userPreferences: request.userPreferences, metadata: request.metadata }
      );

      const processingTime = Date.now() - startTime;

      return {
        success: true,
        message: 'Emma streaming conversation completed',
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
    } catch (error) {
      console.error('❌ Emma Streaming Failed:', error);
      return {
        success: false,
        message: 'Failed to process Emma streaming conversation',
        error: error.message,
        executionId
      };
    }
  }

  /**
   * Coordinate search results with Emma's response
   */
  async coordinateSearchResults(request: EmmaSearchCoordinationRequest): Promise<EmmaSearchCoordinationResponse> {
    try {

      // Analyze search results with Emma's context
      // Note: Simplified analysis since Gemini service doesn't have analyzeSearchResults method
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
    if (!conversationId || conversationId === 'new' || !isUuid(conversationId)) {
      return [];
    }

    try {
      const session = await this.getConversation(conversationId, userId);
      if (!session || !Array.isArray(session.messages)) {
        return [];
      }

      const historyMessages = session.messages
        .filter((message: any) => message.role === 'user' || message.role === 'assistant')
        .map((message: any) => ({
          role: message.role,
          content: message.content,
          timestamp: message.timestamp ? Date.parse(message.timestamp) : undefined
        }))
        .slice(-10);

      return historyMessages;

    } catch (error) {
      console.warn('⚠️ Failed to load conversation history, using fresh context:', error);
      return [];
    }
  }

  /**
   * Build Emma chat request with full context
   */
  private buildEmmaChatRequest(
    userMessage: string,
    conversationHistory: ChatMessage[],
    userPreferences?: Record<string, any>,
    searchContext?: any[],
    contextSummary?: string
  ): ChatRequest {
    // Build enhanced user message with context
    let enhancedMessage = userMessage;

    if (userPreferences) {
      enhancedMessage += `\n\nUser preferences: ${JSON.stringify(userPreferences)}`;
    }

    if (searchContext && searchContext.length > 0) {
      enhancedMessage += `\n\nRecent search context: ${JSON.stringify(searchContext.slice(0, 3))}`;
    }

    if (contextSummary && contextSummary.trim().length > 0) {
      const trimmedSummary = contextSummary.trim();
      enhancedMessage = `Current styling brief (persist between turns): ${trimmedSummary}\nGuideline: Stay within this brief unless the user explicitly changes the request.\n\n${enhancedMessage}`;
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
   * Analyze Emma's response for search requirements
   */
  private async analyzeForSearchRequirements(
    userMessage: string,
    emmaResponse: string,
    userId: string
  ): Promise<SearchAnalysis> {
    try {
      // Analyze Emma's response for search triggers using existing Gemini method
      const searchAnalysis = this.geminiService.analyzeForSearchTriggers(emmaResponse);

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

      const enhancedResponse = await this.geminiService.chat(enhancementRequest);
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
    // Skip DB lookup for synthetic IDs that aren't UUIDs
    if (!isUuid(conversationId)) {
      return null;
    }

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
      const openAIHealthy = await this.geminiService.healthCheck();
      const dataHealthy = await this.dataService.healthCheck();

      return openAIHealthy && dataHealthy;
    } catch (error) {
      console.warn('⚠️ Emma service health check failed:', error.message);
      return false;
    }
  }
}
