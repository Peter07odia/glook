/**
 * Finishing: the outerwear and bag options candidates are assembled from, and
 * gap filling for a chosen candidate (outerwear on cold days, at most one bag),
 * rotating both across the week when given the uses so far.
 * Pure; no runtime services.
 */
import type { DayRequirement } from '../types';
import type { Candidate } from './candidates';
import { coreHasOwnOuterwear, inBand, type EngineItem, type Outfit } from './engineItem';
import { activityAllowed, effectiveFormality, eligibleOuterwear, formalityOverlaps } from './hardRules';
import { scoreOutfit, type StylistPrefs } from './scoring';
import { OUTERWEAR_WEEKLY_MAX } from './weekAssign';

const meanFormality = (core: EngineItem[], req: DayRequirement): number =>
  core.length === 0 ? 3 : core.reduce((sum, i) => sum + effectiveFormality(i.attrs, req.formality), 0) / core.length;

const byId = (a: EngineItem, b: EngineItem) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Dressiness distance from an item to the core's mean worn level. */
const distanceFrom = (core: EngineItem[], req: DayRequirement) => {
  const target = meanFormality(core, req);
  return (i: EngineItem) => Math.abs(effectiveFormality(i.attrs, req.formality) - target);
};

/**
 * Bags a core may carry: only those closest in dressiness (none if the closest
 * is more than a level off), suited to the day's activity. Sorted by id.
 */
export function closestBags(core: EngineItem[], items: EngineItem[], req: DayRequirement): EngineItem[] {
  const distance = distanceFrom(core, req);
  const bags = items.filter(i => i.isBag && activityAllowed(i, req));
  const closest = bags.length ? Math.min(...bags.map(distance)) : Infinity;
  return closest <= 1 ? bags.filter(i => distance(i) === closest).sort(byId) : [];
}

/**
 * Outer layers a core may wear: eligible outerwear within one dressiness level
 * of the core (the closest ones when none is that near). On a day that needs no
 * outerwear, only layers whose warmth suits the day's band.
 */
export function outerwearOptions(core: EngineItem[], items: EngineItem[], req: DayRequirement): EngineItem[] {
  // A set that brings its own jacket takes no other layer.
  if (coreHasOwnOuterwear(core)) return [];
  const distance = distanceFrom(core, req);
  const eligible = req.outerwearRequired
    ? eligibleOuterwear(items, req)
    : items.filter(
        i =>
          i.category === 'outerwear' &&
          inBand(i.attrs.warmth, req.warmth) &&
          formalityOverlaps(i.attrs, [req.formality[0] - 1, req.formality[1] + 1]) &&
          activityAllowed(i, req),
      );
  const near = eligible.filter(i => distance(i) <= 1);
  if (near.length) return [...near].sort(byId);
  if (!req.outerwearRequired || eligible.length === 0) return [];
  const closest = Math.min(...eligible.map(distance));
  return eligible.filter(i => distance(i) === closest).sort(byId);
}

export interface FinishUses {
  /** Bag uses so far this week, by item id. */
  usedBags?: ReadonlyMap<string, number>;
  /** Outerwear uses so far this week, by item id. */
  usedOuterwear?: ReadonlyMap<string, number>;
}

/**
 * Completes a chosen candidate. Candidates already carry the outerwear and bag
 * they were scored with; this only fills a slot the candidate left empty.
 */
/** Per prior use this week, so offered layers rotate like worn ones. */
const OPTIONAL_LAYER_REPEAT_PENALTY = 6;

export function finishOutfit(
  candidate: Candidate,
  items: EngineItem[],
  req: DayRequirement,
  prefs: StylistPrefs,
  used: FinishUses = {},
  opts: { offerOptionalLayer?: boolean } = {},
): Outfit {
  const bagUses = (i: EngineItem) => used.usedBags?.get(i.id) ?? 0;
  const outerwearUses = (i: EngineItem) => used.usedOuterwear?.get(i.id) ?? 0;
  const distance = distanceFrom(candidate.core, req);

  let outerwear: EngineItem | undefined = candidate.outerwear;
  if (!outerwear && req.outerwearRequired && !coreHasOwnOuterwear(candidate.core)) {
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

  // Rotation picks among the closest bags.
  const bag = candidate.bag ?? [...closestBags(candidate.core, items, req)].sort((a, b) => bagUses(a) - bagUses(b) || byId(a, b))[0];

  const finished: Outfit = {
    core: candidate.core,
    footwear: candidate.footwear,
    ...(outerwear ? { outerwear } : {}),
    accessories: bag ? [bag] : [],
  };

  // A day that needs no outerwear wears none; the best-scoring owned layer is
  // offered instead, under the same weekly rotation as a worn layer.
  if (opts.offerOptionalLayer && !outerwear && !req.outerwearRequired && !coreHasOwnOuterwear(candidate.core)) {
    let best: { layer: EngineItem; score: number } | null = null;
    for (const layer of outerwearOptions(candidate.core, items, req)) {
      const uses = outerwearUses(layer);
      if (uses >= OUTERWEAR_WEEKLY_MAX) continue;
      const score = scoreOutfit({ ...finished, outerwear: layer }, req, prefs).score - OPTIONAL_LAYER_REPEAT_PENALTY * uses;
      if (!best || score > best.score || (score === best.score && byId(layer, best.layer) < 0)) best = { layer, score };
    }
    if (best) finished.optionalLayer = best.layer;
  }
  return finished;
}
