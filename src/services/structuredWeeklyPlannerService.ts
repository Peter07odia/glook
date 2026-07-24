import { retrieveFashionGuideRules, FASHION_GUIDE_VERSION } from './fashionGuide';
import { visionAnalysisService } from './visionAnalysisService';
import type { SavedWardrobeItem } from './searchItemToWardrobeService';
import type {
  OutfitItem,
  PlannedOutfit,
  VisionReviewResult,
  WardrobePlanningItem,
  WeekdayKey,
  WeeklyPlanDraft,
  WeeklyPlanDraftDay,
  WeeklyPlanningContext,
} from '../features/planner/types';
import {
  applyWeeklyRepetitionPolicy,
  buildWardrobePlanningCatalog,
  type StructuredDaySelection,
  validateStructuredDaySelection,
} from './structuredWeeklyPlannerModel';
import { validateOutfit } from '../features/chat/outfitValidator';
import { formatWeeklyPlanningContext } from '../features/chat/weeklyPlanningContext';

interface StructuredPlanResponse {
  days: StructuredDaySelection[];
}

type StructuredGenerator = (
  prompt: string,
  schema: Record<string, unknown>,
) => Promise<StructuredPlanResponse>;

type OutfitReviewer = (input: {
  items: OutfitItem[];
  contextText: string;
}) => Promise<VisionReviewResult>;

export interface StructuredWeeklyPlannerDependencies {
  generate?: StructuredGenerator;
  review?: OutfitReviewer;
}

export interface StructuredWeeklyPlannerInput {
  wardrobeItems: SavedWardrobeItem[];
  context: WeeklyPlanningContext;
  startDate?: Date;
  weatherByDate?: Record<string, string | null | undefined>;
  preferenceText?: string | null;
  preservedOutfits?: Record<string, PlannedOutfit>;
  /**
   * Image review is expensive because it uploads every garment again. The
   * mobile planner uses zero so it can return a useful week promptly from the
   * wardrobe metadata it already has; callers can opt into a small review
   * budget when an extra quality pass is appropriate.
   */
  visualReviewLimit?: number;
}

// These are hang safety valves, not pacing controls. With thinking disabled
// the initial plan call measures ~3-6s, but the budget must still cover the
// MAX_TOKENS doubling retry and the flash -> flash-lite fallback, each of
// which is a full second generation.
const INITIAL_PLAN_TIMEOUT_MS = 45_000;
const VISUAL_REVIEW_TIMEOUT_MS = 12_000;
const ALTERNATIVE_PLAN_TIMEOUT_MS = 18_000;

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string' },
          name: { type: 'string' },
          itemRefs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                wardrobeItemId: { type: 'string' },
                category: {
                  type: 'string',
                  enum: ['tops', 'bottoms', 'outfit_set', 'outerwear', 'dresses', 'footwear', 'accessories'],
                },
              },
              required: ['wardrobeItemId', 'category'],
            },
          },
          weatherNote: { type: 'string' },
        },
        required: ['date', 'name', 'itemRefs'],
      },
    },
  },
  required: ['days'],
};

const WEEKDAYS: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getUpcomingDates(startDate = new Date()): string[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(startDate);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + index);
    return formatDate(date);
  });
}

function getWeekday(dateKey: string): WeekdayKey {
  const [year, month, day] = dateKey.split('-').map(Number);
  return WEEKDAYS[new Date(year, month - 1, day, 12).getDay()];
}

function buildDayContext(
  context: WeeklyPlanningContext,
  dateKey: string,
  weather?: string | null,
): string {
  const weekday = getWeekday(dateKey);
  const event = context.events.find(entry => entry.days.includes(weekday));
  const travel = context.travel.find(entry => entry.days.includes(weekday));
  const workday = context.workdays?.includes(weekday);
  return [
    weather ? `Safety and weather: ${weather}` : null,
    event ? `Event requirement: ${event.type}` : null,
    travel ? `Travel or activity need: ${travel.type}` : null,
    workday && context.dressCode ? `Work dress code: ${context.dressCode}` : null,
    context.special.length ? `Personal priorities: ${context.special.join(', ')}` : null,
  ].filter(Boolean).join('; ');
}

function emptyOutfit(dateKey: string): PlannedOutfit {
  return {
    name: `${dateKey} Look`,
    items: [],
    createdAt: Date.now(),
    missingSlots: ['top', 'bottoms', 'shoes'],
    rationale: 'Add more wardrobe items to complete this day, or use Find for a missing slot.',
  };
}

