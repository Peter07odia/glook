/**
 * OpenAI Service
 * Direct OpenAI integration for Emma AI stylist with search coordination
 */

import { AIServiceConfig } from './ServiceConfig';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  timestamp?: number;
}

export interface ChatRequest {
  message: string;
  userId: string;
  conversationId?: string;
  context?: {
    previousMessages?: ChatMessage[];
    userPreferences?: any;
    currentStyle?: string;
  };
}

export interface ChatResponse {
  message: string;
  confidence: number;
  responseType: 'greeting' | 'fashion_advice' | 'product_search' | 'styling_tip' | 'general';
  searchTriggers?: string[];
  processingTime: number;
  metadata: {
    model: string;
    tokensUsed?: number;
    finishReason?: string;
  };
}

export interface SearchAnalysis {
  shouldSearch: boolean;
  queries: string[];
  searchType: 'products' | 'styles' | 'brands' | 'general';
  confidence: number;
}

export class OpenAIServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public statusCode?: number
  ) {
    super(message);
    this.name = 'OpenAIServiceError';
  }
}

export class OpenAIService {
  private readonly apiKey: string;
  private readonly baseUrl = 'https://api.openai.com/v1';
  private readonly model = 'gpt-4o-mini';  // Fastest model for chat responses

  // Emma's optimized system prompt for faster processing
  private readonly EMMA_SYSTEM_PROMPT = `You're Emma, AI fashion stylist for Colors of Life app. Be warm, encouraging, and expert in fashion advice. Help with style discovery, outfit coordination, and virtual try-on guidance. When mentioning clothing items, suggest using the virtual try-on feature. Keep responses conversational and mobile-friendly.`;

  constructor() {
    this.apiKey = AIServiceConfig.OPENAI_API_KEY;

    if (!this.apiKey) {
      throw new OpenAIServiceError('EXPO_PUBLIC_OPENAI_API_KEY not configured');
    }
  }

  /**
   * Process chat message with Emma AI
   */
  async processMessage(request: ChatRequest): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      // Build conversation messages
      const messages = this.buildConversationMessages(request);

      // Call OpenAI API
      const response = await this.callOpenAI(messages);

      // Analyze response for search triggers
      const searchAnalysis = this.analyzeForSearchTriggers(response.content);

      // Determine response type
      const responseType = this.determineResponseType(request.message, response.content);

      const result: ChatResponse = {
        message: response.content,
        confidence: this.calculateConfidence(response, searchAnalysis),
        responseType,
        searchTriggers: searchAnalysis.shouldSearch ? searchAnalysis.queries : undefined,
        processingTime: Date.now() - startTime,
        metadata: {
          model: response.model || this.model,
          tokensUsed: response.usage?.total_tokens,
          finishReason: response.choices?.[0]?.finish_reason
        }
      };

