/**
 * Finishing: adds outerwear (cold days) and at most one bag to a chosen
 * candidate. Pure; no runtime services.
 */
import type { DayRequirement } from '../types';
import type { Candidate } from './candidates';
import type { EngineItem, Outfit } from './engineItem';
import { activityAllowed, eligibleOuterwear } from './hardRules';
import type { StylistPrefs } from './scoring';

const meanFormality = (core: EngineItem[]): number =>
  core.length === 0 ? 3 : core.reduce((sum, i) => sum + i.attrs.formality, 0) / core.length;

const byId = (a: EngineItem, b: EngineItem) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function finishOutfit(
  candidate: Candidate,
  items: EngineItem[],
  req: DayRequirement,
  _prefs: StylistPrefs,
): Outfit {
  const target = meanFormality(candidate.core);
  const distance = (i: EngineItem) => Math.abs(i.attrs.formality - target);

  let outerwear: EngineItem | undefined;
  if (req.outerwearRequired) {
    outerwear = [...eligibleOuterwear(items, req)].sort(
      (a, b) => distance(a) - distance(b) || b.attrs.warmth - a.attrs.warmth || byId(a, b),
    )[0];
  }

  const bag = items
    .filter(i => i.isBag && activityAllowed(i, req) && distance(i) <= 1)
    .sort((a, b) => distance(a) - distance(b) || byId(a, b))[0];

  return {
    core: candidate.core,
    footwear: candidate.footwear,
    ...(outerwear ? { outerwear } : {}),
    accessories: bag ? [bag] : [],
  };
}
