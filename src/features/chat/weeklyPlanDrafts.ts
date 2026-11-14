/**
 * "Try another look" on a saved weekly-plan day shows an unsaved draft while
 * the planner keeps the saved outfit. These helpers keep the saved look on the
 * message so "Keep saved look" can restore it, and keep Save all from saving a
 * draft over a saved day. Pure.
 */
import type { PlannedOutfit } from '../planner/types';
import { unsavedPlannableDates } from '../stylist/engine/planWeek';
import type { WeeklyPlanData } from './types';

function withoutKey<T>(record: Record<string, T> | undefined, key: string): Record<string, T> | undefined {
  if (!record || !(key in record)) return record;
  const { [key]: _removed, ...rest } = record;
  return Object.keys(rest).length ? rest : undefined;
}

/** Puts a new look on the day as unsaved; a saved day's look is kept to restore (the first one only). */
export function replaceDayWithDraft(data: WeeklyPlanData, date: string, outfit: PlannedOutfit): WeeklyPlanData {
  const kept = data.savedOutfits?.[date] ?? (data.savedDays[date] ? data.outfits[date] : undefined);
  return {
    ...data,
    outfits: { ...data.outfits, [date]: outfit },
    savedDays: { ...data.savedDays, [date]: false },
    ...(kept ? { savedOutfits: { ...data.savedOutfits, [date]: kept } } : {}),
  };
}

/** Restores the saved look of a day showing a draft and marks it saved again. */
export function keepSavedLook(data: WeeklyPlanData, date: string): WeeklyPlanData {
  const saved = data.savedOutfits?.[date];
  if (!saved) return data;
  const savedOutfits = withoutKey(data.savedOutfits, date);
  const { savedOutfits: _old, ...rest } = data;
  return {
    ...rest,
    outfits: { ...data.outfits, [date]: saved },
    savedDays: { ...data.savedDays, [date]: true },
    ...(savedOutfits ? { savedOutfits } : {}),
  };
}

/** Marks a day saved; its draft replaced the saved look, so nothing is kept to restore. */
export function markDaySaved(data: WeeklyPlanData, date: string): WeeklyPlanData {
  const savedOutfits = withoutKey(data.savedOutfits, date);
  const { savedOutfits: _old, ...rest } = data;
  return {
    ...rest,
    savedDays: { ...data.savedDays, [date]: true },
    ...(savedOutfits ? { savedOutfits } : {}),
  };
}

/** What Save all saves: unsaved days with items, except drafts over a saved day. */
export function saveAllDates(data: WeeklyPlanData): string[] {
  return unsavedPlannableDates(data.outfits, data.savedDays).filter(date => !data.savedOutfits?.[date]);
}
