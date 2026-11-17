/**
 * Candidate generation: ranks eligible items per slot, builds cores
 * (top x bottom, dress, set) and assembles each with footwear, an outer layer
 * (required on cold days, optional when it makes a layered recipe) and up to
 * two of the closest bags, scoring the whole outfit together. Each core keeps
 * its best few shoes (each its own candidate, for week-level shoe variety).
 * Candidates are not rejected for outerwear_required: when no eligible layer
 * exists, the day honestly goes without. Pure; no runtime services.
 */
import { STYLIST_LEVEL_LABELS } from '../../wardrobe/wardrobeItemDetails';
import type { DayRequirement } from '../types';
import { inBand, setTakesNoTop, type EngineItem, type Outfit } from './engineItem';
import { closestBags, outerwearOptions } from './finish';
import { effectiveFormality, formalityOverlaps, violatedRules } from './hardRules';
import { recipeOf, type RecipeId } from './recipes';
import { scoreOutfit, type StylistPrefs } from './scoring';

export interface Candidate {
  core: EngineItem[];
  footwear: EngineItem;
  /** Outer layer the candidate was scored with. */
  outerwear?: EngineItem;
  /** Bag the candidate was scored with. */
  bag?: EngineItem;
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
/** Bag options kept per core and shoe pair. */
const BAGS_PER_OUTFIT = 2;
/** Tops tried under a set that takes one, so a coherent top can beat the top-ranked one. */
const TOPS_PER_SET = 3;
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

/** Score descending, then core signature, footwear id, bag id and outerwear id. */
export const compareCandidates = (a: Candidate, b: Candidate): number =>
  b.score - a.score ||
  cmp(a.signature, b.signature) ||
  cmp(a.footwear.id, b.footwear.id) ||
  cmp(a.bag?.id ?? '', b.bag?.id ?? '') ||
  cmp(a.outerwear?.id ?? '', b.outerwear?.id ?? '');

/** Recipes an optional outer layer can create on a day that needs none. */
const LAYER_RECIPES: ReadonlySet<string> = new Set(['statement-coat', 'long-layer-dress', 'structured-layer-denim']);

function toCandidate(outfit: Outfit, signature: string, req: DayRequirement, prefs: StylistPrefs): Candidate {
  const { score, notes } = scoreOutfit(outfit, req, prefs);
  const bag = outfit.accessories.find(a => a.isBag);
  return {
    core: outfit.core,
    footwear: outfit.footwear!,
    ...(outfit.outerwear ? { outerwear: outfit.outerwear } : {}),
    ...(bag ? { bag } : {}),
    score,
    notes,
    signature,
    recipe: recipeOf(outfit),
  };
}

/** Outer layers scored per core and shoe pair (required or optional). */
const LAYERS_PER_OUTFIT = 3;
/** Bags scored per core and shoe pair. */
const BAG_SHORTLIST = 3;

/** Cheap check: does the piece repeat a colour family, texture or metal of the outfit? */
function echoesOutfit(piece: EngineItem, outfit: Outfit): boolean {
  const pieces = [...outfit.core, ...(outfit.footwear ? [outfit.footwear] : []), ...(outfit.outerwear ? [outfit.outerwear] : [])];
  const known = (i: EngineItem) => i.attrs.colorKnown !== false;
  return pieces.some(
    i =>
      (known(piece) && known(i) && i.attrs.colorFamily === piece.attrs.colorFamily) ||
      (!!piece.attrs.texture && piece.attrs.texture !== 'other' && i.attrs.texture === piece.attrs.texture) ||
      ((piece.attrs.metal === 'gold' || piece.attrs.metal === 'silver') && i.attrs.metal === piece.attrs.metal),
  );
}

/** Up to three bags to score: those that echo the outfit first, then the rest of the closest bags. */
function bagShortlist(outfit: Outfit, bags: EngineItem[]): EngineItem[] {
  const echoing = bags.filter(b => echoesOutfit(b, outfit));
  const rest = bags.filter(b => !echoing.includes(b));
  return [...echoing, ...rest].slice(0, BAG_SHORTLIST);
}

/**
 * The outfit with its best outer layer. On a day that needs outerwear, the
 * best-scoring option; otherwise a layer only when it makes a layered recipe
 * and does not lower the score. At most three layers are scored per pair.
 */
function withOuterwear(bare: Outfit, bareScore: number, layers: EngineItem[], req: DayRequirement, prefs: StylistPrefs): Outfit {
  let best = bare;
  let bestScore = req.outerwearRequired ? -Infinity : bareScore;
  // Only layers the outfit can wear (a casual layer over dressy shoes breaks
  // the formality spread); otherwise rule-breaking layers fill the shortlist
  // and the whole outfit is dropped. Then: layers that echo the outfit first,
  // then the closest. On mild days `layers` already make a layered recipe.
  // Layer options already pass warmth, activity and the own-jacket rule, so
  // only the formality spread (outerwear counts) can newly break; the full
  // rule check still runs on every assembled candidate.
  const worn = [...bare.core, ...(bare.footwear ? [bare.footwear] : [])].map(i => effectiveFormality(i.attrs, req.formality));
  const lo = Math.min(...worn);
  const hi = Math.max(...worn);
  const keepsSpread = (l: EngineItem) => {
    const level = effectiveFormality(l.attrs, req.formality);
    return Math.max(hi, level) - Math.min(lo, level) <= 1;
  };
  const wearable = layers.filter(keepsSpread);
  const echoing = wearable.filter(l => echoesOutfit(l, bare));
  const pool = echoing.concat(wearable.filter(l => !echoing.includes(l))).slice(0, LAYERS_PER_OUTFIT);
  for (const layer of pool) {
    const layered: Outfit = { ...bare, outerwear: layer };
    const score = scoreOutfit(layered, req, prefs).score;
    // An optional layer may tie the bare look; later layers must beat the current best.
    const better = !req.outerwearRequired && best === bare ? score >= bestScore : score > bestScore;
    if (better) {
      best = layered;
      bestScore = score;
    }
  }
  return best;
}

export function generateCandidates(
  items: EngineItem[],
  req: DayRequirement,
  prefs: StylistPrefs,
  opts: {
    perSlot?: number;
    keep?: number;
    /** Whether a day that needs no outerwear may still wear a layer that makes a layered recipe. Default true. */
    optionalLayers?: boolean;
  } = {},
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
  for (const set of sets) {
    if (setTakesNoTop(set) || tops.length === 0) cores.push([set]);
    else for (const top of tops.slice(0, TOPS_PER_SET)) cores.push([set, top]);
  }

  const candidates: Candidate[] = [];
  for (const core of cores) {
    const signature = core.map(i => i.id).sort().join('|');
    const options = outerwearOptions(core, items, req);
    // Layered recipes depend on the core and the layer only, so the check runs once per core.
    const layers = req.outerwearRequired
      ? options
      : opts.optionalLayers === false
        ? []
        : options.filter(layer => LAYER_RECIPES.has(recipeOf({ core, footwear: null, outerwear: layer, accessories: [] })));
    const bags = closestBags(core, items, req);
    // Shoes ranked on the bare outfit; only the best few are dressed with a layer and bags.
    const bareOptions: Array<{ outfit: Outfit; score: number }> = [];
    for (const shoes of footwear) {
      const bare: Outfit = { core, footwear: shoes, accessories: [] };
      if (violatedRules(bare, req, { eligibleOuterwearExists: false }).length > 0) continue;
      bareOptions.push({ outfit: bare, score: scoreOutfit(bare, req, prefs).score });
    }
    bareOptions.sort((x, y) => y.score - x.score || cmp(x.outfit.footwear!.id, y.outfit.footwear!.id));
    for (const { outfit: bare, score: bareScore } of bareOptions.slice(0, FOOTWEAR_PER_CORE)) {
      const dressed = withOuterwear(bare, bareScore, layers, req, prefs);
      const shortlist = bagShortlist(dressed, bags);
      const variants = (shortlist.length ? shortlist.map(bag => ({ ...dressed, accessories: [bag] })) : [dressed])
        .map(o => ({ o, c: toCandidate(o, signature, req, prefs) }))
        .sort((x, y) => compareCandidates(x.c, y.c))
        .slice(0, BAGS_PER_OUTFIT)
        // One full hard-rule check on each assembled candidate.
        .filter(({ o }) => violatedRules(o, req, { eligibleOuterwearExists: false }).length === 0)
        .map(({ c }) => c);
      candidates.push(...variants);
    }
  }

  candidates.sort(compareCandidates);
  const kept = candidates.slice(0, keep);
  return { candidates: kept, gaps: kept.length ? [] : gapsFor(items, req, footwearAll.length) };
}
