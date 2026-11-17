/**
 * Independent hard-rule auditor (spec: "Hard rules").
 *
 * Deliberately shares no code with the planner engine, so the engine can be
 * graded by something that did not produce its output.
 */
import type { WardrobeCategory } from '../../planner/types';
import type { DayRequirement, HardRuleCode, StylistItem, Violation } from '../types';

type Gender = 'male' | 'female' | null;

interface AuditOutfitInput {
  itemIds: string[];
  requirement: DayRequirement;
  catalog: Map<string, StylistItem>;
  userGender: Gender;
}

interface AuditWeekInput {
  days: Array<{ date: string; itemIds: string[]; requirement: DayRequirement }>;
  catalog: Map<string, StylistItem>;
  userGender: Gender;
}

const CORE: ReadonlySet<WardrobeCategory> = new Set(['tops', 'bottoms', 'dresses', 'outfit_set']);
const NON_EVERYDAY_ACTIVITIES = new Set(['athletic', 'swim', 'lounge', 'sleep']);
/**
 * Most weekly uses of a core piece, by category (approved plan change: bottoms
 * may repeat three times). Kept here rather than imported, so the auditor stays
 * independent of the engine.
 */
const MAX_USES_PER_WEEK: Partial<Record<WardrobeCategory, number>> = { tops: 2, bottoms: 3, dresses: 2, outfit_set: 2 };

const isCore = (i: StylistItem) => CORE.has(i.category);
const isFootwear = (i: StylistItem) => i.category === 'footwear';
const inBand = (value: number, [lo, hi]: [number, number]) => value >= lo && value <= hi;
/** [low, high] formality of an item; a missing formalityMax means a single level. */
const formalityRange = (i: StylistItem): [number, number] => [i.attrs.formality, i.attrs.formalityMax ?? i.attrs.formality];
/** Whether an item's formality range shares at least one level with [lo, hi]. */
const rangeMeets = (i: StylistItem, lo: number, hi: number) => {
  const [low, high] = formalityRange(i);
  return low <= hi && high >= lo;
};
/** Level the item is worn at on the day: nearest point of its range to the band, lowest shared level on overlap. */
const wornLevel = (i: StylistItem, [lo, hi]: [number, number]): number => {
  const [low, high] = formalityRange(i);
  return Math.min(high, Math.max(low, lo));
};
const oppositeGender = (g: Gender) => (g === 'male' ? 'female' : g === 'female' ? 'male' : null);

function violation(code: HardRuleCode, date: string, detail: string, itemId?: string): Violation {
  return itemId ? { code, date, itemId, detail } : { code, date, detail };
}

function countBy(items: StylistItem[], category: WardrobeCategory): number {
  return items.filter(i => i.category === category).length;
}

/** A set whose photo tags list the given garment (a suit lists outerwear and bottom). */
const setHas = (items: StylistItem[], part: string) =>
  items.some(i => i.category === 'outfit_set' && Array.isArray(i.attrs.setContents) && i.attrs.setContents.includes(part as never));

function checkComposition(items: StylistItem[], date: string): Violation[] {
  const tops = countBy(items, 'tops');
  const bottoms = countBy(items, 'bottoms');
  const dresses = countBy(items, 'dresses');
  const sets = countBy(items, 'outfit_set');
  const footwear = countBy(items, 'footwear');

  const topAndBottom = tops === 1 && bottoms === 1 && dresses === 0 && sets === 0;
  const dress = dresses === 1 && tops === 0 && bottoms === 0 && sets === 0;
  // A set (e.g. a suit) may be worn over one top, such as a shirt, unless it already includes a top.
  const setTopLimit = setHas(items, 'top') || setHas(items, 'dress') ? 0 : 1;
  const set = sets === 1 && tops <= setTopLimit && bottoms === 0 && dresses === 0;

  const problems: string[] = [];
  if (!topAndBottom && !dress && !set) {
    problems.push(`core is ${tops} top(s), ${bottoms} bottom(s), ${dresses} dress(es), ${sets} set(s)`);
  }
  const outerwear = countBy(items, 'outerwear');
  if (outerwear > 0 && setHas(items, 'outerwear')) problems.push('extra outerwear over a set that includes its own');
  if (footwear !== 1) problems.push(`${footwear} footwear`);
  return problems.length ? [violation('composition', date, problems.join('; '))] : [];
}

function checkGender(items: StylistItem[], date: string, userGender: Gender): Violation[] {
  const opposite = oppositeGender(userGender);
  if (!opposite) return [];
  return items
    .filter(i => i.attrs.effectiveGender === opposite)
    .map(i => violation('gender', date, `${i.name} is made for ${opposite}`, i.id));
}

function checkFormalityBand(items: StylistItem[], req: DayRequirement): Violation[] {
  return items
    .filter(i => isCore(i) || isFootwear(i))
    .filter(i => !rangeMeets(i, req.formality[0], req.formality[1]))
    .map(i =>
      violation(
        'formality_band',
        req.date,
        `${i.name} formality ${[...new Set(formalityRange(i))].join('-')} outside ${req.formality[0]}-${req.formality[1]}`,
        i.id,
      ),
    );
}

