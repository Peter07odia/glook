/**
 * Gemini Service
 * Google Generative AI integration for the Glook stylist experience
 */

import {
  GoogleGenAI,
  type Content,
  type GenerateContentConfig,
  type GenerateContentResponse,
  type Part
} from '@google/genai';

export interface StreamCallbacks {
  onChunk: (text: string, accumulated: string) => void;
  onComplete: (fullText: string) => void;
  onError: (error: Error) => void;
}

import { AIServiceConfig } from './ServiceConfig';
import { supabase } from '../../../lib/supabase';
import { fetch as expoFetch } from 'expo/fetch';
import { createSseAccumulator } from './sseParser';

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
  // Extended fields attached by LocalEmmaService.analyzeForSearchRequirements
  requiresSearch?: boolean;
  searchQuery?: string;
  reasoning?: string;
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

interface GeminiCallResult {
  response: GenerateContentResponse;
  model: string;
}

export class GeminiService {
  private readonly apiKey: string;
  private readonly client: GoogleGenAI;
  private readonly model = 'gemini-2.5-flash';
  private readonly fallbackModels = ['gemini-2.5-flash-lite'];
  private readonly retryDelayMs = Number(process.env.EXPO_PUBLIC_GEMINI_RETRY_DELAY_MS ?? 350);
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
      const { response, model } = await this.callGemini(contents);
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
          model,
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
   * Simulated streaming: fetches the full response then reveals it
   * word-by-word via callbacks for a fluid chat experience.
   * (Real SSE streaming isn't supported in React Native's Hermes runtime.)
   */
  async streamMessage(
    request: ChatRequest,
    callbacks: StreamCallbacks
  ): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      const contents = this.buildGeminiContents(request);

      // Real token streaming; falls back to fetch-then-reveal below.
      const streamedText = await this.streamViaProxy(contents, callbacks);
      if (streamedText) {
        callbacks.onComplete(streamedText);
        const searchAnalysis = this.analyzeForSearchTriggers(streamedText);
        return {
          message: streamedText,
          confidence: this.calculateConfidence(searchAnalysis),
          responseType: this.determineResponseType(request.message, streamedText),
          searchTriggers: searchAnalysis.shouldSearch ? searchAnalysis.queries : undefined,
          processingTime: Date.now() - startTime,
          metadata: { model: this.model },
        };
      }

      // Get the full response first (standard Gemini call)
      const { response, model } = await this.callGemini(contents);
      const fullText = this.extractText(response);
      const usage = this.extractUsageMetadata(response);

      if (!fullText) {
        throw new GeminiServiceError('Gemini did not return any text response');
      }

      // Simulate streaming: reveal text in chunks (~3-5 words at a time)
      await this.simulateStream(fullText, callbacks);

      const searchAnalysis = this.analyzeForSearchTriggers(fullText);
      const responseType = this.determineResponseType(request.message, fullText);

