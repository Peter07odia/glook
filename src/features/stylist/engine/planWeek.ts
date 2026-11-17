/**
 * Planner-engine orchestrator: builds day requirements, generates validated
 * candidates, assigns the week under rotation limits, optionally lets the
 * injected model choose among the validated options, then finishes each day
 * and converts it to the app's PlannedOutfit shape. Pure apart from the
 * injected model call; no runtime services.
 */
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type {
  OutfitItem,
  PlannedOutfit,
  WeeklyPlanDraft,
  WeeklyPlanDraftDay,
  WeeklyPlanningContext,
} from '../../planner/types';
import { buildDayRequirement } from '../dayRequirements';
import type { DayRequirement } from '../types';
import { compareCandidates, generateCandidates, type Candidate, type GapReason } from './candidates';
import { applyChoices, chooseAndExplain, type ChooserGenerate } from './chooser';
import { CORE_CATEGORIES, toEngineItems, type EngineItem, type Outfit } from './engineItem';
import { violatedRules } from './hardRules';
import { finishOutfit } from './finish';
import { JUDGE_ALTERNATIVES, JUDGE_OPTIONS, judgeWeek, type PhotoJudge } from './photoJudge';
import { gapRationale, templatedRationale } from './rationale';
import { recipeOf } from './recipes';
import { scoreOutfit, type StylistPrefs } from './scoring';
import { assignWeek } from './weekAssign';

export const ENGINE_GUIDE_VERSION = 'stylist-engine-v1';

/**
 * Candidates kept per day for week assignment. generateCandidates' default (8)
 * suits a single day, but tied scores sort by signature, so the top 8 can reuse
 * the same two or three tops and run out under the twice-a-week limit. A wider
 * pool lets assignWeek find fresh combinations. Each core appears with up to
 * three footwear options, each with up to two bags, so the pool is six times
 * the old 64 cores.
 */
const WEEK_POOL = 384;
const ALL_SLOTS = ['top', 'bottoms', 'shoes'] as const;

export interface PlanWeekInput {
  wardrobeItems: SavedWardrobeItem[];
  userGender: 'male' | 'female' | null;
  context: WeeklyPlanningContext;
  dates: string[];
  forecastByDate: Record<
    string,
    { tempHighF: number; tempLowF: number; chanceOfRain: number; condition: string } | null
  >;
  prefs: StylistPrefs;
  preferenceText?: string | null;
  preservedOutfits?: Record<string, PlannedOutfit>;
  /** Text chooser; used only when no photo judge is given. Omitted = deterministic only. */
  generate?: ChooserGenerate;
  /** Photo judge: looks at the item photos of each day's top candidates and chooses among them. */
  judge?: PhotoJudge;
  /** Progress for the waiting copy: the day the judge is choosing now. */
  onProgress?: (event: { kind: 'day'; date: string }) => void;
}

const fallbackName = (req: DayRequirement) => `${req.label.split(',')[0]} look`;

function toOutfitItem(item: EngineItem): OutfitItem {
  return {
    id: item.id,
    name: item.name,
    ...(item.image ? { image: item.image } : {}),
    ...(item.brand ? { brand: item.brand } : {}),
    source: 'wardrobe',
    wardrobeItemId: item.id,
    category: item.category,
    ownershipSource: 'owned',
  };
}

function missingSlotsFor(gaps: GapReason[]): string[] {
  const wanted = new Set<string>();
  for (const g of gaps) {
    if (g.slot === 'outfit') ALL_SLOTS.forEach(s => wanted.add(s));
    else wanted.add(g.slot);
  }
  if (wanted.size === 0) ALL_SLOTS.forEach(s => wanted.add(s));
  return ALL_SLOTS.filter(s => wanted.has(s));
}

function plannedOutfit(outfit: Outfit, req: DayRequirement, pick: Candidate, name?: string, rationale?: string): PlannedOutfit {
  const ordered = [
    ...outfit.core,
    ...(outfit.footwear ? [outfit.footwear] : []),
    ...(outfit.outerwear ? [outfit.outerwear] : []),
    ...outfit.accessories,
  ];
  return {
    name: name || fallbackName(req),
    items: ordered.map(toOutfitItem),
    createdAt: Date.now(),
    rationale: rationale || templatedRationale(outfit, req, pick.notes),
    ...(outfit.optionalLayer ? { optionalLayer: toOutfitItem(outfit.optionalLayer) } : {}),
  };
}

