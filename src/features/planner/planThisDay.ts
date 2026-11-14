/**
 * Engine input for the planner calendar's "Plan this day" and "Try another
 * look": the other stored days of the date's calendar week (Sunday to
 * Saturday, as the calendar shows them) are preserved for rotation, the look
 * on screen is excluded, and kept pieces are passed on.
 */
import { buildRegenerateInput } from '../stylist/buildRegenerateInput';
import { plannableOutfits, type PlanWeekInput } from '../stylist/engine/planWeek';
import type { PlannerBase } from '../stylist/loadPlannerBase';
import type { PlannedDay, PlannedOutfit, WeeklyPlanningContext } from './types';

/**
 * The calendar has no weekly answers (work days, dress code, events), so a
 * single day is planned as a regular day off, against the day's forecast.
 */
export const PLAN_THIS_DAY_CONTEXT: WeeklyPlanningContext = { events: [], travel: [], special: [] };

const DAY_MS = 24 * 60 * 60 * 1000;

function weekOf(dateKey: string): string[] {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12);
  const sunday = new Date(date.getTime() - date.getDay() * DAY_MS);
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(sunday.getTime() + i * DAY_MS);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
}

export function buildPlanThisDayInput(args: {
  base: PlannerBase;
  date: string;
  days: Record<string, PlannedDay>;
  /** The look on screen for the date (saved or an unsaved draft), excluded from the result. */
  current?: PlannedOutfit | null;
  keptItemIds?: string[];
}): PlanWeekInput & { date: string; excludeSignatures: string[]; mustIncludeItemIds?: string[] } {
  const { base, date, days, current, keptItemIds } = args;
  const week = new Set(weekOf(date));
  const stored = plannableOutfits(
    Object.fromEntries(Object.entries(days).filter(([d]) => week.has(d) && d !== date).map(([d, day]) => [d, day.outfit])),
  );
  const outfits: Record<string, PlannedOutfit> = current ? { ...stored, [date]: current } : stored;
  const input = buildRegenerateInput({
    date,
    outfits,
    base: { ...base, context: PLAN_THIS_DAY_CONTEXT },
    keptItemIds,
  });
  // buildRegenerateInput takes its dates from the outfits; the target date is always one of them.
  return { ...input, dates: [...new Set([...input.dates, date])].sort() };
}
