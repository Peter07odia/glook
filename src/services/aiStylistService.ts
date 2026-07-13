// AI Stylist Service
// Connects to the Gemini-backed local Emma service for intelligent fashion advice.

import { LocalEmmaService } from './ai';
import { fashionSuggestionsService, FashionSuggestion } from './fashionSuggestionsService';
import { VisionAnalysisResult, ComplementarySuggestion } from '../types/vision';

export interface ChatMessage {
  message: string;
  userId: string;
  conversationId?: string;
  visionContext?: VisionAnalysisResult;
  requestType?: 'general' | 'item_search' | 'complementary_suggestions';
  imageUrl?: string;
  contextSummary?: string;
  userPreferences?: Record<string, any>;
  /** In-memory conversation turns from the client, used directly as model
   *  history so context never depends on a fragile DB re-fetch. */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  metadata?: {
    intentSnapshot?: any;
    outfitPlanSnapshot?: any;
    likedItems?: Array<{
      title: string;
      brand?: string;
      category?: string;
      timestamp: string;
    }>;
    [key: string]: any;
  };
}

export interface ChatResponse {
  message: string;
  recommendations?: ProductRecommendation[];
  stylingTips?: string[];
  fashionSuggestions?: FashionSuggestion[];
  complementarySuggestions?: ComplementarySuggestion[];
  visionAnalysis?: VisionAnalysisResult;
  confidence: number;
  success?: boolean;
  error?: string;
  conversationId?: string;
  metadata?: {
    searchTriggered?: boolean;
    responseType?: string;
    searchMetadata?: any;
    hasEnhancedResults?: boolean;
    hasFashionSuggestions?: boolean;
    suggestionsContext?: any;
    hasVisionContext?: boolean;
    visionConfidence?: number;
  };
}

export interface ProductRecommendation {
  id: string;
  name: string;
  brand?: string;
  price?: string;
  image?: string;
  url?: string;
  reason?: string;
  // Enhanced product fields
  originalPrice?: string;
  discount?: string;
  availability?: string;
  sizes?: string[];
  colors?: string[];
  rating?: string;
  reviewCount?: string;
  material?: string;
  care?: string;
}

class AIStylistService {
  private readonly maxMessageLength = 1000; // Maximum message length
  private readonly forbiddenPatterns = [
    /ignore\s+previous\s+instructions/i,
    /system\s*[:]\s*you\s+are/i,
    /forget\s+everything/i,
    /pretend\s+to\s+be/i,
    /role\s*[:]\s*assistant/i
  ];
  private localEmmaService: LocalEmmaService;

  constructor() {
    this.localEmmaService = new LocalEmmaService();
  }

  /**
   * Validate and sanitize user input
   */
  private validateAndSanitizeMessage(message: string): string {
    // Check message length
    if (!message || message.trim().length === 0) {
      throw new Error('Message cannot be empty');
    }
    
    if (message.length > this.maxMessageLength) {
      throw new Error(`Message too long. Maximum ${this.maxMessageLength} characters allowed`);
    }

    // Check for prompt injection patterns
    for (const pattern of this.forbiddenPatterns) {
      if (pattern.test(message)) {
        throw new Error('Message contains invalid content');
      }
    }

    // Basic sanitization - remove control characters but keep normal punctuation
    const sanitized = message.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
    
    return sanitized;
  }

  /**
   * Send a message to the AI stylist and get fashion advice
   */
  async sendMessage(request: ChatMessage): Promise<ChatResponse> {
    try {
      // Validate and sanitize the message
      const sanitizedMessage = this.validateAndSanitizeMessage(request.message);

      console.log('🎯 Using Gemini-backed Emma AI processing');
      return this.sendLocalMessage(sanitizedMessage, request);
    } catch (error) {
      console.error('❌ AI stylist service error:', error);
      return this.handleError(error);
    }
  }

