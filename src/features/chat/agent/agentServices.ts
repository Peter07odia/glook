/**
 * Adapts the app's existing services to the loaders and tool context the Gem
 * agent hook needs. The wardrobe, planner days, forecast, gender and stylist
 * prefs all come from one `loadPlannerBase` call per turn (the same loader the
 * weekly planner uses), so the agent sees exactly what the planner sees.
 */
import type { SearchResult } from '../../../services/search/GoogleSearchService';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { PlannedDay } from '../../planner/types';
import type { loadPlannerBase } from '../../stylist/loadPlannerBase';
import type { GemAgentProfile } from './useGemAgentTurn';
import type { ToolContext } from './types';

type LoadedBase = Awaited<ReturnType<typeof loadPlannerBase>>;

export interface GemAgentServiceInput {
  /** `loadPlannerBase(userId, profile)` bound by the screen. */
  loadBase: () => Promise<LoadedBase>;
  /** Memory formatted for the prompt, or null. */
  loadMemory: () => Promise<string | null>;
  /** Product search; null or a throw means no results. */
  search: (query: string, limit: number) => Promise<SearchResult[] | null>;
  profileSummary: () => string;
  /** Used only until the first base load reports the gender. */
  profileGender: () => 'male' | 'female' | null;
}

export interface GemAgentServices {
  loadWardrobe: () => Promise<SavedWardrobeItem[]>;
  loadMemory: () => Promise<string | null>;
  loadPlannerDays: () => Promise<Record<string, PlannedDay>>;
  getProfile: () => GemAgentProfile;
  searchProducts: ToolContext['searchProducts'];
  getForecast: ToolContext['getForecast'];
}

const EMPTY_PREFS: GemAgentProfile['prefs'] = {
  preferredStyles: [],
  favoriteColors: [],
  avoidColors: [],
  recentlyWornIds: new Set<string>(),
};

export function createGemAgentServices(input: GemAgentServiceInput): GemAgentServices {
  // The hook calls loadWardrobe first, then loadPlannerDays, in the same tick:
  // loadWardrobe starts this turn's load and loadPlannerDays shares it.
  let turnBase: Promise<LoadedBase> | null = null;
  let latest: LoadedBase | null = null;

  const startLoad = () => {
    const pending = input.loadBase().then(loaded => {
      latest = loaded;
      return loaded;
    });
    turnBase = pending;
    return pending;
  };

  return {
    loadWardrobe: async () => (await startLoad()).base.wardrobeItems,
    loadPlannerDays: async () => {
      try {
        return (await (turnBase ?? startLoad())).plannerDays;
      } catch {
        return {};
      }
    },
    loadMemory: async () => {
      try {
        return await input.loadMemory();
      } catch {
        return null;
      }
    },
    getProfile: () => ({
      userGender: latest ? latest.base.userGender : input.profileGender(),
      profileSummary: input.profileSummary(),
      stylingDetails: null,
      prefs: latest?.base.prefs ?? EMPTY_PREFS,
    }),
    searchProducts: async (query, { limit }) => {
      try {
        return (await input.search(query, limit)) ?? [];
      } catch {
        return [];
      }
    },
    getForecast: async date => latest?.base.forecastByDate?.[date] ?? null,
  };
}
