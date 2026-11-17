// Vision Analysis Service - Google Gemini Vision Integration
// Analyzes fashion items from images using Google's Gemini multimodal AI

import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { logger } from '../lib/logger';
import { fetchImageAsInlineData } from './ai/imageInlineData';
import { supabase } from '../lib/supabase';
import {
  VisionAnalysisResult,
  VisionAnalysisRequest,
  VisionAnalysisResponse,
  VisionAnalysisError,
  OutfitAnalysis,
  ComplementarySuggestion,
  BatchVisionAnalysisRequest,
  BatchVisionAnalysisResponse,
  FashionCategory,
  FashionStyle,
} from '../types/vision';
import { STYLE_ONTOLOGY } from '../features/style/styleOntology';
import { STYLIST_VISION_PROMPT_BLOCK, STYLIST_VISION_SCHEMA } from '../features/stylist/attributes/visionStylist';
import type {
  OutfitCandidateVisionInput,
  OutfitCandidateVisionRanking,
  OutfitCandidateVisionScore,
  OutfitItem,
  VisionReviewResult,
} from '../features/planner/types';

export function normalizeCandidateVisionScores(
  value: unknown,
  allowedIds: string[],
): OutfitCandidateVisionScore[] {
  const raw = value && typeof value === 'object' && Array.isArray((value as { rankings?: unknown }).rankings)
    ? (value as { rankings: unknown[] }).rankings
    : [];
  const allowed = new Set(allowedIds);

  return raw.flatMap(entry => {
    if (!entry || typeof entry !== 'object') return [];
    const candidate = entry as Record<string, unknown>;
    const id = typeof candidate.id === 'string' ? candidate.id : '';
    if (!allowed.has(id)) return [];
    const numericScore = Number(candidate.score);
    const score = Number.isFinite(numericScore) ? Math.max(0, Math.min(1, numericScore)) : 0;
    return [{
      id,
      accepted: candidate.accepted !== false && score >= 0.72,
      score,
      issues: Array.isArray(candidate.issues) ? candidate.issues.map(String).slice(0, 6) : [],
      rationale: typeof candidate.rationale === 'string' ? candidate.rationale : undefined,
    }];
  });
}

export function normalizeOutfitVisionReview(value: unknown): VisionReviewResult {
  const parsed = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const numericScore = Number(parsed.score);
  const score = Number.isFinite(numericScore) ? Math.max(0, Math.min(1, numericScore)) : 0;
  const issues = Array.isArray(parsed.issues) ? parsed.issues.map(String).slice(0, 6) : [];
  const hasHardMismatch = issues.some(issue => /(?:category|gender|formality|footwear|silhouette|occasion|layering)_mismatch/i.test(issue));
  return {
    accepted: parsed.accepted !== false && score >= 0.72 && !hasHardMismatch,
    score,
    issues,
    rationale: typeof parsed.rationale === 'string' ? parsed.rationale : undefined,
  };
}

/**
 * Builds a human/log-readable message for a failed gemini-chat proxy call.
 *
 * `supabase.functions.invoke` throws a FunctionsHttpError for ANY non-2xx
 * response, with the real detail (e.g. `{ code, error }`) only in the unread
 * response body. The retry classifier (`isTemporaryCapacityError`) keys off
 * message text like "503"/"overloaded", so the upstream detail MUST be surfaced
 * here for capacity retries and model fallback to trigger.
 *
 * Exported as a pure function so it can be unit-tested independently.
 */
export function describeVisionProxyFailure(status: number | undefined, body: unknown): string {
  const detail = body && typeof body === 'object'
    ? [(body as { code?: string }).code, (body as { error?: string }).error].filter(Boolean).join(' ')
    : '';
  return `Vision request failed (HTTP ${status ?? 'network'})${detail ? `: ${detail}` : ''}`;
}

/**
 * Vision Analysis Service Configuration
 */
const VISION_CONFIG = {
  MODEL: 'gemini-3-pro-image-preview', // Gemini Nano Banana Pro
  FALLBACK_MODELS: ['gemini-2.5-flash'],
  TEMPERATURE: 0.7,
  MAX_RETRIES: 2,
  BASE_RETRY_DELAY_MS: 1200,
  TIMEOUT_MS: 30000,
};

/**
 * Style ids the vision model is allowed to return — sourced from the shared
 * ontology so onboarding, chat, vision, and search speak the same vocabulary.
 */