function checkFormalitySpread(items: StylistItem[], req: DayRequirement): Violation[] {
  // The outer layer is seen with the outfit, so it counts toward the spread.
  const levels = items
    .filter(i => isCore(i) || isFootwear(i) || i.category === 'outerwear')
    .map(i => wornLevel(i, req.formality));
  if (levels.length < 2) return [];
  const spread = Math.max(...levels) - Math.min(...levels);
  return spread > 1 ? [violation('formality_spread', req.date, `formality spread ${spread}`)] : [];
}

function checkWarmthBand(items: StylistItem[], req: DayRequirement): Violation[] {
  const [lo, hi] = req.warmth;
  // Shoes get one level either side, but hot-weather-only shoes (level 1) need a day that reaches level 1.
  const shoeBand: [number, number] = [lo <= 1 ? 1 : Math.max(2, lo - 1), hi + 1];
  const core = items
    .filter(isCore)
    .filter(i => !inBand(i.attrs.warmth, req.warmth))
    .map(i => violation('warmth_band', req.date, `${i.name} warmth ${i.attrs.warmth} outside ${lo}-${hi}`, i.id));
  const shoes = items
    .filter(isFootwear)
    .filter(i => !inBand(i.attrs.warmth, shoeBand))
    .map(i => violation('warmth_band', req.date, `${i.name} warmth ${i.attrs.warmth} outside ${shoeBand[0]}-${shoeBand[1]} for shoes`, i.id));
  return [...core, ...shoes];
}

function checkOuterwear(
  items: StylistItem[],
  req: DayRequirement,
  catalog: Map<string, StylistItem>,
  userGender: Gender,
): Violation[] {
  if (!req.outerwearRequired || items.some(i => i.category === 'outerwear') || setHas(items, 'outerwear')) return [];
  const opposite = oppositeGender(userGender);
  // Eligible = warm enough, allowed for the user, suited to the day's activity
  // (no athletic/swim/lounge/sleep outerwear on an everyday day), and within one
  // dressiness level of the day's band.
  const eligibleExists = [...catalog.values()].some(
    i =>
      i.category === 'outerwear' &&
      i.attrs.warmth >= req.warmth[0] &&
      rangeMeets(i, req.formality[0] - 1, req.formality[1] + 1) &&
      i.attrs.effectiveGender !== opposite &&
      !(req.activity === 'everyday' && NON_EVERYDAY_ACTIVITIES.has(i.attrs.activity)),
  );
  return eligibleExists ? [violation('outerwear_required', req.date, 'outerwear required and available but missing')] : [];
}

function checkActivity(items: StylistItem[], req: DayRequirement): Violation[] {
  if (req.activity !== 'everyday') return [];
  return items
    .filter(i => NON_EVERYDAY_ACTIVITIES.has(i.attrs.activity))
    .map(i => violation('activity', req.date, `${i.name} is ${i.attrs.activity} wear`, i.id));
}

function checkModesty(items: StylistItem[], req: DayRequirement): Violation[] {
  if (!req.modest) return [];
  return items
    .filter(i => isCore(i) && i.attrs.coverage === 'low')
    .map(i => violation('modesty', req.date, `${i.name} has low coverage`, i.id));
}

export function auditOutfit({ itemIds, requirement, catalog, userGender }: AuditOutfitInput): Violation[] {
  // An empty outfit is an honest gap (or a skipped day), not a violation.
  if (itemIds.length === 0) return [];
  const date = requirement.date;

  const ownership = itemIds
    .filter(id => !catalog.has(id))
    .map(id => violation('ownership', date, `item ${id} is not in the wardrobe`, id));
  const items = itemIds.map(id => catalog.get(id)).filter((i): i is StylistItem => !!i);

  return [
    ...ownership,
    ...checkComposition(items, date),
    ...checkGender(items, date, userGender),
    ...checkFormalityBand(items, requirement),
    ...checkFormalitySpread(items, requirement),
    ...checkWarmthBand(items, requirement),
    ...checkOuterwear(items, requirement, catalog, userGender),
    ...checkActivity(items, requirement),
    ...checkModesty(items, requirement),
  ];
}

function checkRotation(days: AuditWeekInput['days'], catalog: Map<string, StylistItem>): Violation[] {
  const uses = new Map<string, number>();
  const signatures = new Set<string>();
  const found: Violation[] = [];

  for (const day of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    const coreIds = day.itemIds.filter(id => {
      const i = catalog.get(id);
      return !!i && isCore(i);
    });
    if (coreIds.length === 0) continue;

    for (const id of coreIds) {
      const count = (uses.get(id) ?? 0) + 1;
      uses.set(id, count);
      if (count > (MAX_USES_PER_WEEK[catalog.get(id)!.category] ?? Infinity)) {
        found.push(violation('rotation', day.date, `${catalog.get(id)!.name} used ${count} times this week`, id));
      }
    }

    const signature = [...coreIds].sort().join('|');
    if (signatures.has(signature)) {
      found.push(violation('rotation', day.date, 'identical core outfit repeated'));
    }
    signatures.add(signature);
  }
  return found;
}

export function auditWeek({ days, catalog, userGender }: AuditWeekInput): Violation[] {
  const perDay = days.flatMap(d => auditOutfit({ itemIds: d.itemIds, requirement: d.requirement, catalog, userGender }));
  return [...perDay, ...checkRotation(days, catalog)];
}