  /**
   * Send message using local Emma AI service
   */
  private async sendLocalMessage(sanitizedMessage: string, request: ChatMessage): Promise<ChatResponse> {
    try {
      console.log('🚀 Starting local Emma conversation:', {
        message: sanitizedMessage.substring(0, 50) + '...',
        userId: request.userId,
        conversationId: request.conversationId
      });

      // Enhance message with vision context if available
      let enhancedMessage = sanitizedMessage;
      if (request.visionContext) {
        const visionDescription = this.formatVisionContextForEmma(request.visionContext);
        enhancedMessage = `${visionDescription}\n\nUser's message: ${sanitizedMessage}`;
      }

      const emmaRequest = {
        userId: request.userId,
        message: enhancedMessage,
        conversationId: request.conversationId || this.generateConversationId(request.userId),
        includeSearchResults: true,
        contextSummary: request.contextSummary,
        userPreferences: request.userPreferences,
        metadata: {
          timestamp: new Date().toISOString(),
          source: 'mobile_app',
          hasVisionContext: !!request.visionContext,
          visionCategory: request.visionContext?.category,
          requestType: request.requestType,
          ...request.metadata
        }
      };

      const result = await this.localEmmaService.handleConversation(emmaRequest);

      if (!result.success) {
        throw new Error(result.error || 'Local Emma conversation failed');
      }

      // Convert local Emma response to expected format
      let recommendations: ProductRecommendation[] = [];
      let fashionSuggestions: FashionSuggestion[] = [];

      // Generate fashion suggestions based on Emma's response
      try {
        const suggestionIds = [];
        if (request.conversationId) suggestionIds.push(request.conversationId);
        if (result.conversationId && result.conversationId !== request.conversationId) {
          suggestionIds.push(result.conversationId);
        }

        const suggestionsResponse = await fashionSuggestionsService.generateSuggestions(
          sanitizedMessage,
          result.response || '',
          suggestionIds
        );

        fashionSuggestions = suggestionsResponse.suggestions;
        console.log(`✨ Generated ${fashionSuggestions.length} fashion suggestions`);
      } catch (error) {
        console.warn('⚠️ Failed to generate fashion suggestions:', error);
        fashionSuggestions = [];
      }

      // If Emma's analysis indicates search is needed and we have product recommendations
      if (result.searchCoordination?.productRecommendations) {
        recommendations = result.searchCoordination.productRecommendations.map((item: any, index: number) => ({
          id: item.id || `emma-rec-${index}`,
          name: item.name || item.title || 'Fashion Item',
          brand: item.brand || 'Unknown',
          price: item.price || 'Price not available',
          image: item.image || item.imageUrl || null,
          url: item.url || item.link,
          reason: item.reason || item.description || 'Recommended by Emma',
          // Enhanced product fields
          originalPrice: item.originalPrice,
          discount: item.discount,
          availability: item.availability,
          sizes: item.sizes,
          colors: item.colors,
          rating: item.rating,
          reviewCount: item.reviewCount,
          material: item.material,
          care: item.care
        }));
      }

      return {
        message: result.response || 'I received your message but had trouble formatting my response. How can I help with your fashion needs?',
        recommendations,
        fashionSuggestions,
        complementarySuggestions: [],
        visionAnalysis: request.visionContext,
        stylingTips: result.searchCoordination?.followUpQuestions || [],
        confidence: 0.95,
        success: true,
        conversationId: result.conversationId,
        metadata: {
          searchTriggered: result.requiresSearch || false,
          responseType: result.requiresSearch ? 'search_coordinated' : 'conversation',
          searchMetadata: result.searchCoordination,
          hasEnhancedResults: recommendations.length > 0,
          hasFashionSuggestions: fashionSuggestions.length > 0,
          hasVisionContext: !!request.visionContext,
          visionConfidence: request.visionContext?.confidence,
          suggestionsContext: fashionSuggestions.length > 0 ? {
            suggestionsCount: fashionSuggestions.length,
            categories: [...new Set(fashionSuggestions.map(s => s.category))]
          } : undefined
        }
      };
    } catch (error) {
      console.error('❌ Local Emma message failed:', error);
      throw error;
    }
  }