export const VISION_STYLE_IDS: string[] = STYLE_ONTOLOGY.map((s) => s.id);

/**
 * Fashion analysis prompt templates
 */
const PROMPTS = {
  FASHION_ITEM: `Analyze this fashion item in detail. Provide a comprehensive JSON response with the following structure:
{
  "category": "tops|bottoms|shoes|accessories|outerwear|dress|activewear|swimwear|loungewear|undergarments|unknown",
  "subCategory": "specific type (e.g., 'blouse', 'skinny jeans', 'sneakers')",

CRITICAL CATEGORY RULES - READ CAREFULLY:
- "shoes": ALL footwear including sneakers, boots, sandals, heels, slippers, loafers, flats, pumps, wedges, oxfords, mules, clogs, espadrilles
- "accessories": ALL bags (handbags, purses, backpacks, clutches, totes, satchels, crossbody, shoulder bags, duffle bags, messenger bags), belts, scarves, hats, caps, jewelry, necklaces, bracelets, earrings, rings, watches, sunglasses, wallets, gloves
- "tops": ONLY shirts, t-shirts, blouses, sweaters, hoodies, tank tops, crop tops (NOT bags, NOT shoes, NOT accessories)
- "bottoms": ONLY pants, jeans, skirts, shorts, leggings, trousers (NOT bags, NOT shoes)
- "outerwear": ONLY jackets, coats, blazers, cardigans, vests, parkas, windbreakers
- "dress": ONLY dresses (one-piece garments)
- "swimwear": ALL bikinis, bikini tops, bikini bottoms, swimsuits, one-piece swimsuits, and swim trunks
- "undergarments": ALL bras, bralettes, lingerie, underwear, panties, thongs, boxers, and briefs

IF YOU SEE A BAG/PURSE/HANDBAG OF ANY KIND → MUST be "accessories"
IF YOU SEE SHOES/BOOTS/FOOTWEAR OF ANY KIND → MUST be "shoes"
IF YOU SEE JEWELRY/WATCHES/SUNGLASSES → MUST be "accessories"
IF YOU SEE BELTS/SCARVES/HATS → MUST be "accessories"
IF YOU SEE A BIKINI, SWIMSUIT, BRA, BRALETTE, OR UNDERGARMENT → NEVER CLASSIFY IT AS "tops" OR "bottoms"
  "photoStyle": "flat_lay|on_model|mannequin|hanger|folded|detail_closeup|unknown",
  "photoStyleConfidence": 0.0-1.0,
  "isScreenshot": true|false,
  "productPhotoBox": [ymin, xmin, ymax, xmax],
  "visibleProductName": "product title printed on the page (screenshots only)",
  "dressType": "maxi|midi|mini|shirt-dress|wrap|bodycon|a-line|slip|tank-dress|sundress|formal|casual|not-applicable",
  "colors": {
    "primary": "main color name",
    "secondary": "secondary color if present",
    "accents": ["accent colors if any"],
    "colorFamily": "warm|cool|neutral"
  },
  "styles": ["${VISION_STYLE_IDS.join('", "')}"],
  "materials": ["fabric types like cotton, denim, leather, silk"],
  "patterns": ["solid", "striped", "floral", "polka dot", "geometric", etc],
  "occasions": ["casual", "work", "business", "evening", "formal", "party", "wedding", "date", "workout", "beach", "travel"],
  "description": "detailed description of the item",
  "confidence": 0.0-1.0,
  "brandHints": ["exact visible brand text only; empty when no brand is legible"],
  "brandConfidence": 0.0-1.0,
  "brandEvidence": "label|logo|printed_text|none",
  "fitType": "slim|regular|oversized|fitted",
  "genderTarget": "male|female|unisex|unknown",
  "seasons": ["spring", "summer", "fall", "winter"],
  "layeringAttributes": {
    "canLayerOver": true|false,
    "canLayerUnder": true|false,
    "layeringCategory": "base|mid|outer|standalone",
    "layeringReasoning": "explanation of layering compatibility"
  },
${STYLIST_VISION_PROMPT_BLOCK}
}

IMPORTANT LAYERING RULES:
- If category is "dress":
  * Shirt dress, denim dress, or t-shirt dress: Set canLayerOver=true (can wear with pants/jeans/leggings)
  * Slip dress, tank dress, or cami dress: Set canLayerOver=true and canLayerUnder=true (can layer both ways)
  * Formal dress, gown, bodycon, or cocktail dress: Set canLayerOver=false (standalone only)
  * Maxi or midi casual dress: Set canLayerOver=false, canLayerUnder=true (can add jackets/cardigans)
- If category is "outerwear" (cardigan, kimono, duster, blazer): Set layeringCategory="outer"
- If category is "tops" and item is fitted/base layer: Set layeringCategory="base"
- Provide layeringReasoning explaining why this item can/cannot be layered

PHOTO STYLE CLASSIFICATION RULES:
- "flat_lay": Item is photographed laid flat on a surface with no model or mannequin present
- "on_model": Item is worn by a person (full or partial body)
- "mannequin": Item is on a mannequin or dress form
- "hanger": Item is hanging on a hanger
- "folded": Item is folded but not flat lay (e.g., stacked display)
- "detail_closeup": Tight crop focusing on fabric details or small portion of the item
- "unknown": Any other scenario or when you are uncertain
- Make your best determination and set photoStyleConfidence accordingly
- For a screenshot, classify photoStyle from the product photo inside the page, not from the page itself

SCREENSHOT RULES:
- isScreenshot=true only when the image is a screenshot of a phone or computer screen showing a store app or website: a status bar, navigation bars, buttons, prices, or page text around the product photo
- isScreenshot=false for normal photos, including product photos that merely have a plain or studio background
- When isScreenshot=true, productPhotoBox is the bounding box of the main product photo only (exclude status bars, navigation, buttons, text, thumbnails, and colour swatches), as [ymin, xmin, ymax, xmax] on a 0-1000 scale
- When isScreenshot=true, visibleProductName is the product title exactly as printed on the page; omit it when no title is readable
- When isScreenshot=false, omit productPhotoBox and visibleProductName
- In a screenshot of a store page, the brand name printed as the product's brand or seller heading counts as brandEvidence="printed_text"

PRODUCT IDENTITY RULES:
- subCategory must identify the garment specifically (for example "denim trucker jacket", not "fashion item" or "outerwear")
- description must be one factual 12-35 word sentence covering the visible color, garment type, material or texture, fit, and distinguishing construction details
- Never use generic descriptions such as "a fashionable item" or "an item from your wardrobe"
- Only return a brand when exact brand text is visibly readable on a label, logo, or print
- Never infer a brand from design, aesthetic, color, or similarity to a known product
- When no exact brand is readable, return brandHints=[], brandConfidence=0, and brandEvidence="none"

Be specific and accurate about dress types and layering. If you're unsure about something, indicate lower confidence or omit the field.`,

  OUTFIT_ANALYSIS: `Analyze this complete outfit. Identify all visible fashion items and evaluate the overall styling. Return JSON:
{
  "items": [array of individual item analyses using the fashion item format],
  "styleCoherence": 0.0-1.0 (how well the items work together),
  "colorHarmony": 0.0-1.0 (color coordination quality),
  "overallDescription": "description of the complete look",
  "improvements": ["suggestions for improvement"],
  "missingPieces": [
    {
      "category": "what's missing",
      "reasoning": "why it would enhance the outfit",
      "recommendedColors": ["colors that would work"],
      "stylingTips": ["how to style it"]
    }
  ]
}`,

  COMPLEMENTARY_SEARCH: `Based on this fashion item, suggest 3-5 complementary pieces that would create a complete, stylish outfit. Return JSON:
[
  {
    "category": "fashion category",
    "searchQuery": "optimized search query for finding this item",
    "recommendedColors": ["specific color suggestions"],
    "reasoning": "why this complements the original item",
    "stylingTips": ["how to style together"],
    "priority": 1-5 (importance),
    "suggestedAttributes": {
      "materials": ["fabric suggestions"],
      "patterns": ["pattern suggestions"],
      "styles": ["style suggestions"]
    }
  }
]

Consider color theory, style matching, and current fashion trends. Be specific with search queries.`,
};