const gapOutfit = (req: DayRequirement, gaps: GapReason[]): PlannedOutfit => ({
  name: fallbackName(req),
  items: [],
  createdAt: Date.now(),
  missingSlots: missingSlotsFor(gaps),
  rationale: gapRationale(gaps),
});

export const ROTATION_GAP_RATIONALE =
  'The pieces that suit this day are already planned as often as a week allows. Add more pieces or tap Find to complete it.';
export const NO_OTHER_LOOK_RATIONALE = 'No other look fits this day from your wardrobe.';
export const NO_LOOK_WITH_KEPT_RATIONALE = 'No other look works with the pieces you kept.';

/** A day whose valid outfits were all ruled out by rotation or exclusion: the wardrobe is not missing a slot. */
const exhaustedOutfit = (req: DayRequirement, rationale: string): PlannedOutfit => ({
  name: fallbackName(req),
  items: [],
  createdAt: Date.now(),
  rationale,
});

const UNIFORM_DAY_NAME = 'Uniform day';
const uniformOutfit = (): PlannedOutfit => ({ name: UNIFORM_DAY_NAME, items: [], createdAt: Date.now() });

/** Days left without an outfit (gaps and rotation-emptied days); uniform days are not counted. */
export function countUnplannedDays(days: WeeklyPlanDraftDay[]): number {
  return days.filter(day => day.outfit.items.length === 0 && day.outfit.name !== UNIFORM_DAY_NAME).length;
}

/** The outfits worth saving or preserving: those with at least one item. */
export function plannableOutfits(
  record: Record<string, PlannedOutfit | null | undefined>,
): Record<string, PlannedOutfit> {
  const out: Record<string, PlannedOutfit> = {};
  for (const [date, outfit] of Object.entries(record)) {
    if (outfit && outfit.items.length > 0) out[date] = outfit;
  }
  return out;
}

/** Dates with a plannable outfit that are not saved yet, in date order (what "Save all" saves). */
export function unsavedPlannableDates(
  outfits: Record<string, PlannedOutfit | null | undefined>,
  savedDays: Record<string, boolean | undefined>,
): string[] {
  return Object.keys(plannableOutfits(outfits))
    .filter(date => !savedDays[date])
    .sort();
}

/** Core wardrobe ids of an outfit (tops, bottoms, dresses, outfit_set), wardrobeItemId first. */
function outfitCoreIds(outfit: PlannedOutfit): string[] {
  return outfit.items
    .filter(i => i.category && CORE_CATEGORIES.has(i.category))
    .map(i => i.wardrobeItemId ?? i.id);
}

/** The engine's core signature: sorted core ids joined by '|', or null when the outfit has no core items. */
export function outfitCoreSignature(outfit: PlannedOutfit): string | null {
  const ids = outfitCoreIds(outfit);
  return ids.length ? [...ids].sort().join('|') : null;
}

/** Core-item uses and core signatures of saved outfits, for rotation; footwear uses, for variety. */
function preservedRotation(outfits: PlannedOutfit[]): {
  use: Record<string, number>;
  signatures: string[];
  footwearUse: Record<string, number>;
} {
  const use: Record<string, number> = {};
  const signatures: string[] = [];
  const footwearUse: Record<string, number> = {};
  for (const outfit of outfits) {
    for (const item of outfit.items) {
      if (item.category !== 'footwear') continue;
      const id = item.wardrobeItemId ?? item.id;
      footwearUse[id] = (footwearUse[id] ?? 0) + 1;
    }
    const signature = outfitCoreSignature(outfit);
    if (!signature) continue;
    for (const id of outfitCoreIds(outfit)) use[id] = (use[id] ?? 0) + 1;
    signatures.push(signature);
  }
  return { use, signatures, footwearUse };
}

