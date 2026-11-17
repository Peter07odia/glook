/**
 * Engine input for the planner calendar's "Plan this day" and "Try another
 * look": the stored days from 3 days before to 3 days after the date are
 * preserved for rotation (a rolling week, so any 7-day plan from chat that
 * contains the date keeps its caps), the look on screen is excluded, and kept
 * pieces are passed on.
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

/** Days on each side of the date whose stored outfits count for rotation. */
export const ROTATION_WINDOW_DAYS = 3;

function windowOf(dateKey: string): string[] {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Array.from({ length: ROTATION_WINDOW_DAYS * 2 + 1 }, (_, i) => {
    // Calendar arithmetic at noon, so daylight-saving changes never skip a day.
    const day = new Date(y, m - 1, d + i - ROTATION_WINDOW_DAYS, 12);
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
  /** What the day is for, from the chat intake; a plain day off when absent. */
  context?: WeeklyPlanningContext;
  /** Pieces the day must be built around (the direction the user agreed to in chat). */
  mustIncludeItemIds?: string[];
}): PlanWeekInput & { date: string; excludeSignatures: string[]; mustIncludeItemIds?: string[] } {
  const { base, date, days, current, keptItemIds, context, mustIncludeItemIds } = args;
  const week = new Set(windowOf(date));
  const stored = plannableOutfits(
    Object.fromEntries(Object.entries(days).filter(([d]) => week.has(d) && d !== date).map(([d, day]) => [d, day.outfit])),
  );
  const outfits: Record<string, PlannedOutfit> = current ? { ...stored, [date]: current } : stored;
  const input = buildRegenerateInput({
    date,
    outfits,
    base: { ...base, context: context ?? PLAN_THIS_DAY_CONTEXT },
    keptItemIds,
  });
  // buildRegenerateInput takes its dates from the outfits; the target date is always one of them.
  const must = [...new Set([...(input.mustIncludeItemIds ?? []), ...(mustIncludeItemIds ?? [])])];
  return {
    ...input,
    dates: [...new Set([...input.dates, date])].sort(),
    ...(must.length ? { mustIncludeItemIds: must } : {}),
  };
}
