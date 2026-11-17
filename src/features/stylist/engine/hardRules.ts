/**
 * Hard-rule check for engine outfits. Mirrors the Phase 1 auditor's rules but
 * is a separate implementation on purpose: the auditor stays an independent grader.
 * Gender is not checked here; items are filtered up front by toEngineItems.
 */
import type { DayRequirement, HardRuleCode, Level, StylistAttributes } from '../types';
import { CORE_CATEGORIES, coreHasOwnOuterwear, inBand, setTakesNoTop, type EngineItem, type Outfit } from './engineItem';

const NON_EVERYDAY = new Set(['athletic', 'swim', 'lounge', 'sleep']);

const countOf = (items: EngineItem[], category: EngineItem['category']) =>
  items.filter(i => i.category === category).length;

function compositionValid(core: EngineItem[], footwear: EngineItem | null): boolean {
  const tops = countOf(core, 'tops');
  const bottoms = countOf(core, 'bottoms');
  const dresses = countOf(core, 'dresses');
  const sets = countOf(core, 'outfit_set');
  const topAndBottom = tops === 1 && bottoms === 1 && dresses === 0 && sets === 0;
  const dress = dresses === 1 && tops === 0 && bottoms === 0 && sets === 0;
  // A set whose photo shows it includes a top takes no added top.
  const maxTops = core.some(setTakesNoTop) ? 0 : 1;
  const set = sets === 1 && tops <= maxTops && bottoms === 0 && dresses === 0;
  const coreOk = core.every(i => CORE_CATEGORIES.has(i.category)) && (topAndBottom || dress || set);
  return coreOk && footwear !== null && footwear.category === 'footwear';
}

type Band = readonly [number, number];

/** An item's formality range [formality, formalityMax]; formalityMax defaults to formality. */
const rangeOf = (attrs: StylistAttributes): [Level, Level] => [attrs.formality, attrs.formalityMax ?? attrs.formality];

/** True when the item's formality range overlaps the band. */
export function formalityOverlaps(attrs: StylistAttributes, [lo, hi]: Band): boolean {
  const [min, max] = rangeOf(attrs);
  return max >= lo && min <= hi;
}

/**
 * The level an item is worn at on a day: its range clamped into the day's band
 * (the lowest level they share), or the range end nearest the band when they
 * do not overlap.
 */
export function effectiveFormality(attrs: StylistAttributes, [lo, hi]: Band): Level {
  const [min, max] = rangeOf(attrs);
  if (max < lo) return max;
  if (min > hi) return min;
  return Math.max(min, lo) as Level;
}

/** True when an item's activity suits the day: athletic, swim, lounge or sleep wear never suits an everyday day. */
export const activityAllowed = (item: EngineItem, req: DayRequirement): boolean =>
  !(req.activity === 'everyday' && NON_EVERYDAY.has(item.attrs.activity));

/** Outerwear that is warm enough, suits the day's activity and is within one dressiness level of the day's band. */
export function eligibleOuterwear(items: EngineItem[], req: DayRequirement): EngineItem[] {
  return items.filter(
    i =>
      i.category === 'outerwear' &&
      i.attrs.warmth >= req.warmth[0] &&
      formalityOverlaps(i.attrs, [req.formality[0] - 1, req.formality[1] + 1]) &&
      activityAllowed(i, req),
  );
}

/**
 * Warmth levels a pair of shoes may have on a day: one level either side of
 * the band, except that hot-weather-only shoes (level 1: open sandals, raffia)
 * need a day whose band reaches level 1.
 */
export function footwearWarmthBand([lo, hi]: Band): Band {
  return [lo <= 1 ? 1 : Math.max(2, lo - 1), hi + 1];
}

export function violatedRules(
  outfit: Outfit,
  req: DayRequirement,
  ctx: { eligibleOuterwearExists: boolean },
): HardRuleCode[] {
  const { core, footwear, outerwear, accessories } = outfit;
  const dressed = footwear ? [...core, footwear] : core;
  const all = [...dressed, ...(outerwear ? [outerwear] : []), ...accessories];
  const violated: HardRuleCode[] = [];

  // A set that brings its own jacket (a suit) is never worn under another one.
  if (!compositionValid(core, footwear) || (outerwear && coreHasOwnOuterwear(core))) violated.push('composition');

  if (dressed.some(i => !formalityOverlaps(i.attrs, req.formality))) violated.push('formality_band');

  // The outer layer is seen with the outfit, so it must match its dressiness too.
  const worn = outerwear ? [...dressed, outerwear] : dressed;
  const levels = worn.map(i => effectiveFormality(i.attrs, req.formality));
  if (levels.length >= 2 && Math.max(...levels) - Math.min(...levels) > 1) violated.push('formality_spread');

  if (
    core.some(i => !inBand(i.attrs.warmth, req.warmth)) ||
    (footwear && !inBand(footwear.attrs.warmth, footwearWarmthBand(req.warmth)))
  ) violated.push('warmth_band');

  if (req.outerwearRequired && !outerwear && !coreHasOwnOuterwear(core) && ctx.eligibleOuterwearExists) violated.push('outerwear_required');

  if (req.activity === 'everyday' && all.some(i => NON_EVERYDAY.has(i.attrs.activity))) violated.push('activity');

  if (req.modest && core.some(i => i.attrs.coverage === 'low')) violated.push('modesty');

  return violated;
}
