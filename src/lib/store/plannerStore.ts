import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PlannedDay, PlannedOutfit, PlannerDaySummary, WornStatus } from '../../features/planner/types';
import { normalizePlannedOutfit } from '../../features/planner/plannerSnapshot';
import { plannedOutfitService } from '../../services/plannedOutfitService';

const PLANNER_STORAGE_VERSION = 3;
const SUPPORTED_PLANNER_STORAGE_VERSIONS = new Set([2, PLANNER_STORAGE_VERSION]);
const LEGACY_PLANNER_STORAGE_KEY = 'planner-storage';
const plannerStorageKey = (userId: string) => `planner-storage:${userId}`;

interface StoredPlannerState {
  version: number;
  ownerUserId: string;
  days: Record<string, PlannedDay>;
  summaries?: Record<string, PlannerDaySummary>;
}

const parseDateKey = (value: string) => {
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr) - 1;
  const day = Number(dayStr || '1');
  return new Date(year, month, day);
};

const formatDateKey = (value: Date | string) => {
  const date = typeof value === 'string' ? parseDateKey(value) : value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatMonthKey = (value: Date | string) => formatDateKey(value);

const buildSummaries = (days: Record<string, PlannedDay>): Record<string, PlannerDaySummary> => {
  return Object.entries(days).reduce<Record<string, PlannerDaySummary>>((acc, [date, day]) => {
    const hasOutfit = !!day.outfit && day.outfit.items.length > 0;
    acc[date] = {
      date,
      status: hasOutfit ? 'planned' : 'empty',
      itemCount: day.outfit?.items.length || 0
    };
    return acc;
  }, {});
};

const normalizeDays = (days: Record<string, PlannedDay>): Record<string, PlannedDay> => {
  return Object.fromEntries(Object.entries(days).map(([date, day]) => [
    date,
    day.outfit ? { ...day, outfit: normalizePlannedOutfit(day.outfit) } : day,
  ]));
};

interface PlannerState {
  activeUserId: string | null;
  isHydrating: boolean;
  isOpen: boolean;
  selectedDate: string;
  visibleMonth: string;
  days: Record<string, PlannedDay>;
  summaries: Record<string, PlannerDaySummary>;
  setActiveUser: (userId: string | null) => Promise<void>;
  /** Re-pull cloud planned outfits and merge them (cloud wins) into the active user's calendar. */
  refreshFromCloud: () => Promise<void>;
  openPlanner: (date?: Date, options?: { fromWidget?: boolean }) => void;
  closePlanner: () => void;
  /** The day (YYYY-MM-DD) whose Daily Fit widget the user tapped to open the planner. */
  widgetFixDate: string | null;
  /** A calendar day the user asked to plan in chat (YYYY-MM-DD); chat asks what the day is for. */
  dayPlanRequest: string | null;
  /** Closes the planner and asks chat to plan this day. */
  requestDayPlan: (date: string) => void;
  clearDayPlanRequest: () => void;
  setSelectedDate: (date: string) => void;
  setVisibleMonth: (monthKey: string) => void;
  goToNextMonth: () => void;
  goToPreviousMonth: () => void;
  goToToday: () => void;
  /** Save a complete outfit to a date */
  setOutfitForDate: (date: string, outfit: PlannedOutfit) => void;
  /** Save outfits for multiple dates at once (from weekly planning) */
  setOutfitsForWeek: (outfits: Record<string, PlannedOutfit>) => void;
  clearDay: (date: string) => void;
  /** Record whether the planned outfit was worn; optimistic, reverts if the save fails. */
  setWornStatus: (date: string, status: WornStatus) => void;
}

const getDateDefaults = () => {
  const today = new Date();
  return {
    selectedDate: formatDateKey(today),
    visibleMonth: formatMonthKey(today)
  };
};

const emptyPlannerState = (activeUserId: string | null) => ({
  activeUserId,
  isHydrating: false,
  isOpen: false,
  widgetFixDate: null,
  ...getDateDefaults(),
  days: {},
  summaries: {}
});

const parseStoredPlannerState = (raw: string | null, userId: string): StoredPlannerState | null => {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredPlannerState>;
    if (!parsed.version || !SUPPORTED_PLANNER_STORAGE_VERSIONS.has(parsed.version) || parsed.ownerUserId !== userId) {
      return null;
    }

    const rawDays = parsed.days && typeof parsed.days === 'object' ? parsed.days : {};
    const days = normalizeDays(rawDays);
    const summaries = parsed.summaries && typeof parsed.summaries === 'object'
      ? parsed.summaries
      : buildSummaries(days);

    return {
      version: PLANNER_STORAGE_VERSION,
      ownerUserId: userId,
      days,
      summaries
    };
  } catch {
    return null;
  }
};

const persistPlannerState = async (
  userId: string,
  days: Record<string, PlannedDay>,
  summaries: Record<string, PlannerDaySummary>
) => {
  const payload: StoredPlannerState = {
    version: PLANNER_STORAGE_VERSION,
    ownerUserId: userId,
    days,
    summaries
  };

  try {
    await AsyncStorage.setItem(plannerStorageKey(userId), JSON.stringify(payload));
  } catch {
    // Local persistence should not block planner interactions.
  }
};

/**
 * Pulls cloud planned outfits and merges them over the supplied local days
 * (cloud wins per date), persisting the merged result for the next cold start.
 * A failed/empty cloud fetch leaves localDays untouched.
 */
const mergeCloudDays = async (
  userId: string,
  localDays: Record<string, PlannedDay>
): Promise<Record<string, PlannedDay>> => {
  const cloudDays = await plannedOutfitService.fetchPlannedOutfits(userId);
  if (!cloudDays || Object.keys(cloudDays).length === 0) {
    return localDays;
  }
  const merged = { ...localDays, ...normalizeDays(cloudDays) };
  await persistPlannerState(userId, merged, buildSummaries(merged));
  return merged;
};

