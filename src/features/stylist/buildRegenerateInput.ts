/**
 * Builds the engine input for "Try another look" on one day of a weekly plan
 * message: every other day of the message is preserved, and the current
 * outfit's core signature is excluded so the engine returns a different look.
 */
import type { PlannedOutfit } from '../planner/types';
import { CORE_CATEGORIES } from './engine/engineItem';
import type { PlanWeekInput } from './engine/planWeek';

/** Sorted core wardrobe ids joined by '|', or null when the outfit has no core items. */
function coreSignature(outfit: PlannedOutfit | undefined): string | null {
  const ids = (outfit?.items ?? [])
    .filter(i => i.category && CORE_CATEGORIES.has(i.category))
    .map(i => i.wardrobeItemId ?? i.id);
  return ids.length ? [...ids].sort().join('|') : null;
}

export function buildRegenerateInput(args: {
  date: string;
  outfits: Record<string, PlannedOutfit>;
  base: Omit<PlanWeekInput, 'preservedOutfits' | 'dates'>;
}): PlanWeekInput & { date: string; excludeSignatures: string[] } {
  const { date, outfits, base } = args;
  const dates = Object.keys(outfits).sort();
  const preservedOutfits = Object.fromEntries(
    dates.filter(d => d !== date).map(d => [d, outfits[d]]),
  );
  const signature = coreSignature(outfits[date]);
  return {
    ...base,
    dates,
    preservedOutfits,
    date,
    excludeSignatures: signature ? [signature] : [],
  };
}
