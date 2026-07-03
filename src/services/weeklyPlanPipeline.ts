/**
 * Weekly Plan Pipeline
 * 3-step Chain-of-Thought orchestrator for high-quality weekly outfit plans.
 *
 * Step 1 (Strategy): Analyze context and plan styling approach per day
 * Step 2 (Selection): Select specific items using the strategy as guide
 * Step 3 (Self-Critique): Review and correct issues (repeats, clashes, weather)
 *
 * Falls back to single-pass generation if any step fails.
 */

import { GeminiService } from './ai/base/GeminiService';
import { isWeeklyPlanResponse, getOrderedPlanDayNames } from '../features/chat/weeklyPlanParser';

export type PipelineStage = 'strategy' | 'selection' | 'critique' | 'complete' | 'fallback';

export interface PipelineCallbacks {
  onStageChange: (stage: PipelineStage) => void;
  onSelectionChunk?: (text: string, accumulated: string) => void;
  onComplete: (finalText: string) => void;
  onError: (error: Error) => void;
}

export interface PipelineContext {
  wardrobeContext: string;
  weatherContext?: string | null;
  stylingConstraints?: string | null;
  tasteProfile?: string | null;
  userMessage: string;
  startDate?: Date;
}

const STRATEGY_SYSTEM = `You are a fashion strategist. Given wardrobe data, weather, and style constraints, plan the STRATEGY for a week of outfits. Do NOT select specific items yet — focus on the approach.

For each day, write 2-3 sentences covering:
- Formality level needed and why
- Color palette direction (considering rotation across the week)
- Weather-appropriate layering strategy
- How to ensure item variety across days

Be concise. This strategy will guide the item selection step.`;

const SELECTION_SYSTEM = `You are Gem, an expert fashion stylist building a COMPLETE multi-day outfit plan for the Glook app. This is a structured planning task, NOT a chat reply — a long, thorough, day-by-day response is REQUIRED and expected. Do not be brief.

OUTPUT FORMAT (strict — the app parses this):
- One block per day. Start each day with the day name followed by a colon, e.g. "Friday: ...". Cover EVERY day requested, in the exact order requested.
- Under each day, list the outfit items, each tagged: [w:Item Name] for the user's wardrobe items, [s:Item Description] for new suggestions. Plain untagged item names are NOT allowed.
- After each day's items, add one "Why it works:" line.
- Each day: exactly ONE top (or ONE dress instead of top+bottom), exactly ONE bottom, exactly ONE pair of footwear, at most ONE outerwear piece, at most ONE bag. Never two bottoms, never two bags, never mix menswear and womenswear in one outfit.

Produce the full plan for ALL requested days. Do not stop early, do not summarize, do not ask questions.`;

const CRITIQUE_SYSTEM = `You are a fashion quality reviewer. Review the weekly outfit plan below for these issues:

1. REPEATED ITEMS: Same item appearing on multiple days (some repetition is OK for versatile basics, but statement pieces should not repeat)
2. COLOR CLASHES: Days where multiple strong competing colors clash without a neutral bridge
3. WEATHER MISMATCHES: Items inappropriate for the day's weather
4. MISSING VARIETY: Too many similar silhouettes across consecutive days
5. ACCESSORY GAPS: Days missing accessories when the formality calls for them
6. BROKEN COMPOSITION: A day with two or more bottoms, two or more bags, two or more pairs of shoes, or no top/dress is broken and MUST be corrected.
7. GENDER MIXING: Menswear and womenswear items combined in one outfit MUST be corrected to a single consistent gender.

If you find issues, output the CORRECTED plan in the exact same format (with [w:...] and [s:...] tags). Include "Why it works:" lines.
If the plan looks good, respond with "APPROVED" followed by any minor suggestions on a new line.`;

export class WeeklyPlanPipeline {
  private gemini: GeminiService;

  constructor() {
    this.gemini = new GeminiService();
  }