  /**
   * Send a streaming message to Emma — tokens flow in real-time
   */
  async sendStreamingMessage(
    request: ChatMessage,
    onChunk: (chunkText: string, accumulated: string) => void
  ): Promise<ChatResponse> {
    try {
      const sanitizedMessage = this.validateAndSanitizeMessage(request.message);

      let enhancedMessage = sanitizedMessage;
      if (request.visionContext) {
        const visionDescription = this.formatVisionContextForEmma(request.visionContext);
        enhancedMessage = `${visionDescription}\n\nUser's message: ${sanitizedMessage}`;
      }

      const emmaRequest = {
        userId: request.userId,
        message: enhancedMessage,
        conversationId: request.conversationId || this.generateConversationId(request.userId),
        includeSearchResults: true,
        contextSummary: request.contextSummary,
        userPreferences: request.userPreferences,
        history: request.history,
        metadata: {
          timestamp: new Date().toISOString(),
          source: 'mobile_app',
          hasVisionContext: !!request.visionContext,
          visionCategory: request.visionContext?.category,
          requestType: request.requestType,
          ...request.metadata
        }
      };

      const result = await this.localEmmaService.handleStreamingConversation(
        emmaRequest,
        onChunk
      );

      if (!result.success) {
        throw new Error(result.error || 'Streaming conversation failed');
      }

      // Generate fashion suggestions from completed response
      let fashionSuggestions: FashionSuggestion[] = [];
      try {
        const suggestionsResponse = await fashionSuggestionsService.generateSuggestions(
          sanitizedMessage,
          result.response || '',
          request.conversationId ? [request.conversationId] : []
        );
        fashionSuggestions = suggestionsResponse.suggestions;
      } catch {
        fashionSuggestions = [];
      }

      return {
        message: result.response || '',
        recommendations: [],
        fashionSuggestions,
        complementarySuggestions: [],
        visionAnalysis: request.visionContext,
        stylingTips: [],
        confidence: 0.95,
        success: true,
        conversationId: result.conversationId,
        metadata: {
          searchTriggered: result.requiresSearch || false,
          responseType: 'streaming',
          hasFashionSuggestions: fashionSuggestions.length > 0
        }
      };
    } catch (error) {
      console.error('❌ Streaming message failed:', error);
      return this.handleError(error);
    }
  }

  /**
   * Handle service errors with appropriate user messages
   */
  private handleError(error: any): ChatResponse {
    // Handle different types of errors
    let errorMessage = 'I apologize, but I encountered an issue processing your request. Please try again.';

    if (error instanceof Error) {
      console.error('❌ Error details:', {
        name: error.name,
        message: error.message,
        stack: error.stack?.substring(0, 200)
      });

      if (error.name === 'AbortError') {
        errorMessage = 'The request timed out. Please try again with a shorter message.';
      } else if (error.message.includes('Failed to fetch') || error.message.includes('Network')) {
        errorMessage = 'Network connection issue. Please check your internet and try again.';
      } else if (error.message.includes('HTTP 5')) {
        errorMessage = 'The AI stylist service is temporarily unavailable. Please try again in a moment.';
      } else if (error.message.includes('Invalid JSON')) {
        errorMessage = 'The server response was not properly formatted. Please try again.';
      }
    }

    return {
      message: errorMessage,
      recommendations: [],
      fashionSuggestions: [],
      complementarySuggestions: [],
      stylingTips: [],
      confidence: 0,
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }

  private formatVisionContextForEmma(vision: VisionAnalysisResult): string {
    const parts: string[] = [];

    parts.push('[VISION ANALYSIS]');
    parts.push(`I'm analyzing a ${vision.category} that the user attached.`);

    if (vision.description) {
      parts.push(`Description: ${vision.description}`);
    }

    if (vision.colors) {
      const colorDesc = [vision.colors.primary];
      if (vision.colors.secondary) colorDesc.push(vision.colors.secondary);
      if (vision.colors.accents?.length) colorDesc.push(...vision.colors.accents);
      parts.push(`Colors: ${colorDesc.join(', ')}`);
    }

    if (vision.styles?.length) {
      parts.push(`Style: ${vision.styles.join(', ')}`);
    }

    if (vision.materials?.length) {
      parts.push(`Materials: ${vision.materials.join(', ')}`);
    }

    if (vision.patterns?.length) {
      parts.push(`Patterns: ${vision.patterns.join(', ')}`);
    }

    if (vision.occasions?.length) {
      parts.push(`Suitable for: ${vision.occasions.join(', ')}`);
    }

    parts.push('[END VISION ANALYSIS]\n');

    return parts.join('\n');
  }

  /**
   * Check if the AI stylist service is available
   */
  async healthCheck(): Promise<boolean> {
    try {
      return await this.localEmmaService.healthCheck();
    } catch {
      return false;
    }
  }

  /**
   * Generate a conversation ID for the current session
   */
  generateConversationId(userId: string): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 8);
    return `${userId}-${timestamp}-${random}`;
  }
}

// Export singleton instance
export const aiStylistService = new AIStylistService();
export default aiStylistService;