/** Recipe uses of saved outfits whose items are still in the wardrobe, for recipe variety. */
function preservedRecipes(outfits: PlannedOutfit[], byId: ReadonlyMap<string, EngineItem>): Record<string, number> {
  const uses: Record<string, number> = {};
  for (const outfit of outfits) {
    const items = outfit.items
      .map(i => byId.get(i.wardrobeItemId ?? i.id))
      .filter((i): i is EngineItem => i !== undefined);
    const core = items.filter(i => CORE_CATEGORIES.has(i.category));
    if (core.length === 0) continue;
    const recipe = recipeOf({
      core,
      footwear: items.find(i => i.category === 'footwear') ?? null,
      ...(items.some(i => i.category === 'outerwear') ? { outerwear: items.find(i => i.category === 'outerwear') } : {}),
      accessories: items.filter(i => i.category === 'accessories'),
    });
    if (recipe !== 'free') uses[recipe] = (uses[recipe] ?? 0) + 1;
  }
  return uses;
}

/** Outerwear uses of saved outfits, for coat rotation. */
function preservedOuterwear(outfits: PlannedOutfit[], byId: ReadonlyMap<string, EngineItem>): Record<string, number> {
  const uses: Record<string, number> = {};
  for (const outfit of outfits) {
    for (const item of outfit.items) {
      const id = item.wardrobeItemId ?? item.id;
      if (byId.get(id)?.category === 'outerwear') uses[id] = (uses[id] ?? 0) + 1;
    }
  }
  return uses;
}

/** Bag uses of saved outfits, for bag rotation. */
function preservedBags(outfits: PlannedOutfit[], byId: ReadonlyMap<string, EngineItem>): Record<string, number> {
  const uses: Record<string, number> = {};
  for (const outfit of outfits) {
    for (const item of outfit.items) {
      const id = item.wardrobeItemId ?? item.id;
      if (byId.get(id)?.isBag) uses[id] = (uses[id] ?? 0) + 1;
    }
  }
  return uses;
}

interface KeptPieces {
  /** Core and footwear ids every candidate must contain. */
  required: string[];
  /** Kept bag and outer layer, forced into every candidate. */
  bag?: EngineItem;
  outerwear?: EngineItem;
}

/** Splits kept ids by how the engine honours them; ids that are not wardrobe items are ignored. */
function keptPieces(ids: string[], byId: ReadonlyMap<string, EngineItem>): KeptPieces | null {
  const kept: KeptPieces = { required: [] };
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) continue;
    if (CORE_CATEGORIES.has(item.category) || item.category === 'footwear') kept.required.push(id);
    else if (item.isBag) kept.bag = item;
    else if (item.category === 'outerwear') kept.outerwear = item;
  }
  return kept.required.length || kept.bag || kept.outerwear ? kept : null;
}

/** Gap slots a kept piece fills: a kept dress or set fills top and bottoms. */
function keptSlots(kept: KeptPieces, byId: ReadonlyMap<string, EngineItem>): Set<GapReason['slot']> {
  const slots = new Set<GapReason['slot']>();
  for (const id of kept.required) {
    const category = byId.get(id)?.category;
    if (category === 'tops') slots.add('top');
    else if (category === 'bottoms') slots.add('bottoms');
    else if (category === 'footwear') slots.add('shoes');
    else if (category === 'dresses' || category === 'outfit_set') {
      slots.add('top');
      slots.add('bottoms');
    }
  }
  return slots;
}

/**
 * Narrows the item pool so the per-slot ranking cannot cut a kept piece: in a
 * category with a kept core or footwear piece, only the kept pieces remain.
 */
function poolFor(items: EngineItem[], kept: KeptPieces | null): EngineItem[] {
  if (!kept?.required.length) return items;
  const keptIds = new Set(kept.required);
  const keptCategories = new Set(items.filter(i => keptIds.has(i.id)).map(i => i.category));
  return items.filter(i => !keptCategories.has(i.category) || keptIds.has(i.id));
}