  /**
   * Execute the 3-step pipeline.
   * Returns the final outfit plan text (either from step 3 correction or step 2 if approved).
   */
  async execute(
    context: PipelineContext,
    callbacks: PipelineCallbacks
  ): Promise<string> {
    const fullContext = this.buildFullContext(context);

    try {
      // Step 1: Strategy (~5-10s)
      callbacks.onStageChange('strategy');
      const strategy = await this.stepStrategy(fullContext, context.startDate);

      // Step 2: Selection (~10-15s) — this is the main output
      callbacks.onStageChange('selection');
      const selection = await this.stepSelection(fullContext, strategy, context.userMessage, context.startDate);

      // Validate Step 2 produced a real weekly plan (3+ days with items)
      if (!isWeeklyPlanResponse(selection)) {
        console.warn('Pipeline Step 2 did not produce a valid weekly plan, falling back');
        throw new Error('Selection step produced insufficient output');
      }

      // Step 3: Self-Critique (~5-10s) — optional quality pass
      callbacks.onStageChange('critique');
      let finalText = selection;
      try {
        const critiqued = await this.stepCritique(selection);
        // Only accept the critique if it's also a valid full plan
        if (critiqued && isWeeklyPlanResponse(critiqued)) {
          finalText = critiqued;
        }
        // Otherwise keep the original selection (critique was truncated or invalid)
      } catch {
        // Critique failed — not critical, use selection as-is
      }

      callbacks.onStageChange('complete');
      callbacks.onComplete(finalText);
      return finalText;

    } catch (error: any) {
      console.warn('Pipeline step failed, falling back to single-pass:', error?.message);
      callbacks.onStageChange('fallback');
      // Rethrow so the caller can fall back to the existing single-pass flow
      throw error;
    }
  }

  private buildFullContext(context: PipelineContext): string {
    const parts: string[] = [];
    if (context.weatherContext) parts.push(`[Weather]\n${context.weatherContext}`);
    parts.push(`[Wardrobe]\n${context.wardrobeContext}`);
    if (context.stylingConstraints) parts.push(context.stylingConstraints);
    if (context.tasteProfile) parts.push(`[User Preferences]\n${context.tasteProfile}`);
    return parts.join('\n\n');
  }

  /**
   * Step 1: Generate styling strategy per day
   */
  private async stepStrategy(fullContext: string, startDate?: Date): Promise<string> {
    const dayNames = getOrderedPlanDayNames(startDate);
    const prompt = `${fullContext}\n\nCreate a day-by-day styling strategy for the upcoming week. The plan starts on ${dayNames[0]}. Cover the 7 days in this exact order: ${dayNames.join(', ')}. Weather data is listed per day — match each day by name and ignore forecast days outside the plan. Focus on approach, not specific items.`;
    return this.gemini.generateSingleTurn(prompt, STRATEGY_SYSTEM, 800);
  }

  /**
   * Step 2: Select specific items based on strategy
   */
  private async stepSelection(fullContext: string, strategy: string, userMessage: string, startDate?: Date): Promise<string> {
    const dayNames = getOrderedPlanDayNames(startDate);
    const prompt = `${fullContext}\n\n[Styling Strategy]\n${strategy}\n\nNow select specific items for ALL 7 DAYS following this strategy. ${userMessage}\n\nThe plan starts on ${dayNames[0]}. You MUST provide outfits for all 7 days in this exact order: ${dayNames.join(', ')}. Each day MUST follow this structure: exactly ONE top (or ONE dress instead of top+bottom), exactly ONE bottom, exactly ONE pair of footwear, at most ONE outerwear piece, and at most ONE bag. Never two bags, never two bottoms, never mix menswear and womenswear in the same outfit. Use [w:Item Name] for wardrobe items and [s:Item Description] for new suggestions. Include "Why it works:" after each day.`;
    return this.gemini.generateSingleTurn(prompt, SELECTION_SYSTEM, 6000);
  }

  /**
   * Step 3: Self-critique and correct
   * Returns corrected plan if issues found, null if approved.
   */
  private async stepCritique(selectionOutput: string): Promise<string | null> {
    const prompt = `Review this weekly outfit plan:\n\n${selectionOutput}\n\nIf corrections are needed, output the COMPLETE corrected plan for ALL 7 days (not just the days with issues).`;
    const response = await this.gemini.generateSingleTurn(prompt, CRITIQUE_SYSTEM, 4000);

    // If the critique starts with APPROVED, the original plan stands
    if (response.trim().toUpperCase().startsWith('APPROVED')) {
      return null;
    }

    // Otherwise the critique contains a corrected plan
    return response;
  }
}

export const weeklyPlanPipeline = new WeeklyPlanPipeline();