/** Exported for tests. */
export const FASHION_ITEM_PROMPT = PROMPTS.FASHION_ITEM;

export const FASHION_ITEM_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    category: {
      type: 'string',
      enum: ['tops', 'bottoms', 'shoes', 'accessories', 'outerwear', 'dress', 'activewear', 'swimwear', 'loungewear', 'undergarments', 'unknown'],
    },
    subCategory: { type: 'string' },
    photoStyle: {
      type: 'string',
      enum: ['flat_lay', 'on_model', 'mannequin', 'hanger', 'folded', 'detail_closeup', 'unknown'],
    },
    photoStyleConfidence: { type: 'number', minimum: 0, maximum: 1 },
    isScreenshot: { type: 'boolean' },
    productPhotoBox: { type: 'array', items: { type: 'number' } },
    visibleProductName: { type: 'string' },
    dressType: {
      type: 'string',
      enum: ['maxi', 'midi', 'mini', 'shirt-dress', 'wrap', 'bodycon', 'a-line', 'slip', 'tank-dress', 'sundress', 'formal', 'casual', 'not-applicable'],
    },
    colors: {
      type: 'object',
      properties: {
        primary: { type: 'string' },
        secondary: { type: 'string' },
        accents: { type: 'array', items: { type: 'string' } },
        colorFamily: { type: 'string', enum: ['warm', 'cool', 'neutral'] },
      },
      required: ['primary'],
    },
    styles: { type: 'array', items: { type: 'string', enum: VISION_STYLE_IDS } },
    materials: { type: 'array', items: { type: 'string' } },
    patterns: { type: 'array', items: { type: 'string' } },
    occasions: { type: 'array', items: { type: 'string' } },
    description: { type: 'string' },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    brandHints: { type: 'array', items: { type: 'string' } },
    brandConfidence: { type: 'number', minimum: 0, maximum: 1 },
    brandEvidence: {
      type: 'string',
      enum: ['label', 'logo', 'printed_text', 'none'],
    },
    fitType: { type: 'string' },
    genderTarget: { type: 'string', enum: ['male', 'female', 'unisex', 'unknown'] },
    seasons: { type: 'array', items: { type: 'string', enum: ['spring', 'summer', 'fall', 'winter'] } },
    layeringAttributes: {
      type: 'object',
      properties: {
        canLayerOver: { type: 'boolean' },
        canLayerUnder: { type: 'boolean' },
        layeringCategory: { type: 'string', enum: ['base', 'mid', 'outer', 'standalone'] },
        layeringReasoning: { type: 'string' },
      },
    },
    stylist: STYLIST_VISION_SCHEMA,
  },
  required: [
    'category',
    'subCategory',
    'colors',
    'styles',
    'description',
    'confidence',
    'brandHints',
    'brandConfidence',
    'brandEvidence',
  ],
};

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  }
  return trimmed;
}

