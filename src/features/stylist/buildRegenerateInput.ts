/**
 * Builds the engine input for "Try another look" on one day of a weekly plan
 * message: every other day of the message is preserved, and the current
 * outfit's core signature is excluded so the engine returns a different look.
 */
import type { PlannedOutfit } from '../planner/types';
import { outfitCoreSignature, type PlanWeekInput } from './engine/planWeek';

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
  const current = outfits[date];
  const signature = current ? outfitCoreSignature(current) : null;
  return {
    ...base,
    dates,
    preservedOutfits,
    date,
    excludeSignatures: signature ? [signature] : [],
  };
}