      return {
        message: fullText,
        confidence: this.calculateConfidence(searchAnalysis),
        responseType,
        searchTriggers: searchAnalysis.shouldSearch ? searchAnalysis.queries : undefined,
        processingTime: Date.now() - startTime,
        metadata: {
          model,
          tokensUsed: usage.totalTokens,
          finishReason: response.candidates?.[0]?.finishReason
        }
      };
    } catch (error: any) {
      const geminiError = error instanceof GeminiServiceError
        ? error
        : new GeminiServiceError(
            `Gemini request failed: ${error?.message || 'Unknown error'}`,
            error,
            error?.status
          );
      callbacks.onError(geminiError);
      throw geminiError;
    }
  }

  /**
   * Progressively reveal text in word chunks for a streaming feel.
   * ~4 words per tick at 30ms intervals = ~120 words/sec reveal speed.
   */
  private simulateStream(fullText: string, callbacks: StreamCallbacks): Promise<void> {
    return new Promise((resolve) => {
      const words = fullText.split(/(\s+)/); // preserve whitespace
      const CHUNK_SIZE = 4; // words per tick
      const INTERVAL_MS = 30;
      let index = 0;
      let accumulated = '';

      const tick = () => {
        if (index >= words.length) {
          callbacks.onComplete(fullText);
          resolve();
          return;
        }

        const chunk = words.slice(index, index + CHUNK_SIZE).join('');
        accumulated += chunk;
        index += CHUNK_SIZE;

        callbacks.onChunk(chunk, accumulated);
        setTimeout(tick, INTERVAL_MS);
      };

      tick();
    });
  }

  /**
   * Single-turn generation for non-streaming pipeline steps.
   * Returns the text response directly without simulated streaming.
   */
  async generateSingleTurn(
    prompt: string,
    systemInstruction?: string,
    maxOutputTokens?: number
  ): Promise<string> {
    try {
      const contents: Content[] = [];

      if (systemInstruction) {
        contents.push({ role: 'user', parts: [{ text: systemInstruction }] });
        contents.push({ role: 'model', parts: [{ text: 'Understood.' }] });
      }

      contents.push({ role: 'user', parts: [{ text: prompt }] });

      const { response } = await this.callGemini(
        contents,
        maxOutputTokens ? { maxOutputTokens } : undefined
      );

      const text = this.extractText(response);
      if (!text) {
        throw new GeminiServiceError('Gemini did not return any text response');
      }
      return text;
    } catch (error: any) {
      if (error instanceof GeminiServiceError) throw error;
      throw new GeminiServiceError(
        `Gemini single-turn request failed: ${error?.message || 'Unknown error'}`,
        error,
        error?.status
      );
    }
  }

  async generateStructuredSingleTurn<T>(
    prompt: string,
    responseSchema: Record<string, unknown>,
    systemInstruction?: string,
    maxOutputTokens?: number,
  ): Promise<T> {
    const contents: Content[] = [];
    if (systemInstruction) {
      contents.push({ role: 'user', parts: [{ text: systemInstruction }] });
      contents.push({ role: 'model', parts: [{ text: 'Understood.' }] });
    }
    contents.push({ role: 'user', parts: [{ text: prompt }] });

    let outputTokenBudget = maxOutputTokens;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { response, model } = await this.callGemini(contents, {
        maxOutputTokens: outputTokenBudget,
        responseMimeType: 'application/json',
        responseSchema,
      });
      const raw = this.extractText(response).trim();
      const cleaned = raw
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/, '')
        .replace(/```$/, '')
        .trim();

      try {
        return JSON.parse(cleaned) as T;
      } catch (parseError) {
        const finishReason = response.candidates?.[0]?.finishReason;
        if (attempt === 0 && finishReason === 'MAX_TOKENS') {
          outputTokenBudget = Math.min((outputTokenBudget || 6000) * 2, 32000);
          continue;
        }

        throw new GeminiServiceError(
          'Gemini did not return valid JSON for structured output',
          { parseError, finishReason, model, outputLength: raw.length },
        );
      }
    }

    throw new GeminiServiceError('Gemini did not return valid JSON for structured output');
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

  private async callGemini(
    contents: Content[],
    config?: GenerateContentConfig,
  ): Promise<GeminiCallResult> {
    // Route through the authenticated gemini-chat edge function first: the
    // API key stays server-side and the backend enforces a per-user daily
    // cap. Any infrastructure failure falls back to the direct SDK call so
    // chat keeps working; a 429 limit is surfaced to the user instead.
    const proxied = await this.tryProxy(contents, config);
    if (proxied) return proxied;

    const models = [this.model, ...this.fallbackModels];
    let lastError: GeminiServiceError | null = null;

    for (let index = 0; index < models.length; index += 1) {
      const model = models[index];

      try {
        const request: {
          model: string;
          contents: Content[];
          config?: GenerateContentConfig;
        } = {
          model,
          contents
        };
        if (config) {
          request.config = config;
        }

        const response = await this.client.models.generateContent(request);
        return { response, model };
      } catch (error: any) {
        const message = error?.message || 'Unknown Gemini error';
        lastError = new GeminiServiceError(message, error, error?.status);

        if (!this.isTransientCapacityError(lastError) || index === models.length - 1) {
          throw lastError;
        }

        await this.delay(this.retryDelayMs * (index + 1));
      }
    }

    throw lastError || new GeminiServiceError('Unknown Gemini error');
  }

  /** Session-level circuit breaker: after one proxy infrastructure failure,
   *  use direct SDK calls for the rest of the session instead of paying the
   *  failed round-trip on every message. */
  private proxyDisabled = false;

  /**
   * Real token streaming through the gemini-chat proxy using expo/fetch,
   * which supports streaming response bodies (RN's built-in fetch does not).
   * Returns the full text on success, or null to signal the caller to fall
   * back to the non-streaming path. Throws only for the daily-limit case.
   */
  private async streamViaProxy(
    contents: Content[],
    callbacks: StreamCallbacks,
  ): Promise<string | null> {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (!session) return null;

    const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!baseUrl || !anonKey) return null;

    try {
      const response = await expoFetch(`${baseUrl}/functions/v1/gemini-chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: anonKey,
        },
        body: JSON.stringify({ model: this.model, contents, stream: true }),
      });

      if (response.status === 429) {
        throw new GeminiServiceError(
          "You've reached today's chat limit. Come back tomorrow to keep styling.",
          undefined,
          429,
        );
      }
      if (!response.ok || !response.body) return null;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const accumulator = createSseAccumulator();
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const delta of accumulator.push(decoder.decode(value, { stream: true }))) {
          fullText += delta;
          callbacks.onChunk(delta, fullText);
        }
      }

      return fullText.length > 0 ? fullText : null;
    } catch (error) {
      if (error instanceof GeminiServiceError && error.statusCode === 429) throw error;
      return null;
    }
  }

  private async tryProxy(
    contents: Content[],
    config?: GenerateContentConfig,
  ): Promise<GeminiCallResult | null> {
    if (this.proxyDisabled) return null;

    try {
      // The proxy requires an authenticated user; skip the guaranteed-401
      // round trip when signed out and use the direct call instead.
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) return null;

      const { data, error } = await supabase.functions.invoke('gemini-chat', {
        body: { model: this.model, contents, config },
      });

      if (error) {
        const status = (error as { context?: { status?: number } })?.context?.status;
        if (status === 429) {
          throw new GeminiServiceError(
            "You've reached today's chat limit. Come back tomorrow to keep styling.",
            error,
            429,
          );
        }
        // 401 (signed out), 5xx, network — fall back to the direct call.
        this.proxyDisabled = true;
        return null;
      }

      if (!data || data.success === false || !Array.isArray(data.candidates)) {
        if (data?.code === 'CHAT_LIMIT_EXCEEDED') {
          throw new GeminiServiceError(
            "You've reached today's chat limit. Come back tomorrow to keep styling.",
            undefined,
            429,
          );
        }
        this.proxyDisabled = true;
        return null;
      }

      return {
        response: data as unknown as GenerateContentResponse,
        model: this.model,
      };
    } catch (error) {
      if (error instanceof GeminiServiceError && error.statusCode === 429) {
        throw error;
      }
      this.proxyDisabled = true;
      return null;
    }
  }

  private isTransientCapacityError(error: GeminiServiceError): boolean {
    const message = `${error.message} ${error.originalError?.message || ''}`;
    return (
      error.statusCode === 503 ||
      /503|UNAVAILABLE|high demand|overloaded|temporarily unavailable/i.test(message)
    );
  }

  private delay(ms: number): Promise<void> {
    if (!Number.isFinite(ms) || ms <= 0) {
      return Promise.resolve();
    }
    return new Promise(resolve => setTimeout(resolve, ms));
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
    const usage =
      response.usageMetadata ??
      (response.candidates?.[0] as { usageMetadata?: typeof response.usageMetadata } | undefined)?.usageMetadata;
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
