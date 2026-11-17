/**
 * Gemini Service
 * Google Generative AI integration for the Glook stylist experience
 */

import type {
  Content,
  GenerateContentConfig,
  GenerateContentResponse,
  Part
} from '@google/genai';

export interface StreamCallbacks {
  onChunk: (text: string, accumulated: string) => void;
  onComplete: (fullText: string) => void;
  onError: (error: Error) => void;
}

import { AIServiceConfig } from './ServiceConfig';
import { supabase } from '../../../lib/supabase';
import { fetch as expoFetch } from 'expo/fetch';
import { createSseAccumulator, createSseEventAccumulator } from './sseParser';

/** One model response in an agent turn. `parts` are verbatim (thought signatures included). */
export interface ModelTurn {
  parts: Array<Record<string, unknown>>;
  text: string;
  functionCalls: Array<{ name: string; args: Record<string, unknown>; id?: string }>;
  finishReason?: string;
  aborted: boolean;
}

export interface StreamTurnRequest {
  systemInstruction: string;
  contents: Content[];
  tools?: Array<{ functionDeclarations: unknown[] }>;
  /** Sent as the request's top-level `toolConfig`; the proxy forwards it only with tools. */
  toolConfig?: { functionCallingConfig: { mode: 'AUTO' | 'ANY' | 'NONE'; allowedFunctionNames?: string[] } };
  config?: GenerateContentConfig;
  /** Keep the caller's thinkingConfig; otherwise chat turns force thinkingBudget 0. */
  allowThinking?: boolean;
  signal?: AbortSignal;
  onText?: (delta: string, accumulated: string) => void;
}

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
  productRecommendations?: unknown[];
  followUpQuestions?: string[];
}

const dailyLimitError = () => new GeminiServiceError(
  "You've reached today's chat limit. Come back tomorrow to keep styling.",
  undefined,
  429,
);

const toolRoundLimitError = () => new GeminiServiceError(
  "I've done as much as I can for now today. Send a new message to keep going.",
  undefined,
  429,
  'TOOL_ROUND_LIMIT',
);

