import type { SavedWardrobeItem } from './searchItemToWardrobeService';
import type {
  PlannedOutfit,
  WeeklyPlanDraft,
  WeeklyPlanDraftDay,
  WeeklyPlanningContext,
} from '../features/planner/types';
import { planDay, planWeek, type PlanWeekInput } from '../features/stylist/engine/planWeek';
import type { ChooserChoice, ChooserGenerate } from '../features/stylist/engine/chooser';
import type { StylistPrefs } from '../features/stylist/engine/scoring';

export interface StructuredWeeklyPlannerDependencies {
  generate?: ChooserGenerate;
}

export interface StructuredWeeklyPlannerInput {
  wardrobeItems: SavedWardrobeItem[];
  context: WeeklyPlanningContext;
  startDate?: Date;
  preferenceText?: string | null;
  preservedOutfits?: Record<string, PlannedOutfit>;
  userGender: 'male' | 'female' | null;
  forecastByDate: PlanWeekInput['forecastByDate'];
  prefs: StylistPrefs;
}

/**
 * The model only picks among validated outfits and writes their names and
 * rationale. If it is slower than this, the deterministic plan stands.
 */
const CHOOSER_TIMEOUT_MS = 18_000;
const CHOOSER_MAX_OUTPUT_TOKENS = 3000;
const CHOOSER_SYSTEM_INSTRUCTION =
  'You are Gem, the stylist inside Glook. Choose only among the numbered outfits given and explain the choice to the user.';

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

const defaultGenerate: ChooserGenerate = async (prompt, schema) => {
  // Inline require keeps GeminiService lazy-loaded while staying runnable
  // under jest.
  const { GeminiService } = require('./ai/base/GeminiService') as typeof import('./ai/base/GeminiService');
  const gemini = new GeminiService('planner');
  return gemini.generateStructuredSingleTurn<{ days: ChooserChoice[] }>(
    prompt,
    schema,
    CHOOSER_SYSTEM_INSTRUCTION,
    CHOOSER_MAX_OUTPUT_TOKENS,
    { thinkingConfig: { thinkingBudget: 1024 } },
  );
};

function withTimeout(generate: ChooserGenerate, timeoutMs: number): ChooserGenerate {
  return async (prompt, schema) => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('Outfit chooser took too long.')), timeoutMs);
    });
    try {
      return await Promise.race([generate(prompt, schema), timeout]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  };
}

export class StructuredWeeklyPlannerService {
  private readonly generate: ChooserGenerate;

  constructor(dependencies: StructuredWeeklyPlannerDependencies = {}) {
    this.generate = withTimeout(dependencies.generate || defaultGenerate, CHOOSER_TIMEOUT_MS);
  }

  async plan(input: StructuredWeeklyPlannerInput): Promise<WeeklyPlanDraft> {
    return planWeek({
      wardrobeItems: input.wardrobeItems,
      userGender: input.userGender,
      context: input.context,
      dates: getUpcomingDates(input.startDate),
      forecastByDate: input.forecastByDate,
      prefs: input.prefs,
      preferenceText: input.preferenceText,
      preservedOutfits: input.preservedOutfits,
      generate: this.generate,
    });
  }

  /**
   * Re-plans one day against the other (preserved) days, skipping excluded
   * signatures and keeping `mustIncludeItemIds` in the look. Deterministic: no
   * model call, so "Try another look" is free and instant; the rationale comes
   * from the engine's templated rationale.
   */
  async planDay(
    input: Omit<PlanWeekInput, 'generate'> & {
      date: string;
      excludeSignatures: string[];
      mustIncludeItemIds?: string[];
    },
  ): Promise<WeeklyPlanDraftDay> {
    return planDay({ ...input, generate: undefined });
  }
}

export const structuredWeeklyPlannerService = new StructuredWeeklyPlannerService();
