import type { SavedWardrobeItem } from './searchItemToWardrobeService';
import type {
  PlannedOutfit,
  WeeklyPlanDraft,
  WeeklyPlanDraftDay,
  WeeklyPlanningContext,
} from '../features/planner/types';
import { planDay, planWeek, type PlanWeekInput } from '../features/stylist/engine/planWeek';
import type { ChooserChoice, ChooserGenerate } from '../features/stylist/engine/chooser';
import type { JudgeGenerate, PhotoJudge } from '../features/stylist/engine/photoJudge';
import type { StylistPrefs } from '../features/stylist/engine/scoring';

export interface StructuredWeeklyPlannerDependencies {
  /** Text-only chooser (legacy, used by the live eval). Injecting it alone turns the photo judge off. */
  generate?: ChooserGenerate;
  /** Photo judge; null turns it off. Default: gemini-2.5-flash through gemini-chat, purpose 'planner-vision'. */
  judge?: PhotoJudge | null;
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
  /** Progress for the waiting copy: the day being chosen now. */
  onProgress?: PlanWeekInput['onProgress'];
  /** Exact dates to plan (YYYY-MM-DD); default the 7 days from startDate. */
  dates?: string[];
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

/** The judge reasons about the photos before it chooses and names the look. */
const JUDGE_THINKING_BUDGET = 1024;
/** Thinking counts against the output cap; 600 tokens stay for the answer itself. */
const JUDGE_MAX_OUTPUT_TOKENS = JUDGE_THINKING_BUDGET + 2000;
/** A thinking call over a dozen photos takes several seconds; 15s cut some off. */
const JUDGE_CALL_TIMEOUT_MS = 45_000;
const JUDGE_SYSTEM_INSTRUCTION =
  'You are Gem, the stylist inside Glook. Choose only among the lettered outfits given, judging them from their photos.';

/** The photo judge call: cheap model with thinking, small thumbnails. */
const defaultJudgeGenerate: JudgeGenerate = async (parts, schema) => {
  const { GeminiService } = require('./ai/base/GeminiService') as typeof import('./ai/base/GeminiService');
  return new GeminiService('planner-vision').generateStructuredWithParts<unknown>(
    parts,
    schema,
    JUDGE_SYSTEM_INSTRUCTION,
    JUDGE_MAX_OUTPUT_TOKENS,
    { thinkingConfig: { thinkingBudget: JUDGE_THINKING_BUDGET } },
  );
};

const defaultJudge = (): PhotoJudge => ({
  generate: defaultJudgeGenerate,
  timeoutMs: JUDGE_CALL_TIMEOUT_MS,
  loadImage: url => {
    const { thumbnailInlineData } = require('./ai/imageInlineData') as typeof import('./ai/imageInlineData');
    return thumbnailInlineData(url);
  },
});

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
  private readonly judge: PhotoJudge | null;

  constructor(dependencies: StructuredWeeklyPlannerDependencies = {}) {
    this.generate = withTimeout(dependencies.generate || defaultGenerate, CHOOSER_TIMEOUT_MS);
    this.judge =
      dependencies.judge !== undefined ? dependencies.judge : dependencies.generate ? null : defaultJudge();
  }

  async plan(input: StructuredWeeklyPlannerInput): Promise<WeeklyPlanDraft> {
    return planWeek({
      wardrobeItems: input.wardrobeItems,
      userGender: input.userGender,
      context: input.context,
      dates: input.dates?.length ? [...input.dates].sort() : getUpcomingDates(input.startDate),
      forecastByDate: input.forecastByDate,
      prefs: input.prefs,
      preferenceText: input.preferenceText,
      preservedOutfits: input.preservedOutfits,
      generate: this.generate,
      ...(this.judge ? { judge: this.judge } : {}),
      ...(input.onProgress ? { onProgress: input.onProgress } : {}),
    });
  }

  /**
   * Re-plans one day against the other (preserved) days, skipping excluded
   * signatures and keeping `mustIncludeItemIds` in the look ("Plan this day"
   * and "Try another look"). The photo judge, when on, chooses among the
   * day's validated candidates; the text chooser is never called here.
   */
  async planDay(
    input: Omit<PlanWeekInput, 'generate'> & {
      date: string;
      excludeSignatures: string[];
      mustIncludeItemIds?: string[];
    },
  ): Promise<WeeklyPlanDraftDay> {
    return planDay({ ...input, generate: undefined, ...(this.judge ? { judge: this.judge } : {}) });
  }
}

export const structuredWeeklyPlannerService = new StructuredWeeklyPlannerService();
