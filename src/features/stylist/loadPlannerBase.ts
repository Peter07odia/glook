/**
 * Loads what every structured planner call needs: the gender-filtered
 * wardrobe, the weekly forecast, the user's gender, stylist prefs and taste
 * text. Shared by the chat weekly plan ("Plan my weekly fits", "Try another
 * look") and the planner calendar ("Plan this day").
 */
import type { SavedWardrobeItem } from '../../services/searchItemToWardrobeService';
import type { WeeklyForecast } from '../../services/weatherService';
import { isGenderAllowed } from '../../services/wardrobeContextService';
import { buildPersonalizationProfile, type PersonalizationProfileSource } from '../../lib/personalization';
import { recentlyWornItemIds } from '../planner/wearPrompt';
import type { PlannedDay } from '../planner/types';
import { buildStylistPrefs } from './buildStylistPrefs';
import type { PlanWeekInput } from './engine/planWeek';
import { signatureStyleContext, type SignatureStyle } from '../chat/journeys/model';

const PLANNER_PREFLIGHT_TIMEOUT_MS = 12_000;

export async function withPlannerTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} took too long. Please try again.`)), PLANNER_PREFLIGHT_TIMEOUT_MS);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export type PlannerProfile = Pick<PersonalizationProfileSource, 'gender' | 'styles' | 'favoriteColors'>;

/**
 * Items matching the user's profile gender (plus unisex and genuinely unknown).
 * Legacy items with no gender field use explicit title wording as a fallback.
 */
export function filterWardrobeForProfile(
  items: SavedWardrobeItem[],
  profile: PersonalizationProfileSource | null | undefined,
): SavedWardrobeItem[] {
  const allowed = buildPersonalizationProfile(profile).allowedExternalTargets;
  if (!allowed) return items;
  return items.filter(item => isGenderAllowed(item.gender_target, allowed, item.name, item.ai_analysis?.description));
}

export interface PlannerBaseDeps {
  getWeeklyForecast: () => Promise<WeeklyForecast | null>;
  getWardrobeItems: (userId: string) => Promise<SavedWardrobeItem[]>;
  getPlannerDays: () => Record<string, PlannedDay>;
  getTasteProfile: () => string | null;
  getSignatureStyle?: (userId: string) => Promise<SignatureStyle | null>;
  now?: () => Date;
}

/** The app's services, required lazily so the module stays light under jest. */
export const defaultPlannerBaseDeps: PlannerBaseDeps = {
  getSignatureStyle: userId => {
    const { signatureStyleService } = require('../../services/signatureStyleService') as typeof import('../../services/signatureStyleService');
    return signatureStyleService.get(userId);
  },
  getWeeklyForecast: () => {
    const { weatherService } = require('../../services/weatherService') as typeof import('../../services/weatherService');
    return weatherService.getWeeklyForecast();
  },
  getWardrobeItems: userId => {
    const { searchItemToWardrobeService } =
      require('../../services/searchItemToWardrobeService') as typeof import('../../services/searchItemToWardrobeService');
    return searchItemToWardrobeService.getWardrobeItems(userId);
  },
  getPlannerDays: () => {
    const { usePlannerStore } = require('../../lib/store/plannerStore') as typeof import('../../lib/store/plannerStore');
    return usePlannerStore.getState().days;
  },
  getTasteProfile: () => {
    const { useFeedbackStore } = require('../../lib/store/feedbackStore') as typeof import('../../lib/store/feedbackStore');
    return useFeedbackStore.getState().getTasteProfile();
  },
};

export type PlannerBase = Omit<PlanWeekInput, 'context' | 'dates' | 'preservedOutfits' | 'generate'>;

const formatDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export async function loadPlannerBase(
  userId: string,
  profile: PlannerProfile | null | undefined,
  deps: PlannerBaseDeps = defaultPlannerBaseDeps,
): Promise<{ weeklyForecast: WeeklyForecast | null; plannerDays: Record<string, PlannedDay>; base: PlannerBase }> {
  const [weeklyForecast, rawWardrobeItems, signatureStyle] = await Promise.all([
    withPlannerTimeout(deps.getWeeklyForecast(), 'Weather lookup').catch(() => null),
    withPlannerTimeout(deps.getWardrobeItems(userId), 'Wardrobe loading'),
    deps.getSignatureStyle ? withPlannerTimeout(deps.getSignatureStyle(userId), 'Style preferences').catch(() => null) : null,
  ]);
  const wardrobeItems = filterWardrobeForProfile(rawWardrobeItems, profile);
  const plannerDays = deps.getPlannerDays();
  const forecastByDate = Object.fromEntries((weeklyForecast?.days ?? []).map(day => [
    day.date,
    {
      tempHighF: day.tempHighF,
      tempLowF: day.tempLowF,
      chanceOfRain: day.chanceOfRain,
      condition: day.condition,
    },
  ]));
  const userGender: 'male' | 'female' | null =
    profile?.gender === 'male' || profile?.gender === 'female' ? profile.gender : null;
  const today = formatDateKey(deps.now?.() ?? new Date());
  return {
    weeklyForecast,
    plannerDays,
    base: {
      wardrobeItems,
      userGender,
      forecastByDate,
      prefs: buildStylistPrefs({
        styles: signatureStyle?.preferredStyles.length ? signatureStyle.preferredStyles : profile?.styles,
        favoriteColors: profile?.favoriteColors,
        recentlyWornIds: recentlyWornItemIds(plannerDays, today),
      }),
      preferenceText: [deps.getTasteProfile(), signatureStyleContext(signatureStyle)].filter(Boolean).join('\n\n') || null,
    },
  };
}