/** Candidates that contain every kept piece, with the kept bag and layer forced in and rescored. */
function withKept(candidates: Candidate[], kept: KeptPieces, req: DayRequirement, prefs: StylistPrefs): Candidate[] {
  const out: Candidate[] = [];
  for (const c of candidates) {
    const ids = new Set([...c.core.map(i => i.id), c.footwear.id]);
    if (!kept.required.every(id => ids.has(id))) continue;
    if (!kept.bag && !kept.outerwear) {
      out.push(c);
      continue;
    }
    const outerwear = kept.outerwear ?? c.outerwear;
    const bag = kept.bag ?? c.bag;
    const outfit: Outfit = {
      core: c.core,
      footwear: c.footwear,
      ...(outerwear ? { outerwear } : {}),
      accessories: bag ? [bag] : [],
    };
    if (violatedRules(outfit, req, { eligibleOuterwearExists: false }).length > 0) continue;
    const { score, notes } = scoreOutfit(outfit, req, prefs);
    const recipe = recipeOf(outfit);
    out.push({
      ...c,
      ...(outerwear ? { outerwear } : {}),
      ...(bag ? { bag } : {}),
      score,
      notes,
      recipe,
    });
  }
  return out.sort(compareCandidates);
}

/**
 * Plans `targets` (dates not preserved) given the saved outfits of other days.
 * Returns a PlannedOutfit per target date.
 */
async function planDates(
  input: PlanWeekInput,
  targets: string[],
  preserved: PlannedOutfit[],
  mode: { kind: 'week' } | { kind: 'day'; excludeSignatures: ReadonlySet<string>; mustIncludeItemIds?: string[] },
): Promise<Record<string, PlannedOutfit>> {
  const items = toEngineItems(input.wardrobeItems, input.userGender);
  const byId = new Map(items.map(i => [i.id, i]));
  const kept = mode.kind === 'day' ? keptPieces(mode.mustIncludeItemIds ?? [], byId) : null;
  const pool = poolFor(items, kept);
  const requirements: Record<string, DayRequirement> = {};
  const candidatesByDate: Record<string, Candidate[]> = {};
  const gapsByDate: Record<string, GapReason[]> = {};
  /** Dates where generateCandidates found at least one valid outfit. */
  const hadCandidates = new Set<string>();
  const out: Record<string, PlannedOutfit> = {};
  const planned: string[] = [];

  for (const date of targets) {
    const req = buildDayRequirement(input.context, date, input.forecastByDate[date] ?? null);
    requirements[date] = req;
    if (req.skip === 'uniform') {
      out[date] = uniformOutfit();
      continue;
    }
    // Outerwear only when the day needs it; finishing offers an optional layer otherwise.
    const generated = generateCandidates(pool, req, input.prefs, { keep: WEEK_POOL, optionalLayers: false });
    const gaps = generated.gaps;
    const candidates = kept ? withKept(generated.candidates, kept, req, input.prefs) : generated.candidates;
    if (candidates.length > 0) hadCandidates.add(date);
    candidatesByDate[date] =
      mode.kind === 'day' ? candidates.filter(c => !mode.excludeSignatures.has(c.signature)) : candidates;
    gapsByDate[date] = gaps;
    planned.push(date);
  }

  const rotation = {
    ...preservedRotation(preserved),
    bagUse: preservedBags(preserved, byId),
    outerwearUse: preservedOuterwear(preserved, byId),
  };
  const assignments = assignWeek({
    dates: planned,
    candidatesByDate,
    preservedUse: rotation.use,
    preservedSignatures: rotation.signatures,
    preservedFootwearUse: rotation.footwearUse,
    preservedRecipeUse: preservedRecipes(preserved, byId),
    preservedBagUse: rotation.bagUse,
    preservedOuterwearUse: rotation.outerwearUse,
    // A single day ("Plan this day", "Try another look") gets one batch, so it never waits past one call.
    ...(input.judge ? { maxAlternatives: mode.kind === 'day' ? JUDGE_OPTIONS : JUDGE_ALTERNATIVES } : {}),
  });

  // The photo judge (or, without one, the text chooser) only picks among
  // validated alternatives; applyChoices re-checks rotation.
  const chooserInput = { assignments, requirements, userGender: input.userGender, preferenceText: input.preferenceText };
  /** Names of the shoes or bags on saved days, for the judge's "already planned" line. */
  const savedNames = (kind: 'shoes' | 'bags') =>
    preserved.flatMap(o =>
      o.items
        .filter(i => (kind === 'shoes' ? i.category === 'footwear' : !!byId.get(i.wardrobeItemId ?? i.id)?.isBag))
        .map(i => i.name),
    );
  const choices = input.judge
    ? await judgeWeek(
        assignments,
        requirements,
        {
          ...chooserInput,
          alreadyUsed: { shoes: savedNames('shoes'), bags: savedNames('bags') },
          maxBatches: mode.kind === 'day' ? 1 : JUDGE_ALTERNATIVES / JUDGE_OPTIONS,
          ...(input.onProgress ? { onDayStart: (date: string) => input.onProgress!({ kind: 'day', date }) } : {}),
        },
        input.judge,
        rotation,
      )
    : input.generate
      ? await chooseAndExplain(chooserInput, input.generate)
      : {};
  const picks = applyChoices(assignments, choices, rotation);

  // Bags and outerwear rotate across the week, in date order.
  const usedBags = new Map<string, number>();
  const usedOuterwear = new Map<string, number>();
  const bump = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);
  for (const outfit of preserved) {
    for (const item of outfit.items) {
      const id = item.wardrobeItemId ?? item.id;
      if (item.category === 'outerwear') bump(usedOuterwear, id);
      if (item.category === 'accessories' && byId.get(id)?.isBag) bump(usedBags, id);
    }
  }

  const ordered = [...picks].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const { date, pick, name, rationale } of ordered) {
    const req = requirements[date];
    if (!pick) {
      if (kept) {
        // A real wardrobe gap (one the whole wardrobe has, in a slot no kept
        // piece fills) is reported as such; otherwise the kept pieces are the cause.
        const wardrobeGaps = generateCandidates(items, req, input.prefs, { keep: 1 }).gaps;
        const filled = keptSlots(kept, byId);
        const realGap = wardrobeGaps.some(g => !filled.has(g.slot));
        out[date] = realGap ? gapOutfit(req, wardrobeGaps) : exhaustedOutfit(req, NO_LOOK_WITH_KEPT_RATIONALE);
      }
      else if (!hadCandidates.has(date)) out[date] = gapOutfit(req, gapsByDate[date] ?? []);
      else out[date] = exhaustedOutfit(req, mode.kind === 'day' ? NO_OTHER_LOOK_RATIONALE : ROTATION_GAP_RATIONALE);
      continue;
    }
    const outfit = finishOutfit(pick, items, req, input.prefs, { usedBags, usedOuterwear }, { offerOptionalLayer: true });
    if (outfit.outerwear) bump(usedOuterwear, outfit.outerwear.id);
    if (outfit.optionalLayer) bump(usedOuterwear, outfit.optionalLayer.id);
    for (const a of outfit.accessories) if (a.isBag) bump(usedBags, a.id);
    out[date] = plannedOutfit(outfit, req, pick, name, rationale);
  }
  return out;
}

