import { create } from 'zustand';
import { PlannedDay, PlannerDaySummary, PlannerSlotItem, PlannerSlotKey } from '../../features/planner/types';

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

const getStatusFromSlots = (slots: PlannedDay['slots']) => {
  const filled = Object.values(slots).filter(Boolean).length;
  if (!filled) return { status: 'empty' as const, filledSlots: 0 };
  if (filled >= 3) return { status: 'ready' as const, filledSlots: filled };
  return { status: 'partial' as const, filledSlots: filled };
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
  setSlotForDate: (date: string, slot: PlannerSlotKey, value: PlannerSlotItem | null) => void;
  clearDay: (date: string) => void;
}

const ensureDay = (days: Record<string, PlannedDay>, date: string): PlannedDay => {
  if (days[date]) return days[date];
  return { date, slots: {} };
};

const buildSummaries = (days: Record<string, PlannedDay>): Record<string, PlannerDaySummary> => {
  return Object.entries(days).reduce<Record<string, PlannerDaySummary>>((acc, [date, day]) => {
    const { status, filledSlots } = getStatusFromSlots(day.slots);
    acc[date] = {
      date,
      status,
      filledSlots
    };
    return acc;
  }, {});
};

const todayKey = formatDateKey(new Date());

export const usePlannerStore = create<PlannerState>((set, get) => ({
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
    set(state => {
      const nextDays = { ...state.days };
      if (!nextDays[dateKey]) {
        nextDays[dateKey] = ensureDay(nextDays, dateKey);
      }
      return { selectedDate: dateKey, days: nextDays };
    });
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
  setSlotForDate: (dateKey, slotKey, value) => {
    set(state => {
      const nextDays = { ...state.days };
      const day = ensureDay(nextDays, dateKey);
      const nextSlots = { ...day.slots };
      if (value) {
        nextSlots[slotKey] = value;
      } else {
        delete nextSlots[slotKey];
      }
      const updatedDay: PlannedDay = {
        ...day,
        slots: nextSlots
      };
      nextDays[dateKey] = updatedDay;
      return {
        days: nextDays,
        summaries: buildSummaries(nextDays)
      };
    });
  },
  clearDay: (dateKey: string) => {
    set(state => {
      const nextDays = { ...state.days };
      nextDays[dateKey] = { date: dateKey, slots: {} };
      return {
        days: nextDays,
        summaries: buildSummaries(nextDays)
      };
    });
  }
}));

export const plannerDateUtils = {
  formatDateKey,
  formatMonthKey,
  parseDateKey
};
