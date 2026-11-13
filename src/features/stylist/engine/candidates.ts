/**
 * Candidate generation: ranks eligible items per slot, builds cores
 * (top x bottom, dress, set), pairs each with its best few footwear options
 * (each its own candidate, for week-level shoe variety) and returns the top
 * outfits for one day. Outerwear is added later, so candidates carry
 * none and are not rejected for outerwear_required. Pure; no runtime services.
 */
import { STYLIST_LEVEL_LABELS } from '../../wardrobe/wardrobeItemDetails';
import type { DayRequirement } from '../types';
import { inBand, type EngineItem, type Outfit } from './engineItem';
import { formalityOverlaps, violatedRules } from './hardRules';
import { recipeOf, type RecipeId } from './recipes';
import { scoreOutfit, type StylistPrefs } from './scoring';

export interface Candidate {
  core: EngineItem[];
  footwear: EngineItem;
  score: number;
  notes: string[];
  /** Sorted core ids joined by '|'. */
  signature: string;
  /** The recipe the outfit satisfies; absent counts as 'free'. */
  recipe?: RecipeId | 'free';
}

export interface GapReason {
  slot: 'top' | 'bottoms' | 'shoes' | 'outfit';
  reason: string;
}

const DEFAULT_PER_SLOT = 12;
const DEFAULT_KEEP = 8;
/** Footwear options kept per core, so the week can rotate shoes. */
const FOOTWEAR_PER_CORE = 3;
const NON_EVERYDAY = new Set(['athletic', 'swim', 'lounge', 'sleep']);

const activityOk = (item: EngineItem, req: DayRequirement) =>
  !(req.activity === 'everyday' && NON_EVERYDAY.has(item.attrs.activity));

const passesBase = (item: EngineItem, req: DayRequirement) =>
  activityOk(item, req) && formalityOverlaps(item.attrs, req.formality);

const passesCore = (item: EngineItem, req: DayRequirement) =>
  passesBase(item, req) &&
  inBand(item.attrs.warmth, req.warmth) &&
  !(req.modest && item.attrs.coverage === 'low');

const bandLabel = ([lo, hi]: readonly [number, number]): string => {
  const labels = STYLIST_LEVEL_LABELS.formality;
  return lo === hi ? labels[lo - 1] : `${labels[lo - 1]} to ${labels[hi - 1]}`;
};

function rank(items: EngineItem[], req: DayRequirement, prefs: StylistPrefs, limit: number): EngineItem[] {
  return items
    .map(item => ({ item, score: scoreOutfit({ core: [item], footwear: null, accessories: [] }, req, prefs).score }))
    .sort((a, b) => b.score - a.score || (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0))
    .slice(0, limit)
    .map(r => r.item);
}

function coreGap(
  all: EngineItem[],
  category: EngineItem['category'],
  noun: string,
  req: DayRequirement,
): GapReason['reason'] | null {
  const ofCategory = all.filter(i => i.category === category);
  const band = bandLabel(req.formality);
  if (ofCategory.some(i => passesCore(i, req))) return null;
  const rightDressiness = ofCategory.filter(i => passesBase(i, req));
  if (rightDressiness.length > 0) {
    const tooCool = rightDressiness.some(i => i.attrs.warmth < req.warmth[0]);
    const tooWarm = rightDressiness.some(i => i.attrs.warmth > req.warmth[1]);
    if (tooCool) return `no ${noun} warm enough at ${band}`;
    if (tooWarm) return `no ${noun} light enough at ${band}`;
  }
  return `no ${noun} at ${band}`;
}

function gapsFor(all: EngineItem[], req: DayRequirement, footwearEligible: number): GapReason[] {
  const gaps: GapReason[] = [];
  const hasWhole = all.some(i => (i.category === 'dresses' || i.category === 'outfit_set') && passesCore(i, req));
  if (!hasWhole) {
    const top = coreGap(all, 'tops', 'tops', req);
    if (top) gaps.push({ slot: 'top', reason: top });
    const bottoms = coreGap(all, 'bottoms', 'bottoms', req);
    if (bottoms) gaps.push({ slot: 'bottoms', reason: bottoms });
  }
  if (footwearEligible === 0) gaps.push({ slot: 'shoes', reason: `no shoes at ${bandLabel(req.formality)}` });
  if (gaps.length === 0) gaps.push({ slot: 'outfit', reason: `nothing that pairs at ${bandLabel(req.formality)}` });
  return gaps;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Score descending, then core signature, then footwear id. */
export const compareCandidates = (a: Candidate, b: Candidate): number =>
  b.score - a.score || cmp(a.signature, b.signature) || cmp(a.footwear.id, b.footwear.id);

export function generateCandidates(
  items: EngineItem[],
  req: DayRequirement,
  prefs: StylistPrefs,
  opts: { perSlot?: number; keep?: number } = {},
): { candidates: Candidate[]; gaps: GapReason[] } {
  if (req.skip) return { candidates: [], gaps: [] };
  const perSlot = opts.perSlot ?? DEFAULT_PER_SLOT;
  const keep = opts.keep ?? DEFAULT_KEEP;

  const eligible = (category: EngineItem['category']) =>
    items.filter(i => i.category === category && passesCore(i, req));
  const tops = rank(eligible('tops'), req, prefs, perSlot);
  const bottoms = rank(eligible('bottoms'), req, prefs, perSlot);
  const dresses = rank(eligible('dresses'), req, prefs, perSlot);
  const sets = rank(eligible('outfit_set'), req, prefs, perSlot);
  const footwearAll = items.filter(i => i.category === 'footwear' && passesBase(i, req));
  const footwear = rank(footwearAll, req, prefs, perSlot);

  const cores: EngineItem[][] = [];
  for (const top of tops) for (const bottom of bottoms) cores.push([top, bottom]);
  for (const dress of dresses) cores.push([dress]);
  for (const set of sets) cores.push(tops.length > 0 ? [set, tops[0]] : [set]);

  const candidates: Candidate[] = [];
  for (const core of cores) {
    const signature = core.map(i => i.id).sort().join('|');
    const options: Candidate[] = [];
    for (const shoes of footwear) {
      const outfit: Outfit = { core, footwear: shoes, accessories: [] };
      if (violatedRules(outfit, req, { eligibleOuterwearExists: false }).length > 0) continue;
      const { score, notes } = scoreOutfit(outfit, req, prefs);
      options.push({ core, footwear: shoes, score, notes, signature, recipe: recipeOf(outfit) });
    }
    options.sort(compareCandidates);
    candidates.push(...options.slice(0, FOOTWEAR_PER_CORE));
  }

  candidates.sort(compareCandidates);
  const kept = candidates.slice(0, keep);
  return { candidates: kept, gaps: kept.length ? [] : gapsFor(items, req, footwearAll.length) };
}
