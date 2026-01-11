/**
 * Gemini Service
 * Google Generative AI integration for the Colors of Life stylist experience
 */

import {
  GoogleGenAI,
  type Content,
  type GenerateContentResponse,
  type Part
} from '@google/genai';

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

export class GeminiServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public statusCode?: number
  ) {
    super(message);
    this.name = 'GeminiServiceError';
  }
}

interface GeminiUsageMetadata {
  totalTokens?: number;
  promptTokenCount?: number;
  candidatesTokenCount?: number;
}

export class GeminiService {
  private readonly apiKey: string;
  private readonly client: GoogleGenAI;
  private readonly model = 'gemini-2.5-flash';
  private readonly systemInstruction = AIServiceConfig.PROMPTS.GEMINI_STYLIST;

  constructor() {
    this.apiKey = AIServiceConfig.GEMINI_API_KEY;

    if (!this.apiKey) {
      throw new GeminiServiceError('EXPO_PUBLIC_GEMINI_API_KEY not configured');
    }

    this.client = new GoogleGenAI({ apiKey: this.apiKey });
  }

  /**
   * Process chat message with the Gemini stylist personality
   */
  async processMessage(request: ChatRequest): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      const contents = this.buildGeminiContents(request);
      const response = await this.callGemini(contents);
      const responseText = this.extractText(response);
      const usage = this.extractUsageMetadata(response);

      if (!responseText) {
        throw new GeminiServiceError('Gemini did not return any text response');
      }

      const searchAnalysis = this.analyzeForSearchTriggers(responseText);
      const responseType = this.determineResponseType(request.message, responseText);

      return {
        message: responseText,
        confidence: this.calculateConfidence(searchAnalysis),
        responseType,
        searchTriggers: searchAnalysis.shouldSearch ? searchAnalysis.queries : undefined,
        processingTime: Date.now() - startTime,
        metadata: {
          model: this.model,
          tokensUsed: usage.totalTokens,
          finishReason: response.candidates?.[0]?.finishReason
        }
      };
    } catch (error: any) {
      if (error instanceof GeminiServiceError) {
        throw error;
      }

      throw new GeminiServiceError(
        `Gemini request failed: ${error?.message || 'Unknown error'}`,
        error,
        error?.status
      );
    }
  }

  /**
   * Analyze response for search triggers (string heuristics)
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

    const queries = this.extractSearchQueries(responseText);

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

  // ===== PRIVATE HELPERS =====

  private buildGeminiContents(request: ChatRequest): Content[] {
    const contents: Content[] = [];

    if (this.systemInstruction) {
      contents.push({
        role: 'user',
        parts: [{ text: this.systemInstruction }]
      });
    }
    const previousMessages = request.context?.previousMessages ?? [];

    for (const message of previousMessages) {
      if (message.role === 'system') continue;
      const role = message.role === 'assistant' ? 'model' : 'user';
      const text = message.content?.trim();
      if (!text) continue;
      contents.push({
        role,
        parts: [{ text }]
      });
    }

    const userParts: Part[] = [{ text: request.message }];
    contents.push({ role: 'user', parts: userParts });

    return contents;
  }

  private async callGemini(contents: Content[]): Promise<GenerateContentResponse> {
    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents
      });
      return response;
    } catch (error: any) {
      const message = error?.message || 'Unknown Gemini error';
      throw new GeminiServiceError(message, error, error?.status);
    }
  }

  private extractText(response: GenerateContentResponse): string {
    if (!response) {
      return '';
    }

    if (typeof response.text === 'string' && response.text.length > 0) {
      return response.text;
    }

    if (!response.candidates?.length) {
      return '';
    }

    const candidate = response.candidates[0];
    if (!candidate) {
      return '';
    }

    const parts = candidate.content?.parts ?? [];
    const textParts = parts
      .map(part => ('text' in part ? part.text : undefined))
      .filter(Boolean) as string[];

    if (textParts.length > 0) {
      return textParts.join(' ');
    }

    if (candidate.content?.parts?.length) {
      return candidate.content.parts
        .map(part => ('text' in part ? part.text : ''))
        .join('');
    }

    return typeof response.text === 'string' ? response.text : '';
  }

  private extractUsageMetadata(response: GenerateContentResponse): GeminiUsageMetadata {
    // The SDK currently attaches usage metadata to the candidate
    const usage = response.usageMetadata ?? response.candidates?.[0]?.usageMetadata;
    if (!usage) return {};

    return {
      totalTokens: usage.totalTokenCount,
      promptTokenCount: usage.promptTokenCount,
      candidatesTokenCount: usage.candidatesTokenCount
    };
  }

  private determineResponseType(_userMessage: string, responseText: string): ChatResponse['responseType'] {
    const lower = responseText.toLowerCase();

    if (lower.includes('hello') || lower.includes('hi there')) {
      return 'greeting';
    }

    if (lower.includes('style tip') || lower.includes('styling tip')) {
      return 'styling_tip';
    }

    if (lower.includes('shop') || lower.includes('find') || lower.includes('search')) {
      return 'product_search';
    }

    if (lower.includes('outfit') || lower.includes('wear') || lower.includes('look')) {
      return 'fashion_advice';
    }

    return 'general';
  }

  private calculateConfidence(searchAnalysis: SearchAnalysis): number {
    const baseConfidence = 0.75;
    if (!searchAnalysis.shouldSearch) {
      return baseConfidence;
    }

    const searchBoost = Math.min(0.15, searchAnalysis.confidence / 2);
    return Math.min(0.9, baseConfidence + searchBoost);
  }

  private extractSearchQueries(responseText: string): string[] {
    const queryRegex = /"([^"]+)"|'([^']+)'|\b(\w+\s+(?:dress|top|bag|jeans|coat|shoes|heels|sneakers|boots|skirt|blazer|sweater|jacket))\b/gi;
    const queries = new Set<string>();
    let match: RegExpExecArray | null;

    while ((match = queryRegex.exec(responseText)) !== null) {
      const query = match[1] || match[2] || match[3];
      if (query) {
        queries.add(query.trim());
      }
    }

    return Array.from(queries);
  }

  private calculateSearchConfidence(
    hasSearchKeywords: boolean,
    hasProductMentions: boolean,
    hasBrandMentions: boolean,
    queryCount: number
  ): number {
    let confidence = 0;
    if (hasSearchKeywords) confidence += 0.3;
    if (hasProductMentions) confidence += 0.35;
    if (hasBrandMentions) confidence += 0.35;
    confidence += Math.min(queryCount * 0.1, 0.3);
    return Math.min(confidence, 1);
  }
}

export default GeminiService;
