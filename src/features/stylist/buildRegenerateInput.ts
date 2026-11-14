/**
 * Builds the engine input for "Try another look" on one day of a weekly plan
 * message: every other day of the message is preserved, and the current
 * outfit's core signature is excluded so the engine returns a different look.
 * Kept pieces ("Keep this piece") still in the current outfit become
 * `mustIncludeItemIds`.
 */
import type { PlannedOutfit } from '../planner/types';
import { outfitCoreSignature, type PlanWeekInput } from './engine/planWeek';

export function buildRegenerateInput(args: {
  date: string;
  outfits: Record<string, PlannedOutfit>;
  base: Omit<PlanWeekInput, 'preservedOutfits' | 'dates'>;
  /** Wardrobe ids the user kept on this day's card. */
  keptItemIds?: string[];
}): PlanWeekInput & { date: string; excludeSignatures: string[]; mustIncludeItemIds?: string[] } {
  const { date, outfits, base } = args;
  const dates = Object.keys(outfits).sort();
  const preservedOutfits = Object.fromEntries(
    dates.filter(d => d !== date).map(d => [d, outfits[d]]),
  );
  const current = outfits[date];
  const signature = current ? outfitCoreSignature(current) : null;
  // A kept piece the user has since swapped out no longer binds the new look.
  const present = new Set((current?.items ?? []).map(i => i.wardrobeItemId ?? i.id));
  const kept = (args.keptItemIds ?? []).filter(id => present.has(id));
  return {
    ...base,
    dates,
    preservedOutfits,
    date,
    excludeSignatures: signature ? [signature] : [],
    ...(kept.length ? { mustIncludeItemIds: kept } : {}),
  };
}