/** Reads a small JSON error body from a non-OK proxy response; null when unreadable. */
async function readErrorBody(response: { text?: () => Promise<string> }): Promise<{ code?: string; error?: string } | null> {
  if (typeof response.text !== 'function') return null;
  try {
    const parsed = JSON.parse(await response.text());
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export class GeminiServiceError extends Error {
  constructor(
    message: string,
    public originalError?: any,
    public statusCode?: number,
    /** Machine-readable reason, e.g. TOOL_ROUND_LIMIT or UPSTREAM_ERROR. */
    public code?: string,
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

/**
 * Conversational replies skip model "thinking": it added seconds of
 * "thinking..." before even a "hi". Structured planning calls pass their own config.
 */
const CHAT_REPLY_CONFIG: GenerateContentConfig = { thinkingConfig: { thinkingBudget: 0 } };

export class GeminiService {
  /**
   * @param purpose which feature makes these calls (chat, memory, backfill, planner).
   *   Sent as a query parameter so the gemini-chat request logs show where calls come from.
   */
  constructor(private readonly purpose: string = 'chat') {}

  private readonly model = 'gemini-2.5-flash';
  private readonly fallbackModels = ['gemini-2.5-flash-lite'];
  private readonly retryDelayMs = Number(process.env.EXPO_PUBLIC_GEMINI_RETRY_DELAY_MS ?? 350);
  private readonly systemInstruction = AIServiceConfig.PROMPTS.GEMINI_STYLIST;

  /**
   * Process chat message with the Gemini stylist personality
   */
  async processMessage(request: ChatRequest): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      const contents = this.buildGeminiContents(request);
      const { response, model } = await this.callGemini(contents, CHAT_REPLY_CONFIG);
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
   * Streams the reply token-by-token through the gemini-chat proxy
   * (expo/fetch SSE); falls back to fetch-then-reveal if streaming
   * is unavailable.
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
      const { response, model } = await this.callGemini(contents, CHAT_REPLY_CONFIG);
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
    extraConfig?: GenerateContentConfig,
  ): Promise<T> {
    return this.generateStructuredWithParts<T>([{ text: prompt }], responseSchema, systemInstruction, maxOutputTokens, extraConfig);
  }

  /**
   * Structured JSON output for a user turn made of several parts, such as
   * text labels interleaved with inline images.
   */
  async generateStructuredWithParts<T>(
    parts: Part[],
    responseSchema: Record<string, unknown>,
    systemInstruction?: string,
    maxOutputTokens?: number,
    extraConfig?: GenerateContentConfig,
  ): Promise<T> {
    const contents: Content[] = [];
    if (systemInstruction) {
      contents.push({ role: 'user', parts: [{ text: systemInstruction }] });
      contents.push({ role: 'model', parts: [{ text: 'Understood.' }] });
    }
    contents.push({ role: 'user', parts });

    let outputTokenBudget = maxOutputTokens;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { response, model } = await this.callGemini(contents, {
        ...extraConfig,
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
    const models = [this.model, ...this.fallbackModels];
    let lastError: GeminiServiceError | null = null;

    for (let index = 0; index < models.length; index += 1) {
      try {
        return await this.callProxy(models[index], contents, config);
      } catch (error) {
        lastError = error instanceof GeminiServiceError
          ? error
          : new GeminiServiceError((error as Error)?.message || 'Unknown Gemini error', error);
        // Auth and quota problems won't improve on a smaller model.
        if (lastError.statusCode === 401 || lastError.statusCode === 429) throw lastError;
        if (index === models.length - 1) throw lastError;
        await this.delay(this.retryDelayMs * (index + 1));
      }
    }
    throw lastError || new GeminiServiceError('Unknown Gemini error');
  }

  private async callProxy(
    model: string,
    contents: Content[],
    config?: GenerateContentConfig,
    extraBody: Record<string, unknown> = {},
  ): Promise<GeminiCallResult> {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      throw new GeminiServiceError('Sign in to chat with Gem.', undefined, 401);
    }

    const { data, error } = await supabase.functions.invoke(`gemini-chat?purpose=${encodeURIComponent(this.purpose)}`, {
      body: { ...extraBody, model, contents, config },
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
      throw new GeminiServiceError(`Chat request failed (HTTP ${status ?? 'network'})`, error, status ?? 502);
    }

    if (!data || data.success === false || !Array.isArray(data.candidates)) {
      if (data?.code === 'CHAT_LIMIT_EXCEEDED') {
        throw new GeminiServiceError(
          "You've reached today's chat limit. Come back tomorrow to keep styling.",
          undefined,
          429,
        );
      }
      throw new GeminiServiceError(data?.error || 'Chat request failed', undefined, 502);
    }

    return { response: data as unknown as GenerateContentResponse, model };
  }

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
    const target = await this.streamTarget();
    if (!target) return null;

    try {
      const response = await expoFetch(target.url, {
        method: 'POST',
        headers: target.headers,
        body: JSON.stringify({ model: this.model, contents, stream: true, config: CHAT_REPLY_CONFIG }),
      });

      if (response.status === 429) throw dailyLimitError();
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

  /** URL and headers for a streaming gemini-chat request, or null when streaming is unavailable. */
  private async streamTarget(): Promise<{ url: string; headers: Record<string, string> } | null> {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (!session) return null;

    const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!baseUrl || !anonKey) return null;

    return {
      url: `${baseUrl}/functions/v1/gemini-chat?purpose=${encodeURIComponent(this.purpose)}`,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: anonKey,
      },
    };
  }

  /**
   * One model response for the agent loop: streams through the proxy with the
   * system instruction and tool declarations, keeping every part verbatim.
   * Non-OK (other than 429), a missing body, or a failed connection falls back to
   * one non-streaming request with the same payload. Abort resolves with
   * `aborted: true` and whatever arrived.
   */
  async streamTurn(request: StreamTurnRequest): Promise<ModelTurn> {
    const { signal, onText } = request;
    const turn: ModelTurn = { parts: [], text: '', functionCalls: [], aborted: false };
    if (signal?.aborted) return { ...turn, aborted: true };

    const config: GenerateContentConfig = request.allowThinking
      ? { ...CHAT_REPLY_CONFIG, ...request.config }
      : { ...request.config, thinkingConfig: CHAT_REPLY_CONFIG.thinkingConfig };
    const extraBody: Record<string, unknown> = {};
    if (request.systemInstruction) extraBody.systemInstruction = { parts: [{ text: request.systemInstruction }] };
    if (request.tools?.length) {
      extraBody.tools = request.tools;
      if (request.toolConfig) extraBody.toolConfig = request.toolConfig;
    }

    const addParts = (parts: Array<Record<string, unknown>>, emitText: boolean) => {
      for (const part of parts) {
        turn.parts.push(part);
        if (typeof part.text === 'string' && part.text && part.thought !== true) {
          turn.text += part.text;
          if (emitText) onText?.(part.text, turn.text);
        }
        const call = part.functionCall as { name?: unknown; args?: unknown; id?: unknown } | undefined;
        if (call && typeof call.name === 'string') {
          const args = call.args && typeof call.args === 'object' ? call.args as Record<string, unknown> : {};
          turn.functionCalls.push(typeof call.id === 'string' ? { name: call.name, args, id: call.id } : { name: call.name, args });
        }
      }
    };

    const target = await this.streamTarget();
    let response: Awaited<ReturnType<typeof expoFetch>> | null = null;
    if (target) {
      try {
        response = await expoFetch(target.url, {
          method: 'POST',
          headers: target.headers,
          body: JSON.stringify({ ...extraBody, model: this.model, contents: request.contents, stream: true, config }),
          signal,
        });
      } catch (error) {
        if (signal?.aborted) return { ...turn, aborted: true };
        response = null;
      }
    }

    if (response?.status === 429) {
      const detail = await readErrorBody(response);
      throw detail?.error === 'tool_round_limit' ? toolRoundLimitError() : dailyLimitError();
    }
    if (response && !response.ok && response.status === 502) {
      // The proxy reached Gemini and Gemini rejected the request; retrying
      // non-streaming would only bill a second identical call.
      const detail = await readErrorBody(response);
      if (detail?.code === 'UPSTREAM_ERROR') {
        throw new GeminiServiceError(detail.error || 'Chat request failed', undefined, 502, 'UPSTREAM_ERROR');
      }
    } else if (response && !response.ok) {
      (response.body as { cancel?: () => Promise<void> } | null)?.cancel?.()?.catch?.(() => {});
    }
    if (signal?.aborted) return { ...turn, aborted: true };

    if (response && response.ok && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const events = createSseEventAccumulator();
      let abortListener: (() => void) | undefined;
      const aborted = new Promise<'aborted'>((resolve) => {
        abortListener = () => resolve('aborted');
        signal?.addEventListener('abort', abortListener);
      });
      try {
        while (true) {
          const result = await Promise.race([reader.read(), aborted]);
          if (result === 'aborted' || signal?.aborted) {
            reader.cancel().catch(() => {});
            return { ...turn, aborted: true };
          }
          if (result.done) break;
          for (const event of events.push(decoder.decode(result.value, { stream: true }))) {
            addParts(event.parts, true);
            if (event.finishReason) turn.finishReason = event.finishReason;
          }
        }
      } catch (error) {
        if (signal?.aborted) return { ...turn, aborted: true };
        throw new GeminiServiceError(`Chat stream failed: ${(error as Error)?.message || 'unknown'}`, error, 502);
      } finally {
        if (abortListener) signal?.removeEventListener('abort', abortListener);
      }
      return turn;
    }

    // Non-streaming fallback: same payload, full text emitted once.
    const { response: full } = await this.callProxy(this.model, request.contents, config, extraBody);
    if (signal?.aborted) return { ...turn, aborted: true };
    const candidate = full.candidates?.[0];
    addParts((candidate?.content?.parts ?? []) as Array<Record<string, unknown>>, false);
    if (turn.text) onText?.(turn.text, turn.text);
    if (candidate?.finishReason) turn.finishReason = candidate.finishReason;
    return turn;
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
