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
}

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
                  enum: ['tops', 'bottoms', 'outerwear', 'dresses', 'footwear', 'accessories'],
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
      const { GeminiService } = await import('./ai/base/GeminiService');
      const gemini = new GeminiService();
      return gemini.generateStructuredSingleTurn<StructuredPlanResponse>(
        prompt,
        schema,
        'You are Glook weekly planner. Select only exact owned wardrobe IDs supplied in the catalog. Never invent shopping suggestions.',
        6000,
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
      ? await this.generate(prompt, RESPONSE_SCHEMA)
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

    for (let index = 0; index < policyChecked.length; index += 1) {
      const day = policyChecked[index];
      if (preserved[day.date]) continue;
      const validation = validateOutfit(day.outfit.items);
      if (validation.missingSlots.length || validation.duplicateSlots.length) {
        day.outfit.rationale = 'This uses the suitable items currently available. Add wardrobe pieces or tap Find to complete the missing slots.';
        continue;
      }

      const contextText = buildDayContext(input.context, day.date, input.weatherByDate?.[day.date]);
      const firstReview = await this.review({ items: day.outfit.items, contextText });
      let selectedDay = day;
      let selectedReview = firstReview;

      if (!firstReview.accepted) {
        const alternative = await this.generateAlternative(input, catalog, day, contextText);
        if (alternative) {
          const alternativeReview = await this.review({ items: alternative.outfit.items, contextText });
          if (alternativeReview.score > firstReview.score) {
            selectedDay = alternative;
            selectedReview = alternativeReview;
          }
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
Use owned items first and only. Return exact wardrobeItemId values from the catalog. Never invent an ID, item, or shopping suggestion. If the catalog cannot complete a day, omit the unavailable slot so the app can show an honest gap. Outerwear is conditional. Accessories are optional.

Daily requirements: ${JSON.stringify(dailyRequirements)}
Owned wardrobe catalog: ${JSON.stringify(safeCatalog)}`;
  }

  private async generateAlternative(
    input: StructuredWeeklyPlannerInput,
    catalog: WardrobePlanningItem[],
    current: WeeklyPlanDraftDay,
    contextText: string,
  ): Promise<WeeklyPlanDraftDay | null> {
    const currentIds = current.outfit.items.map(item => item.wardrobeItemId || item.id);
    const prompt = `The visual review rejected this outfit for ${current.date}. Select one alternative from owned items only.
Context: ${contextText}
Avoid returning the identical set: ${JSON.stringify(currentIds)}
Catalog: ${JSON.stringify(catalog.map(item => ({ wardrobeItemId: item.wardrobeItemId, category: item.category, name: item.name, styleMetadata: item.styleMetadata })))}.`;
    try {
      const response = await this.generate(prompt, RESPONSE_SCHEMA);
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
}

export const structuredWeeklyPlannerService = new StructuredWeeklyPlannerService();
