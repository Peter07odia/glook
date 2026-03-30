import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PlannedDay, PlannedOutfit, PlannerDaySummary } from '../../features/planner/types';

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

interface PlannerState {
  isOpen: boolean;
  selectedDate: string;
  visibleMonth: string;
  days: Record<string, PlannedDay>;
  summaries: Record<string, PlannerDaySummary>;
  openPlanner: (date?: Date) => void;
  closePlanner: () => void;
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
}

const todayKey = formatDateKey(new Date());

export const usePlannerStore = create<PlannerState>()(
  persist(
  (set, get) => ({
  isOpen: false,
  selectedDate: todayKey,
  visibleMonth: formatMonthKey(new Date()),
  days: {},
  summaries: {},
  openPlanner: (date = new Date()) => {
    const dateKey = formatDateKey(date);
    const monthKey = formatMonthKey(date);
    set(state => ({
      isOpen: true,
      selectedDate: dateKey,
      visibleMonth: monthKey,
      days: state.days,
      summaries: state.summaries
    }));
  },
  closePlanner: () => set({ isOpen: false }),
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
    set(state => {
      const nextDays = { ...state.days };
      nextDays[dateKey] = { date: dateKey, outfit };
      return {
        days: nextDays,
        summaries: buildSummaries(nextDays)
      };
    });
  },
  setOutfitsForWeek: (outfits) => {
    set(state => {
      const nextDays = { ...state.days };
      for (const [dateKey, outfit] of Object.entries(outfits)) {
        nextDays[dateKey] = { date: dateKey, outfit };
      }
      return {
        days: nextDays,
        summaries: buildSummaries(nextDays)
      };
    });
  },
  clearDay: (dateKey: string) => {
    set(state => {
      const nextDays = { ...state.days };
      nextDays[dateKey] = { date: dateKey };
      return {
        days: nextDays,
        summaries: buildSummaries(nextDays)
      };
    });
  }
}),
  {
    name: 'planner-storage',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (state) => ({
      days: state.days,
      summaries: state.summaries
    })
  }
));

export const plannerDateUtils = {
  formatDateKey,
  formatMonthKey,
  parseDateKey
};
