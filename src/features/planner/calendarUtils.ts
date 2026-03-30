import { plannerDateUtils } from '../../lib/store/plannerStore';

export interface CalendarDayEntry {
  date: Date | null;
  dateKey: string | null;
  isCurrentMonth: boolean;
  isToday: boolean;
  isPlaceholder: boolean;
}

const addDays = (date: Date, days: number) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

export const buildCalendarMatrix = (visibleMonth: string): CalendarDayEntry[][] => {
  const firstDay = plannerDateUtils.parseDateKey(visibleMonth);
  firstDay.setDate(1);
  const todayKey = plannerDateUtils.formatDateKey(new Date());
  const days: CalendarDayEntry[] = [];

  const startWeekday = firstDay.getDay();
  for (let i = 0; i < startWeekday; i++) {
    days.push({
      date: null,
      dateKey: `placeholder-leading-${i}`,
      isCurrentMonth: false,
      isToday: false,
      isPlaceholder: true
    });
  }

  const year = firstDay.getFullYear();
  const month = firstDay.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  for (let index = 0; index < daysInMonth; index++) {
    const current = addDays(firstDay, index);
    const dateKey = plannerDateUtils.formatDateKey(current);
    days.push({
      date: current,
      dateKey,
      isCurrentMonth: true,
      isToday: dateKey === todayKey,
      isPlaceholder: false
    });
  }

  while (days.length % 7 !== 0) {
    days.push({
      date: null,
      dateKey: `placeholder-trailing-${days.length}`,
      isCurrentMonth: false,
      isToday: false,
      isPlaceholder: true
    });
  }

  const matrix: CalendarDayEntry[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    matrix.push(days.slice(i, i + 7));
  }

  return matrix;
};
