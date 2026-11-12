/**
 * Hard-rule check for engine outfits. Mirrors the Phase 1 auditor's rules but
 * is a separate implementation on purpose: the auditor stays an independent grader.
 * Gender is not checked here; items are filtered up front by toEngineItems.
 */
import type { DayRequirement, HardRuleCode } from '../types';
import { CORE_CATEGORIES, inBand, type EngineItem, type Outfit } from './engineItem';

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
  const set = sets === 1 && tops <= 1 && bottoms === 0 && dresses === 0;
  const coreOk = core.every(i => CORE_CATEGORIES.has(i.category)) && (topAndBottom || dress || set);
  return coreOk && footwear !== null && footwear.category === 'footwear';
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
      i.attrs.formality >= req.formality[0] - 1 &&
      i.attrs.formality <= req.formality[1] + 1 &&
      activityAllowed(i, req),
  );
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

  if (!compositionValid(core, footwear)) violated.push('composition');

  if (dressed.some(i => !inBand(i.attrs.formality, req.formality))) violated.push('formality_band');

  const levels = dressed.map(i => i.attrs.formality);
  if (levels.length >= 2 && Math.max(...levels) - Math.min(...levels) > 1) violated.push('formality_spread');

  if (core.some(i => !inBand(i.attrs.warmth, req.warmth))) violated.push('warmth_band');

  if (req.outerwearRequired && !outerwear && ctx.eligibleOuterwearExists) violated.push('outerwear_required');

  if (req.activity === 'everyday' && all.some(i => NON_EVERYDAY.has(i.attrs.activity))) violated.push('activity');

  if (req.modest && core.some(i => i.attrs.coverage === 'low')) violated.push('modesty');

  return violated;
}