function isCompleteJson(text: string): boolean {
  try {
    JSON.parse(stripCodeFence(text));
    return true;
  } catch {
    return false;
  }
}

class VisionAnalysisService {
  private static readonly GENERATION_CONFIG = {
    temperature: VISION_CONFIG.TEMPERATURE,
    topP: 0.95,
    topK: 40,
    // gemini-3-pro-image-preview spends ~2000 tokens on hidden thinking, and
    // thinking counts against this cap. At 2048 the answer got zero or a few
    // dozen tokens ("no text" / truncated JSON). 8192 is the proxy maximum.
    maxOutputTokens: 8192,
  };

  private static readonly FASHION_ITEM_GENERATION_CONFIG = {
    ...VisionAnalysisService.GENERATION_CONFIG,
    temperature: 0.2,
    responseMimeType: 'application/json',
    responseSchema: FASHION_ITEM_RESPONSE_SCHEMA,
  };

  /** Calls Gemini through the authenticated gemini-chat proxy (the client
   *  no longer holds a Gemini API key). */
  private async generateViaProxy(
    modelName: string,
    prompt: string,
    imageParts: Array<{ inlineData: { data: string; mimeType: string } }>,
    generationConfig: Record<string, unknown> = VisionAnalysisService.GENERATION_CONFIG,
  ): Promise<string> {
    const { data, error } = await supabase.functions.invoke('gemini-chat?purpose=vision', {
      body: {
        model: modelName,
        contents: [{ role: 'user', parts: [{ text: prompt }, ...imageParts] }],
        config: generationConfig,
      },
    });
    if (error) {
      const context = (error as { context?: Response }).context;
      const status = context?.status;
      let body: unknown = null;
      if (context) {
        try {
          body = await context.json();
        } catch {
          try {
            body = { error: await context.text() };
          } catch {
            body = null;
          }
        }
      }
      throw new Error(describeVisionProxyFailure(status, body));
    }
    if (!data) {
      throw new Error('Vision request failed: empty response');
    }
    const parts: Array<{ text?: string }> = data?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map(part => part?.text ?? '').join('');
    if (!text) throw new Error('Vision model returned no text');
    if (generationConfig.responseMimeType === 'application/json' && !isCompleteJson(text)) {
      throw new Error('Vision model returned incomplete JSON');
    }
    return text;
  }