export class StructuredWeeklyPlannerService {
  private readonly generate: StructuredGenerator;
  private readonly review: OutfitReviewer;

  constructor(dependencies: StructuredWeeklyPlannerDependencies = {}) {
    this.generate = dependencies.generate || (async (prompt, schema) => {
      // Inline require keeps GeminiService lazy-loaded (as the previous
      // dynamic import did) while staying runnable under jest.
      const { GeminiService } = require('./ai/base/GeminiService') as typeof import('./ai/base/GeminiService');
      const gemini = new GeminiService();
      return gemini.generateStructuredSingleTurn<StructuredPlanResponse>(
        prompt,
        schema,
        'You are Glook weekly planner. Select only exact owned wardrobe IDs supplied in the catalog. Never invent shopping suggestions.',
        6000,
        // ID selection against an explicit catalog does not benefit from
        // model thinking, and dynamic thinking costs ~20s per weekly plan
        // (measured ~23s thinking vs ~3s without on gemini-2.5-flash).
        { thinkingConfig: { thinkingBudget: 0 } },
      );
    });
    this.review = dependencies.review || (async ({ items, contextText }) => (
      visionAnalysisService.reviewOutfitItems(items, contextText)
    ));
  }

  async plan(input: StructuredWeeklyPlannerInput): Promise<WeeklyPlanDraft> {
    const dates = getUpcomingDates(input.startDate);
    const preserved = input.preservedOutfits || {};
    const preservedDates = new Set(Object.keys(preserved));
    const datesToGenerate = dates.filter(date => !preserved[date]);
    const catalog = buildWardrobePlanningCatalog(input.wardrobeItems);
    const prompt = this.buildPrompt(input, catalog, datesToGenerate);
    const response = datesToGenerate.length
      ? await this.withTimeout(
        this.generate(prompt, RESPONSE_SCHEMA),
        INITIAL_PLAN_TIMEOUT_MS,
        'Weekly plan generation',
      )
      : { days: [] };
    const expectedDates = new Set(datesToGenerate);
    const selections = new Map(
      (Array.isArray(response?.days) ? response.days : [])
        .filter(day => expectedDates.has(day.date))
        .map(day => [day.date, day]),
    );

    const generatedDays = datesToGenerate.map(date => {
      const selection = selections.get(date);
      if (!selection) return { date, outfit: emptyOutfit(date) };
      const result = validateStructuredDaySelection({ ...selection, rationale: undefined }, catalog);
      if (result.rejected.length) {
        console.warn('[WeeklyPlannerV2] rejected structured item refs', {
          date,
          rejectionCount: result.rejected.length,
          reasons: result.rejected.map(item => item.reason),
        });
      }
      return result.draft;
    });

    const combined = dates.map(date => preserved[date]
      ? { date, outfit: preserved[date] }
      : generatedDays.find(day => day.date === date) || { date, outfit: emptyOutfit(date) });
    let policyChecked = applyWeeklyRepetitionPolicy(combined, preservedDates);

    const visualReviewLimit = Math.max(0, input.visualReviewLimit ?? 2);
    let visualReviewsUsed = 0;
    for (let index = 0; index < policyChecked.length; index += 1) {
      const day = policyChecked[index];
      if (preserved[day.date]) continue;
      const validation = validateOutfit(day.outfit.items);
      if (validation.missingSlots.length || validation.duplicateSlots.length) {
        day.outfit.rationale = 'This uses the suitable items currently available. Add wardrobe pieces or tap Find to complete the missing slots.';
        continue;
      }

      if (visualReviewsUsed >= visualReviewLimit) {
        day.outfit.rationale = 'Selected from your saved wardrobe details for this day.';
        continue;
      }

      const contextText = buildDayContext(input.context, day.date, input.weatherByDate?.[day.date]);
      visualReviewsUsed += 1;
      const firstReview = await this.withTimeout(
        this.review({ items: day.outfit.items, contextText }),
        VISUAL_REVIEW_TIMEOUT_MS,
        'Outfit image review',
      );
      let selectedDay = day;
      let selectedReview = firstReview;

      if (!firstReview.accepted) {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const alternative = await this.generateAlternative(
            input,
            catalog,
            selectedDay,
            contextText,
            selectedReview,
          );
          if (!alternative) break;
          const alternativeReview = await this.review({ items: alternative.outfit.items, contextText });
          if (alternativeReview.score > selectedReview.score) {
            selectedDay = alternative;
            selectedReview = alternativeReview;
          }
          if (selectedReview.accepted) break;
        }
      }

      selectedDay.outfit.rationale = selectedReview.rationale
        || 'Selected from your wardrobe for the needs of this day.';
      policyChecked[index] = selectedDay;
    }