      return result;

    } catch (error) {
      console.error('❌ Emma AI Processing Failed:', error);

      if (error instanceof OpenAIServiceError) {
        throw error;
      }

      throw new OpenAIServiceError(
        `OpenAI request failed: ${error.message}`,
        error,
        error.status
      );
    }
  }

  /**
   * Analyze response for search triggers
   */
  analyzeForSearchTriggers(responseText: string): SearchAnalysis {
    const searchKeywords = [
      'find', 'search', 'look for', 'shop', 'buy', 'purchase',
      'dress', 'shirt', 'pants', 'shoes', 'jacket', 'bag',
      'brand', 'style', 'outfit', 'collection'
    ];

    const productKeywords = [
      'little black dress', 'white shirt', 'denim jacket', 'sneakers',
      'midi dress', 'blazer', 'trousers', 'accessories', 'jewelry'
    ];

    const brandKeywords = [
      'zara', 'h&m', 'nike', 'adidas', 'gucci', 'prada',
      'chanel', 'louis vuitton', 'versace', 'balenciaga'
    ];

    // Check for search triggers
    const lowerResponse = responseText.toLowerCase();
    const hasSearchKeywords = searchKeywords.some(keyword =>
      lowerResponse.includes(keyword.toLowerCase())
    );

    const hasProductMentions = productKeywords.some(keyword =>
      lowerResponse.includes(keyword.toLowerCase())
    );

    const hasBrandMentions = brandKeywords.some(keyword =>
      lowerResponse.includes(keyword.toLowerCase())
    );

    const shouldSearch = hasSearchKeywords || hasProductMentions || hasBrandMentions;

    if (!shouldSearch) {
      return {
        shouldSearch: false,
        queries: [],
        searchType: 'general',
        confidence: 0
      };
    }

    // Extract search queries
    const queries = this.extractSearchQueries(responseText);

    // Determine search type
    let searchType: 'products' | 'styles' | 'brands' | 'general' = 'general';
    if (hasBrandMentions) searchType = 'brands';
    else if (hasProductMentions) searchType = 'products';
    else if (hasSearchKeywords) searchType = 'styles';

    const confidence = this.calculateSearchConfidence(
      hasSearchKeywords,
      hasProductMentions,
      hasBrandMentions,
      queries.length
    );

    return {
      shouldSearch,
      queries,
      searchType,
      confidence
    };
  }

  /**
   * Build conversation messages for OpenAI
   */
  private buildConversationMessages(request: ChatRequest): ChatMessage[] {
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: this.EMMA_SYSTEM_PROMPT
      }
    ];

    // Add minimal conversation context for faster processing
    if (request.context?.previousMessages) {
      messages.push(...request.context.previousMessages.slice(-2)); // Only last 2 messages for speed
    }

    // Add current user message
    messages.push({
      role: 'user',
      content: request.message,
      timestamp: Date.now()
    });

    return messages;
  }

  /**
   * Call OpenAI API
   */
  private async callOpenAI(messages: ChatMessage[]): Promise<any> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: this.model,
        messages: messages.map(msg => ({
          role: msg.role,
          content: msg.content
        })),
        temperature: 0.6,      // Slightly lower for consistency and speed
        max_tokens: 500,       // Shorter responses for faster generation
        top_p: 0.9,           // Slightly focused for faster generation
        stream: false         // Ensure we get complete response quickly
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new OpenAIServiceError(
        `OpenAI API error: ${response.status} ${response.statusText}`,
        errorData,
        response.status
      );
    }

    const data = await response.json();

    if (!data.choices || data.choices.length === 0) {
      throw new OpenAIServiceError('No response from OpenAI API');
    }

    return {
      content: data.choices[0].message.content,
      model: data.model,
      usage: data.usage,
      choices: data.choices
    };
  }

  /**
   * Determine response type based on content
   */
  private determineResponseType(
    userMessage: string,
    aiResponse: string
  ): ChatResponse['responseType'] {
    const lowerUserMessage = userMessage.toLowerCase();
    const lowerAiResponse = aiResponse.toLowerCase();

    // Check for greeting
    if (/^(hi|hello|hey|good\s+(morning|afternoon|evening))/i.test(userMessage.trim())) {
      return 'greeting';
    }

    // Check for product search
    if (/\b(find|search|look for|shop|buy)\b/i.test(lowerUserMessage) ||
        /\b(find|search|look for|shop|buy)\b/i.test(lowerAiResponse)) {
      return 'product_search';
    }

    // Check for styling advice
    if (/\b(style|outfit|look|coordinate|match)\b/i.test(lowerUserMessage) ||
        /\b(recommend|suggest|advice|tip)\b/i.test(lowerAiResponse)) {
      return 'styling_tip';
    }

    // Check for fashion advice
    if (/\b(fashion|trend|color|pattern|fabric)\b/i.test(lowerUserMessage)) {
      return 'fashion_advice';
    }

    return 'general';
  }

  /**
   * Extract search queries from response text
   */
  private extractSearchQueries(text: string): string[] {
    const queries: string[] = [];

    // Extract quoted phrases
    const quotedMatches = text.match(/"([^"]+)"/g);
    if (quotedMatches) {
      queries.push(...quotedMatches.map(match => match.replace(/"/g, '')));
    }

    // Extract product mentions
    const productPatterns = [
      /\b(little black dress|midi dress|maxi dress|cocktail dress)\b/gi,
      /\b(white shirt|button.up shirt|blouse)\b/gi,
      /\b(denim jacket|leather jacket|blazer)\b/gi,
      /\b(sneakers|heels|boots|sandals)\b/gi,
      /\b(handbag|purse|tote bag|clutch)\b/gi
    ];

    productPatterns.forEach(pattern => {
      const matches = text.match(pattern);
      if (matches) {
        queries.push(...matches.map(match => match.toLowerCase()));
      }
    });

    // Remove duplicates and filter out very short queries
    return [...new Set(queries)]
      .filter(query => query.length > 2)
      .slice(0, 3); // Limit to 3 queries
  }

  /**
   * Calculate confidence score
   */
  private calculateConfidence(
    response: any,
    searchAnalysis: SearchAnalysis
  ): number {
    let confidence = 0.8; // Base confidence

    // Adjust based on response quality
    if (response.choices?.[0]?.finish_reason === 'stop') {
      confidence += 0.1;
    }

    // Adjust based on search analysis
    if (searchAnalysis.shouldSearch) {
      confidence += searchAnalysis.confidence * 0.1;
    }

    // Adjust based on response length (optimal range)
    const responseLength = response.content?.length || 0;
    if (responseLength > 50 && responseLength < 500) {
      confidence += 0.05;
    }

    return Math.min(1.0, Math.max(0.1, confidence));
  }

  /**
   * Calculate search confidence
   */
  private calculateSearchConfidence(
    hasSearchKeywords: boolean,
    hasProductMentions: boolean,
    hasBrandMentions: boolean,
    queryCount: number
  ): number {
    let confidence = 0;

    if (hasSearchKeywords) confidence += 0.3;
    if (hasProductMentions) confidence += 0.4;
    if (hasBrandMentions) confidence += 0.5;
    if (queryCount > 0) confidence += queryCount * 0.1;

    return Math.min(1.0, confidence);
  }

  /**
   * Health check for OpenAI service
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.processMessage({
        message: 'Hi',
        userId: 'health_check',
        conversationId: 'health_check'
      });
      return true;
    } catch (error) {
      console.warn('⚠️ OpenAI health check failed:', error.message);
      return false;
    }
  }
}