export const usePlannerStore = create<PlannerState>()((set, get) => ({
  activeUserId: null,
  isHydrating: false,
  isOpen: false,
  widgetFixDate: null,
  dayPlanRequest: null,
  ...getDateDefaults(),
  days: {},
  summaries: {},
  setActiveUser: async (userId) => {
    const current = get();

    try {
      await AsyncStorage.removeItem(LEGACY_PLANNER_STORAGE_KEY);
    } catch {
      // Best-effort cleanup of the old shared key.
    }

    if (current.activeUserId === userId && !current.isHydrating) {
      return;
    }

    set({ isHydrating: true });

    try {
      if (!userId) {
        set(emptyPlannerState(null));
        return;
      }

      const stored = parseStoredPlannerState(
        await AsyncStorage.getItem(plannerStorageKey(userId)),
        userId
      );

      const localDays = stored?.days ?? {};
      const days = await mergeCloudDays(userId, localDays);

      set({
        activeUserId: userId,
        isHydrating: false,
        isOpen: false,
        ...getDateDefaults(),
        days,
        summaries: buildSummaries(days)
      });
    } catch {
      set(emptyPlannerState(userId));
    }
  },
  refreshFromCloud: async () => {
    const { activeUserId, days } = get();
    if (!activeUserId) return;

    try {
      const merged = await mergeCloudDays(activeUserId, days);
      set({ days: merged, summaries: buildSummaries(merged) });
    } catch {
      // Refresh is best-effort; keep whatever is already loaded.
    }
  },
  openPlanner: (date = new Date(), options) => {
    const dateKey = formatDateKey(date);
    const monthKey = formatMonthKey(date);
    set(state => ({
      isOpen: true,
      widgetFixDate: options?.fromWidget ? dateKey : null,
      selectedDate: dateKey,
      visibleMonth: monthKey,
      days: state.days,
      summaries: state.summaries
    }));
  },
  closePlanner: () => set({ isOpen: false, widgetFixDate: null }),
  requestDayPlan: (date: string) => set({ isOpen: false, widgetFixDate: null, dayPlanRequest: date }),
  clearDayPlanRequest: () => set({ dayPlanRequest: null }),
  setSelectedDate: (dateKey: string) => {
    set({ selectedDate: dateKey });
  },
  setVisibleMonth: (month: string) => {
    set({ visibleMonth: month });
  },
  goToNextMonth: () => {
    const { visibleMonth } = get();
    const current = parseDateKey(visibleMonth);
    current.setMonth(current.getMonth() + 1, 1);
    set({ visibleMonth: formatMonthKey(current) });
  },
  goToPreviousMonth: () => {
    const { visibleMonth } = get();
    const current = parseDateKey(visibleMonth);
    current.setMonth(current.getMonth() - 1, 1);
    set({ visibleMonth: formatMonthKey(current) });
  },
  goToToday: () => {
    const today = new Date();
    set({ selectedDate: formatDateKey(today), visibleMonth: formatMonthKey(today) });
  },
  setOutfitForDate: (dateKey, outfit) => {
    const state = get();
    if (!state.activeUserId) return;

    const nextDays = { ...state.days, [dateKey]: { date: dateKey, outfit: normalizePlannedOutfit(outfit) } };
    const nextSummaries = buildSummaries(nextDays);
    set({ days: nextDays, summaries: nextSummaries });
    void persistPlannerState(state.activeUserId, nextDays, nextSummaries);
  },
  setOutfitsForWeek: (outfits) => {
    const state = get();
    if (!state.activeUserId) return;

    const nextDays = { ...state.days };
    for (const [dateKey, outfit] of Object.entries(outfits)) {
      nextDays[dateKey] = { date: dateKey, outfit: normalizePlannedOutfit(outfit) };
    }
    const nextSummaries = buildSummaries(nextDays);
    set({ days: nextDays, summaries: nextSummaries });
    void persistPlannerState(state.activeUserId, nextDays, nextSummaries);
  },
  clearDay: (dateKey: string) => {
    const state = get();
    if (!state.activeUserId) return;

    const nextDays = { ...state.days, [dateKey]: { date: dateKey } };
    const nextSummaries = buildSummaries(nextDays);
    set({ days: nextDays, summaries: nextSummaries });
    void persistPlannerState(state.activeUserId, nextDays, nextSummaries);
  },
  setWornStatus: (dateKey, status) => {
    const state = get();
    const userId = state.activeUserId;
    const current = state.days[dateKey]?.outfit;
    if (!userId || !current) return;

    const previous = current.wornStatus;
    const applyStatus = (value: WornStatus | undefined) => {
      const day = get().days[dateKey];
      if (!day?.outfit) return;
      const nextDays = { ...get().days, [dateKey]: { ...day, outfit: { ...day.outfit, wornStatus: value } } };
      const nextSummaries = buildSummaries(nextDays);
      set({ days: nextDays, summaries: nextSummaries });
      void persistPlannerState(userId, nextDays, nextSummaries);
    };

    applyStatus(status);
    plannedOutfitService.setWornStatus({ userId, dateKey, status }).catch(error => {
      // Only revert if nothing else changed this day since the optimistic write.
      const latest = get();
      if (latest.activeUserId === userId && latest.days[dateKey]?.outfit?.wornStatus === status) {
        applyStatus(previous);
      }
      console.warn('Failed to save wear status:', error);
    });
  }
}));

export const plannerDateUtils = {
  formatDateKey,
  formatMonthKey,
  parseDateKey
};