    policyChecked = applyWeeklyRepetitionPolicy(policyChecked, preservedDates);
    return { guideVersion: FASHION_GUIDE_VERSION, days: policyChecked };
  }

  private buildPrompt(
    input: StructuredWeeklyPlannerInput,
    catalog: WardrobePlanningItem[],
    dates: string[],
  ): string {
    const dailyRequirements = dates.map(date => {
      const weather = input.weatherByDate?.[date];
      const weekday = getWeekday(date);
      const event = input.context.events.find(entry => entry.days.includes(weekday))?.type;
      const travel = input.context.travel.find(entry => entry.days.includes(weekday))?.type;
      return {
        date,
        context: buildDayContext(input.context, date, weather),
        rules: retrieveFashionGuideRules({
          dressCode: input.context.dressCode,
          event,
          travel,
          special: input.context.special,
          weather,
        }).map(rule => ({ id: rule.id, class: rule.classification, instruction: rule.instruction })),
      };
    });
    const safeCatalog = catalog.map(item => ({
      wardrobeItemId: item.wardrobeItemId,
      name: item.name,
      category: item.category,
      brand: item.brand,
      styleMetadata: item.styleMetadata,
      hasImage: Boolean(item.image || item.flatLayImage),
    }));

    return `Plan only these dates: ${JSON.stringify(dates)}.
Context for this session:\n${formatWeeklyPlanningContext(input.context)}
Preference notes: ${input.preferenceText || 'none'}

Precedence is strict: safety/weather, event requirements, travel/activity needs, work dress code, then personal preferences.
Use owned items first and only. Return exact wardrobeItemId values from the catalog. Never invent an ID, item, or shopping suggestion. If the catalog cannot complete a day, omit the unavailable slot so the app can show an honest gap. An outfit_set is one coordinated top-and-bottom look: use it instead of a separate top, bottoms, or dress, then add footwear. Outerwear is conditional and may be paired with a dress, an outfit_set, or separate tops and bottoms when the weather, activity, or occasion calls for it. Accessories are optional.

Daily requirements: ${JSON.stringify(dailyRequirements)}
Owned wardrobe catalog: ${JSON.stringify(safeCatalog)}`;
  }

  private async generateAlternative(
    input: StructuredWeeklyPlannerInput,
    catalog: WardrobePlanningItem[],
    current: WeeklyPlanDraftDay,
    contextText: string,
    review: VisionReviewResult,
  ): Promise<WeeklyPlanDraftDay | null> {
    const currentIds = current.outfit.items.map(item => item.wardrobeItemId || item.id);
    const prompt = `The visual review rejected this outfit for ${current.date}. Correct the incompatible slot using owned items only.
Context: ${contextText}
Visual review issues: ${JSON.stringify(review.issues)}
Visual review explanation: ${review.rationale || 'The outfit did not meet the compatibility threshold.'}
Current item IDs: ${JSON.stringify(currentIds)}
Preserve compatible current items. Replace only the category implicated by the review when possible. Do not return the identical complete set.
    Catalog: ${JSON.stringify(catalog.map(item => ({ wardrobeItemId: item.wardrobeItemId, category: item.category, name: item.name, styleMetadata: item.styleMetadata })))}.`;
    try {
      const response = await this.withTimeout(
        this.generate(prompt, RESPONSE_SCHEMA),
        ALTERNATIVE_PLAN_TIMEOUT_MS,
        'Outfit correction',
      );
      const selection = response.days?.find(day => day.date === current.date) || response.days?.[0];
      if (!selection) return null;
      const result = validateStructuredDaySelection({ ...selection, date: current.date, rationale: undefined }, catalog);
      const validation = validateOutfit(result.outfit.items);
      return result.rejected.length || validation.missingSlots.length || validation.duplicateSlots.length
        ? null
        : result.draft;
    } catch {
      return null;
    }
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error(`${label} took too long. Please try again.`)), timeoutMs);
    });
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
}

export const structuredWeeklyPlannerService = new StructuredWeeklyPlannerService();