  /** Empty or cut-off output: retrying the same model rarely helps, the next model usually does. */
  private isUnusableOutputError(error: any): boolean {
    const message = error?.message || '';
    return message === 'Vision model returned no text' || message === 'Vision model returned incomplete JSON';
  }

  private isTemporaryCapacityError(error: any): boolean {
    const message = (error?.message || '').toLowerCase();

    return (
      message.includes('503')
      || message.includes('high demand')
      || message.includes('resource exhausted')
      || message.includes('temporarily unavailable')
      || message.includes('service unavailable')
      || message.includes('overloaded')
    );
  }

  private getRetryDelay(attempt: number): number {
    return VISION_CONFIG.BASE_RETRY_DELAY_MS * (2 ** attempt);
  }

  private async wait(delayMs: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  private isRequestTimeoutError(error: any): boolean {
    return (error?.message || '').toLowerCase().includes('timed out');
  }

  private getFriendlyErrorMessage(error: any, fallbackMessage: string): string {
    if (this.isTemporaryCapacityError(error)) {
      return 'Image analysis is temporarily busy right now. Please try again in a few seconds.';
    }

    if (this.isRequestTimeoutError(error)) {
      return 'Image analysis took too long. Please try again in a moment.';
    }

    return error?.message || fallbackMessage;
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    context: { analysisType: string; modelName: string; attempt: number }
  ): Promise<T> {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error(
          `Gemini vision request timed out after ${timeoutMs}ms (${context.analysisType}, ${context.modelName}, attempt ${context.attempt})`
        ));
      }, timeoutMs);
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    }
  }

  private async runPromptWithRetry(
    prompt: string,
    imagePart: { inlineData: { data: string; mimeType: string } } | Array<{ inlineData: { data: string; mimeType: string } }>,
    analysisType: string,
    generationConfig: Record<string, unknown> = VisionAnalysisService.GENERATION_CONFIG,
  ): Promise<string> {
    const modelNames = [VISION_CONFIG.MODEL, ...VISION_CONFIG.FALLBACK_MODELS];
    let lastError: any = null;

    for (let modelIndex = 0; modelIndex < modelNames.length; modelIndex += 1) {
      const modelName = modelNames[modelIndex];
      const isLastModel = modelIndex === modelNames.length - 1;

      for (let attempt = 0; attempt <= VISION_CONFIG.MAX_RETRIES; attempt += 1) {
        try {
          logger.info('Calling Gemini model', {
            analysisType,
            model: modelName,
            attempt: attempt + 1,
          }, 'vision');

          const text: string = await this.withTimeout(
            this.generateViaProxy(
              modelName,
              prompt,
              Array.isArray(imagePart) ? imagePart : [imagePart],
              generationConfig,
            ),
            VISION_CONFIG.TIMEOUT_MS,
            { analysisType, modelName, attempt: attempt + 1 },
          );

          if (modelName !== VISION_CONFIG.MODEL) {
            logger.warn('Gemini fallback model used', {
              analysisType,
              model: modelName,
            }, 'vision');
          }

          return text;
        } catch (error: any) {
          lastError = error;
          if (this.isUnusableOutputError(error) && !isLastModel) {
            logger.warn('Gemini model returned unusable output, switching model', {
              analysisType,
              failedModel: modelName,
              nextModel: modelNames[modelIndex + 1],
              reason: error.message,
            }, 'vision');
            break;
          }
          const requestTimeoutError = this.isRequestTimeoutError(error);
          const temporaryCapacityError = this.isTemporaryCapacityError(error) || requestTimeoutError;
          const canRetry = attempt < VISION_CONFIG.MAX_RETRIES && !requestTimeoutError;

          if (!temporaryCapacityError) {
            throw error;
          }

          if (canRetry) {
            const delayMs = this.getRetryDelay(attempt);
            logger.warn('Gemini model at capacity, retrying', {
              analysisType,
              model: modelName,
              attempt: attempt + 1,
              delayMs,
            }, 'vision');
            await this.wait(delayMs);
            continue;
          }

          if (!isLastModel) {
            logger.warn('Switching to fallback Gemini model', {
              analysisType,
              failedModel: modelName,
              nextModel: modelNames[modelIndex + 1],
            }, 'vision');
            break;
          }

          throw error;
        }
      }
    }

    throw lastError || new Error('Gemini did not return a response');
  }

  /**
   * Convert image URI to base64 data for Gemini
   * React Native compatible implementation
   *
   * Local (file:// or content://) images are downscaled first: the gemini-chat
   * proxy caps request bodies at 8MB, and raw camera photos base64-encode well
   * past that. Remote http(s) product images are small and pass through as-is.
   */
  private async imageToBase64(imageUri: string): Promise<{ data: string; mimeType: string }> {
    if (/^(file|content):\/\//.test(imageUri)) {
      try {
        // Resizing by width preserves aspect ratio without needing to read
        // the source dimensions first; 1536px is plenty for vision analysis.
        const manipulated = await manipulateAsync(
          imageUri,
          [{ resize: { width: 1536 } }],
          { compress: 0.8, format: SaveFormat.JPEG, base64: true },
        );
        if (manipulated.base64) {
          return { data: manipulated.base64, mimeType: 'image/jpeg' };
        }
      } catch (error) {
        // A manipulator failure must never break vision; fall back to the
        // original full-size read below.
        logger.warn('Image downscale failed; using original image', { error }, 'vision');
      }
    }

    try {
      return await fetchImageAsInlineData(imageUri);
    } catch (error) {
      logger.error('Error converting image to base64', error, 'vision');
      throw error;
    }
  }

  /**
   * Parse AI response and validate structure
   */
  private parseAIResponse<T>(responseText: string, context: string): T {
    try {
      const parsed = JSON.parse(stripCodeFence(responseText));
      logger.info(`Successfully parsed ${context} response`, { hasData: !!parsed }, 'vision');
      return parsed as T;
    } catch (error) {
      logger.error(`Failed to parse ${context} response`, { error, responseText: responseText.substring(0, 500) }, 'vision');
      throw new Error(`Invalid JSON response from Gemini for ${context}`);
    }
  }

  /**
   * Analyze a single fashion item from an image
   */
  async analyzeFashionItem(imageUri: string): Promise<VisionAnalysisResponse> {
    const startTime = Date.now();

    try {
      logger.info('Starting fashion item analysis', { imageUri: imageUri.substring(0, 100) }, 'vision');

      // Convert image to base64
      const { data: base64Data, mimeType } = await this.imageToBase64(imageUri);

      // Prepare image data for Gemini
      const imagePart = {
        inlineData: {
          data: base64Data,
          mimeType,
        },
      };

      const text = await this.runPromptWithRetry(
        PROMPTS.FASHION_ITEM,
        imagePart,
        'fashion item',
        VisionAnalysisService.FASHION_ITEM_GENERATION_CONFIG,
      );

      logger.info('Received Gemini response', {
        textLength: text.length,
        preview: text.substring(0, 200)
      }, 'vision');

      // Parse and validate response
      const analysisResult = this.parseAIResponse<VisionAnalysisResult>(text, 'fashion item');

      // Validate required fields
      if (
        !analysisResult.category
        || !analysisResult.subCategory?.trim()
        || !analysisResult.description?.trim()
      ) {
        throw new Error('Invalid analysis result: missing required fields');
      }

      const processingTime = Date.now() - startTime;
      logger.info('Fashion item analysis complete', {
        category: analysisResult.category,
        confidence: analysisResult.confidence,
        processingTime
      }, 'vision');

      return {
        success: true,
        result: analysisResult,
        processingTime,
      };

    } catch (error: any) {
      const processingTime = Date.now() - startTime;
      logger.error('Fashion item analysis failed', error, 'vision');

      return {
        success: false,
        error: {
          type: this.categorizeError(error),
          message: this.getFriendlyErrorMessage(error, 'Failed to analyze fashion item'),
          details: error,
        },
        processingTime,
      };
    }
  }

  /**
   * Analyze complete outfit from image
   */
  async analyzeOutfit(imageUri: string): Promise<{ success: boolean; result?: OutfitAnalysis; error?: any }> {
    try {
      logger.info('Starting outfit analysis', { imageUri: imageUri.substring(0, 100) }, 'vision');

      const { data: base64Data, mimeType } = await this.imageToBase64(imageUri);

      const imagePart = {
        inlineData: {
          data: base64Data,
          mimeType,
        },
      };

      const text = await this.runPromptWithRetry(PROMPTS.OUTFIT_ANALYSIS, imagePart, 'outfit');

      const outfitAnalysis = this.parseAIResponse<OutfitAnalysis>(text, 'outfit');

      logger.info('Outfit analysis complete', {
        itemCount: outfitAnalysis.items?.length,
        styleCoherence: outfitAnalysis.styleCoherence
      }, 'vision');

      return {
        success: true,
        result: outfitAnalysis,
      };

    } catch (error) {
      logger.error('Outfit analysis failed', error, 'vision');
      return {
        success: false,
        error: {
          type: this.categorizeError(error),
          message: error.message || 'Failed to analyze outfit',
          details: error,
        },
      };
    }
  }

  async reviewOutfitItems(items: OutfitItem[], contextText: string): Promise<VisionReviewResult> {
    const imageItems = items.filter(item => Boolean(item.image)).slice(0, 5);
    if (imageItems.length < 2) {
      return {
        accepted: true,
        score: 0.5,
        issues: ['metadata_only_review'],
        rationale: 'Built from the available wardrobe pieces for this day.',
      };
    }

    try {
      const imageParts = await Promise.all(imageItems.map(async item => {
        const converted = await this.imageToBase64(item.image!);
        return { inlineData: converted };
      }));
      const itemOrder = imageItems.map((item, index) => `${index + 1}: ${item.category || 'garment'}`).join(', ');
      const prompt = `Review these garment images as one proposed outfit. Image order: ${itemOrder}.
Daily context: ${contextText || 'No extra context'}.

Evaluate visual compatibility, proportions, color harmony, dress-code suitability, and practical layering. Do not add, remove, or recategorize items. Return JSON only:
{
  "accepted": true,
  "score": 0.0,
  "issues": ["use category_mismatch, gender_mismatch, footwear_formality_mismatch, silhouette_mismatch, occasion_mismatch, layering_mismatch, or color_harmony_mismatch when applicable"],
  "rationale": "one concise explanation written for the user"
}`;
      const text = await this.runPromptWithRetry(prompt, imageParts, 'weekly outfit review');
      const parsed = this.parseAIResponse<VisionReviewResult>(text, 'weekly outfit review');
      return normalizeOutfitVisionReview(parsed);
    } catch (error) {
      logger.warn('Weekly outfit image review unavailable; using metadata fallback', {
        itemCount: imageItems.length,
      }, 'vision');
      return {
        accepted: true,
        score: 0.5,
        issues: ['vision_review_unavailable'],
        rationale: 'Built from the available wardrobe pieces for this day.',
      };
    }
  }

  /**
   * Compare several replacement candidates against one outfit in a single
   * multimodal request. This keeps visual matching accurate without making a
   * separate AI request for every shopping result.
   */
  async rankCandidateItemsForOutfit(
    baseItems: OutfitItem[],
    candidates: OutfitCandidateVisionInput[],
    contextText: string,
  ): Promise<OutfitCandidateVisionRanking> {
    const baseWithImages = baseItems.filter(item => Boolean(item.image)).slice(0, 3);
    const candidatesWithImages = candidates.filter(candidate => Boolean(candidate.image)).slice(0, 6);
    if (!baseWithImages.length || !candidatesWithImages.length) {
      return { available: false, rankings: [] };
    }

    try {
      const preparedBase = (await Promise.all(baseWithImages.map(async item => {
        try {
          return { item, image: { inlineData: await this.imageToBase64(item.image!) } };
        } catch {
          return null;
        }
      }))).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
      const preparedCandidates = (await Promise.all(candidatesWithImages.map(async candidate => {
        try {
          return { candidate, image: { inlineData: await this.imageToBase64(candidate.image!) } };
        } catch {
          return null;
        }
      }))).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
      if (!preparedBase.length || !preparedCandidates.length) {
        return { available: false, rankings: [] };
      }
      const itemOrder = [
        ...preparedBase.map((entry, index) => `image ${index + 1}: BASE ${entry.item.category || 'garment'} ${entry.item.name}`),
        ...preparedCandidates.map((entry, index) => `image ${preparedBase.length + index + 1}: CANDIDATE id=${entry.candidate.id} ${entry.candidate.category || 'garment'} ${entry.candidate.name}`),
      ].join('\n');
      const prompt = `Rank each candidate as a replacement/addition for the SAME base outfit.
${itemOrder}
Context: ${contextText || 'No extra context'}.

Judge the actual images. A candidate must match the requested category, gender presentation, formality, silhouette, color harmony, occasion, and practical styling. Reject athletic or comfort shoes for a dressy look even when the title is vague. Do not compare candidates to one another; evaluate how each works with the base outfit. Return JSON only:
{
  "rankings": [
    {
      "id": "exact candidate id",
      "accepted": true,
      "score": 0.0,
      "issues": ["short_issue_code"],
      "rationale": "one short reason"
    }
  ]
}`;
      const imageParts = [
        ...preparedBase.map(entry => entry.image),
        ...preparedCandidates.map(entry => entry.image),
      ];
      const text = await this.runPromptWithRetry(prompt, imageParts, 'planner candidate ranking');
      const parsed = this.parseAIResponse<unknown>(text, 'planner candidate ranking');
      const rankings = normalizeCandidateVisionScores(
        parsed,
        preparedCandidates.map(entry => entry.candidate.id),
      );
      return { available: rankings.length > 0, rankings };
    } catch (error) {
      logger.warn('Planner candidate visual ranking unavailable; using conservative metadata ranking', {
        candidateCount: candidatesWithImages.length,
      }, 'vision');
      return { available: false, rankings: [] };
    }
  }

  /**
   * Generate complementary fashion suggestions
   */
  async getComplementarySuggestions(imageUri: string): Promise<ComplementarySuggestion[]> {
    try {
      logger.info('Generating complementary suggestions', { imageUri: imageUri.substring(0, 100) }, 'vision');

      const { data: base64Data, mimeType } = await this.imageToBase64(imageUri);

      const imagePart = {
        inlineData: {
          data: base64Data,
          mimeType,
        },
      };

      const text = await this.runPromptWithRetry(PROMPTS.COMPLEMENTARY_SEARCH, imagePart, 'complementary');

      const suggestions = this.parseAIResponse<ComplementarySuggestion[]>(text, 'complementary suggestions');

      logger.info('Complementary suggestions generated', { count: suggestions.length }, 'vision');

      return suggestions;

    } catch (error) {
      logger.error('Failed to generate complementary suggestions', error, 'vision');
      return [];
    }
  }

  /**
   * Batch analyze multiple images
   */
  async batchAnalyze(request: BatchVisionAnalysisRequest): Promise<BatchVisionAnalysisResponse> {
    logger.info('Starting batch analysis', { itemCount: request.items.length }, 'vision');

    const results = await Promise.all(
      request.items.map(async (item) => {
        try {
          const response = await this.analyzeFashionItem(item.imageUri);
          return {
            id: item.id,
            analysis: response.result,
            error: response.error ? {
              type: response.error.type,
              message: response.error.message,
            } : undefined,
          };
        } catch (error: any) {
          return {
            id: item.id,
            error: {
              type: 'unknown_error' as VisionAnalysisError,
              message: error.message || 'Analysis failed',
            },
          };
        }
      })
    );

    const successCount = results.filter(r => r.analysis).length;
    const failureCount = results.filter(r => r.error).length;

    logger.info('Batch analysis complete', { successCount, failureCount }, 'vision');

    return {
      results,
      successCount,
      failureCount,
    };
  }

  /**
   * Categorize errors for better error handling
   */
  private categorizeError(error: any): VisionAnalysisError {
    const message = error.message?.toLowerCase() || '';

    if (message.includes('network') || message.includes('fetch')) {
      return 'network_error';
    }
    if (message.includes('image') || message.includes('invalid')) {
      return 'invalid_image';
    }
    if (
      message.includes('rate limit')
      || message.includes('quota')
      || message.includes('resource exhausted')
      || message.includes('high demand')
      || message.includes('503')
      || message.includes('temporarily unavailable')
    ) {
      return 'rate_limit';
    }
    if (message.includes('api') || message.includes('key')) {
      return 'api_error';
    }
    if (message.includes('fashion') || message.includes('detect')) {
      return 'no_fashion_detected';
    }

    return 'unknown_error';
  }

  /**
   * Health check for vision service
   */
  async healthCheck(): Promise<boolean> {
    try {
      // Vision now runs through the authenticated gemini-chat proxy, so the
      // service is healthy when a signed-in Supabase session is available.
      const { data, error } = await supabase.auth.getSession();
      return !error && !!data.session;
    } catch {
      return false;
    }
  }
}

// Export singleton instance
export const visionAnalysisService = new VisionAnalysisService();
export default visionAnalysisService;
