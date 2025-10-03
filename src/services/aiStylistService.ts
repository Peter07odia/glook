// AI Stylist Service
// Connects to local Emma AI or n8n webhook for intelligent fashion advice

import { LocalEmmaService } from './ai';
import { AIServiceConfig } from './ai/base';
import { fashionSuggestionsService, FashionSuggestion } from './fashionSuggestionsService';

export interface ChatMessage {
  message: string;
  userId: string;
  conversationId?: string;
}

export interface ChatResponse {
  message: string;
  recommendations?: ProductRecommendation[];
  stylingTips?: string[];
  fashionSuggestions?: FashionSuggestion[];
  confidence: number;
  success?: boolean;
  error?: string;
  metadata?: {
    searchTriggered?: boolean;
    responseType?: string;
    searchMetadata?: any;
    hasEnhancedResults?: boolean;
    hasFashionSuggestions?: boolean;
    suggestionsContext?: any;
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
  // Enhanced fields from Firecrawl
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
  private readonly webhookUrl = process.env.EXPO_PUBLIC_N8N_WEBHOOK_URL || process.env.N8N_WEBHOOK_URL || 'https://jabaranks7.app.n8n.cloud/webhook/personal-stylist';
  private readonly timeout = 30000; // 30 seconds timeout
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

      // Check if local Emma processing is enabled
      if (AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_EMMA_CHAT) {
        console.log('🎯 Using local Emma AI processing');
        return this.sendLocalMessage(sanitizedMessage, request);
      }

      console.log('🌐 Using n8n webhook processing');
      return this.sendN8nMessage(sanitizedMessage, request);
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

      const emmaRequest = {
        userId: request.userId,
        message: sanitizedMessage,
        conversationId: request.conversationId || this.generateConversationId(request.userId),
        includeSearchResults: true,
        metadata: {
          timestamp: new Date().toISOString(),
          source: 'mobile_app'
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
        const suggestionsResponse = await fashionSuggestionsService.generateSuggestions(
          sanitizedMessage,
          result.response || '',
          request.conversationId ? [request.conversationId] : []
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
          // Enhanced fields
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
        stylingTips: result.searchCoordination?.followUpQuestions || [],
        confidence: 0.95,
        success: true,
        metadata: {
          searchTriggered: result.requiresSearch || false,
          responseType: result.requiresSearch ? 'search_coordinated' : 'conversation',
          searchMetadata: result.searchCoordination,
          hasEnhancedResults: recommendations.length > 0,
          hasFashionSuggestions: fashionSuggestions.length > 0,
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
   * Send message using n8n webhook (legacy)
   */
  private async sendN8nMessage(sanitizedMessage: string, request: ChatMessage): Promise<ChatResponse> {
    try {
      // Quick environment check
      if (!this.webhookUrl || this.webhookUrl.includes('your_n8n_webhook_url_here')) {
        throw new Error('N8N webhook URL not configured. Please check environment variables.');
      }

      console.log('🎯 Sending message to AI stylist:', {
        message: sanitizedMessage,
        userId: request.userId,
        conversationId: request.conversationId,
        url: this.webhookUrl
      });

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);

      const response = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          message: sanitizedMessage,
          userId: request.userId,
          conversationId: request.conversationId || `chat-${Date.now()}`
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      console.log('📡 Response status:', response.status, response.statusText);
      console.log('📡 Response headers:', Object.fromEntries(response.headers.entries()));

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ HTTP Error Response:', errorText);
        throw new Error(`HTTP ${response.status}: ${response.statusText} - ${errorText}`);
      }

      const responseText = await response.text();
      console.log('📄 Raw response text:', responseText);

      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.error('❌ JSON Parse Error:', parseError);
        console.error('❌ Response was not valid JSON:', responseText);
        throw new Error(`Invalid JSON response: ${responseText.substring(0, 100)}`);
      }

      console.log('✅ Parsed response data:', JSON.stringify(data, null, 2));

      // Handle enhanced n8n response with search results
      let message = '';
      let recommendations: ProductRecommendation[] = [];
      let fashionSuggestions: FashionSuggestion[] = [];
      let hasSearchResults = false;

      // Extract Emma's message
      if (data.message) {
        message = data.message;
      } else if (data.output) {
        message = data.output;
      } else if (data.text) {
        message = data.text;
      } else if (data.content) {
        message = data.content;
      } else if (typeof data === 'string') {
        message = data;
      } else {
        console.warn('⚠️ No message found in response, using fallback');
        message = 'I received your message but had trouble formatting my response. How can I help with your fashion needs?';
      }

      // Check if n8n workflow provided search results
      if (data.hasSearchResults && data.searchResults && Array.isArray(data.searchResults)) {
        hasSearchResults = true;
        console.log('🛍️ Processing n8n search results:', data.searchResults.length);

        // Convert n8n search results to app format
        recommendations = data.searchResults.map((item: any, index: number) => ({
          id: item.id || `n8n-result-${index}`,
          name: item.title || item.productName || 'Fashion Item',
          brand: item.brand || 'Unknown',
          price: item.price || item.currentPrice || 'Price not available',
          image: item.image || item.images?.[0] || null,
          url: item.url,
          reason: item.description || item.aiAdvice || 'Recommended by Emma',
          // Enhanced fields from Firecrawl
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

        console.log('✨ Converted recommendations:', recommendations.length);

        // If we have search results, append a helpful message
        if (recommendations.length > 0) {
          message += `\n\nI found ${recommendations.length} great options that match what we discussed. Check them out below! 👇`;
        }
      }

      // Generate fashion suggestions for n8n responses too
      try {
        const suggestionsResponse = await fashionSuggestionsService.generateSuggestions(
          sanitizedMessage,
          message,
          request.conversationId ? [request.conversationId] : []
        );

        fashionSuggestions = suggestionsResponse.suggestions;
        console.log(`✨ Generated ${fashionSuggestions.length} fashion suggestions for n8n response`);
      } catch (error) {
        console.warn('⚠️ Failed to generate fashion suggestions for n8n:', error);
        fashionSuggestions = [];
      }

      // Extract metadata if provided
      const metadata = data.metadata || {};
      const searchTriggered = data.hasSearchResults || false;

      console.log('🎯 Final response summary:', {
        messageLength: message.length,
        recommendationsCount: recommendations.length,
        fashionSuggestionsCount: fashionSuggestions.length,
        searchTriggered,
        responseType: data.responseType || 'unknown'
      });

      return {
        message: message,
        recommendations: recommendations,
        fashionSuggestions,
        stylingTips: data.stylingTips || data.suggestions?.related || [],
        confidence: hasSearchResults ? 0.95 : 0.9,
        success: true,
        // Pass through n8n metadata for debugging
        metadata: {
          searchTriggered,
          responseType: data.responseType,
          searchMetadata: metadata,
          hasEnhancedResults: hasSearchResults,
          hasFashionSuggestions: fashionSuggestions.length > 0,
          suggestionsContext: fashionSuggestions.length > 0 ? {
            suggestionsCount: fashionSuggestions.length,
            categories: [...new Set(fashionSuggestions.map(s => s.category))]
          } : undefined
        }
      };
    } catch (error) {
      console.error('n8n message failed:', error);
      throw error;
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
      stylingTips: [],
      confidence: 0,
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }

  /**
   * Check if the AI stylist service is available
   */
  async healthCheck(): Promise<boolean> {
    try {
      // Check if local Emma service is enabled and healthy
      if (AIServiceConfig.FEATURE_FLAGS.ENABLE_LOCAL_EMMA_CHAT) {
        return await this.localEmmaService.healthCheck();
      }

      // Check n8n webhook health
      const testMessage: ChatMessage = {
        message: 'health check',
        userId: 'health-check-user',
        conversationId: 'health-check'
      };

      const response = await this.sendMessage(testMessage);
      return response.success === true;
    } catch {
      return false;
    }
  }

  /**
   * Save enhanced conversation with OpenAI coordination and search results
   */
  async saveEnhancedConversation(conversationData: {
    conversationId: string;
    userId: string;
    userMessage: string;
    emmaResponse: string;
    searchResults: Array<{
      id: string;
      title: string;
      brand?: string;
      price?: string;
      image?: string;
      aiAdvice?: string;
    }>;
    searchCoordination: {
      coordinationType: string;
      searchQueries: string[];
      adviceMapping: Record<string, string>;
      confidence: number;
    };
    timestamp: string;
  }): Promise<{ success: boolean; error?: string }> {
    try {
      console.log('💾 Saving enhanced conversation to n8n/Supabase...');

      const enhancedPayload = {
        // Original conversation data
        message: conversationData.userMessage,
        userId: conversationData.userId,
        conversationId: conversationData.conversationId,
        
        // Enhanced data for Supabase storage
        body: {
          message: conversationData.userMessage,
          userId: conversationData.userId,
          conversationId: conversationData.conversationId,
          
          // New enhanced fields
          emmaResponse: conversationData.emmaResponse,
          searchResults: conversationData.searchResults,
          searchCoordination: conversationData.searchCoordination,
          enhancedConversation: true,
          timestamp: conversationData.timestamp
        }
      };

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);

      // Use the same n8n endpoint - your workflow will detect enhanced data
      const response = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(enhancedPayload),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Failed to save enhanced conversation:', errorText);
        return {
          success: false,
          error: `HTTP ${response.status}: ${errorText}`
        };
      }

      const responseData = await response.json();
      console.log('✅ Enhanced conversation saved successfully:', {
        hasSearchResults: conversationData.searchResults.length > 0,
        coordinationType: conversationData.searchCoordination.coordinationType,
        queriesUsed: conversationData.searchCoordination.searchQueries.length
      });

      return {
        success: true
      };

    } catch (error) {
      console.error('❌ Error saving enhanced conversation:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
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