export async function planWeek(input: PlanWeekInput): Promise<WeeklyPlanDraft> {
  const saved = input.preservedOutfits ?? {};
  const isPreserved = (date: string) => Object.prototype.hasOwnProperty.call(saved, date);
  const targets = input.dates.filter(d => !isPreserved(d));
  const preserved = input.dates.filter(isPreserved).map(d => saved[d]);
  const planned = await planDates(input, targets, preserved, { kind: 'week' });
  return {
    guideVersion: ENGINE_GUIDE_VERSION,
    days: input.dates.map(date => ({ date, outfit: isPreserved(date) ? saved[date] : planned[date] })),
  };
}

export async function planDay(
  input: PlanWeekInput & {
    date: string;
    excludeSignatures: string[];
    /**
     * Pieces the user kept. Core and footwear pieces must be in the look; a kept
     * bag or outer layer is forced in. Ids that are not wardrobe items are ignored.
     */
    mustIncludeItemIds?: string[];
  },
): Promise<WeeklyPlanDraftDay> {
  const others = Object.entries(input.preservedOutfits ?? {})
    .filter(([date]) => date !== input.date)
    .map(([, outfit]) => outfit);
  const planned = await planDates(input, [input.date], others, {
    kind: 'day',
    excludeSignatures: new Set(input.excludeSignatures),
    mustIncludeItemIds: input.mustIncludeItemIds,
  });
  return { date: input.date, outfit: planned[input.date] };
}
