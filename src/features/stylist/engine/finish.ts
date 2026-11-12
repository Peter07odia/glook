/**
 * Finishing: adds outerwear (cold days) and at most one bag to a chosen
 * candidate, rotating both across the week when given the uses so far.
 * Pure; no runtime services.
 */
import type { DayRequirement } from '../types';
import type { Candidate } from './candidates';
import type { EngineItem, Outfit } from './engineItem';
import { activityAllowed, effectiveFormality, eligibleOuterwear } from './hardRules';
import type { StylistPrefs } from './scoring';

const meanFormality = (core: EngineItem[], req: DayRequirement): number =>
  core.length === 0 ? 3 : core.reduce((sum, i) => sum + effectiveFormality(i.attrs, req.formality), 0) / core.length;

const byId = (a: EngineItem, b: EngineItem) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export interface FinishUses {
  /** Bag uses so far this week, by item id. */
  usedBags?: ReadonlyMap<string, number>;
  /** Outerwear uses so far this week, by item id. */
  usedOuterwear?: ReadonlyMap<string, number>;
}

export function finishOutfit(
  candidate: Candidate,
  items: EngineItem[],
  req: DayRequirement,
  _prefs: StylistPrefs,
  used: FinishUses = {},
): Outfit {
  const bagUses = (i: EngineItem) => used.usedBags?.get(i.id) ?? 0;
  const outerwearUses = (i: EngineItem) => used.usedOuterwear?.get(i.id) ?? 0;
  const target = meanFormality(candidate.core, req);
  const distance = (i: EngineItem) => Math.abs(effectiveFormality(i.attrs, req.formality) - target);

  let outerwear: EngineItem | undefined;
  if (req.outerwearRequired) {
    const eligible = eligibleOuterwear(items, req);
    // Rotate only among pieces within one dressiness level; otherwise the closest wins.
    const near = eligible.filter(i => distance(i) <= 1);
    outerwear = [...(near.length ? near : eligible)].sort(
      (a, b) =>
        (near.length ? outerwearUses(a) - outerwearUses(b) : 0) ||
        distance(a) - distance(b) ||
        b.attrs.warmth - a.attrs.warmth ||
        byId(a, b),
    )[0];
  }

  // Only the bags closest in dressiness are considered (none if the closest is
  // more than a level off); rotation then picks among those.
  const bags = items.filter(i => i.isBag && activityAllowed(i, req));
  const closest = bags.length ? Math.min(...bags.map(distance)) : Infinity;
  const bag =
    closest <= 1
      ? bags.filter(i => distance(i) === closest).sort((a, b) => bagUses(a) - bagUses(b) || byId(a, b))[0]
      : undefined;

  return {
    core: candidate.core,
    footwear: candidate.footwear,
    ...(outerwear ? { outerwear } : {}),
    accessories: bag ? [bag] : [],
  };
}
