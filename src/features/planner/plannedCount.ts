import type { PlannerDaySummary } from './types';

/**
 * Planned days in the calendar's visible month. `visibleMonth` is any
 * YYYY-MM-DD key inside that month; summaries outside it are not counted.
 */
export function countPlannedInMonth(
  summaries: Record<string, PlannerDaySummary>,
  visibleMonth: string,
): number {
  const month = visibleMonth.slice(0, 7);
  return Object.values(summaries).filter(s => s.status === 'planned' && s.date.slice(0, 7) === month).length;
}
