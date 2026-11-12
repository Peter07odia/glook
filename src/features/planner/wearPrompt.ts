import type { PlannedDay, PlannedOutfit } from './types';

const DAY_MS = 86_400_000;
const ASK_WINDOW_DAYS = 6;

/** Whole days from `from` to `to` for YYYY-MM-DD keys (DST-safe via UTC). */
const daysBetween = (from: string, to: string): number => {
  const parse = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  return Math.round((parse(to) - parse(from)) / DAY_MS);
};

/** True when the day has an unanswered outfit dated today or up to 6 days ago. */
export function shouldAskWear(day: PlannedDay, today: string): boolean {
  const outfit = day.outfit;
  if (!outfit || outfit.items.length === 0 || outfit.wornStatus) return false;
  const age = daysBetween(day.date, today);
  return age >= 0 && age <= ASK_WINDOW_DAYS;
}

/** Wardrobe item ids from outfits in the last `windowDays` days, excluding skipped/changed ones. */
export function recentlyWornItemIds(
  days: Record<string, PlannedDay>,
  today: string,
  windowDays = 21,
): string[] {
  const ids = new Set<string>();
  for (const [date, day] of Object.entries(days)) {
    const outfit = day.outfit;
    if (!outfit) continue;
    const age = daysBetween(date, today);
    if (age < 0 || age > windowDays) continue;
    if (outfit.wornStatus === 'skipped' || outfit.wornStatus === 'changed') continue;
    for (const item of outfit.items) ids.add(item.wardrobeItemId ?? item.id);
  }
  return [...ids];
}

/**
 * The outfit without its wear answer. Used when saving an edited or newly
 * approved outfit with resetWear, so the local copy matches the cloud row.
 */
export function withoutWearAnswer(outfit: PlannedOutfit): PlannedOutfit {
  const { wornStatus: _cleared, ...rest } = outfit;
  return rest;
}
