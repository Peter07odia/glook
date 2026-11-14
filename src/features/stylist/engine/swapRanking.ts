/**
 * Ranks swap candidates for one outfit slot: each candidate is scored as the
 * whole outfit with it swapped in, best first. Candidates that would break a
 * hard rule go last and are flagged, never dropped. Pure; no runtime services.
 */
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { OutfitItem } from '../../planner/types';
import type { DayRequirement, HardRuleCode } from '../types';
import { CORE_CATEGORIES, toEngineItems, type EngineItem, type Outfit } from './engineItem';
import { violatedRules } from './hardRules';
import { scoreOutfit, type StylistPrefs } from './scoring';

/** The regular day band, used when the day's requirement is unknown. */
export const DEFAULT_SWAP_REQUIREMENT: DayRequirement = {
  date: '',
  formality: [2, 3],
  warmth: [1, 5],
  outerwearRequired: false,
  activity: 'everyday',
  modest: false,
  comfortFirst: false,
  label: 'Day off',
};

const NO_PREFS: StylistPrefs = {
  preferredStyles: [],
  favoriteColors: [],
  avoidColors: [],
  recentlyWornIds: new Set(),
};

/** Structural rules depend on the rest of the outfit, not on the candidate. */
const STRUCTURAL: ReadonlySet<HardRuleCode> = new Set(['composition', 'outerwear_required']);

export interface RankedSwap<T> {
  item: T;
  score: number;
  /** Swapping this in breaks a hard rule the outfit did not already break. */
  lessIdeal: boolean;
}

function outfitOf(items: EngineItem[]): Outfit {
  const outerwear = items.find(i => i.category === 'outerwear');
  return {
    core: items.filter(i => CORE_CATEGORIES.has(i.category)),
    footwear: items.find(i => i.category === 'footwear') ?? null,
    ...(outerwear ? { outerwear } : {}),
    accessories: items.filter(i => i.category === 'accessories'),
  };
}

const itemRules = (items: EngineItem[], req: DayRequirement): HardRuleCode[] =>
  violatedRules(outfitOf(items), req, { eligibleOuterwearExists: false }).filter(r => !STRUCTURAL.has(r));

/**
 * `outfitItems` is the outfit in display order (null for pieces that are not
 * resolvable wardrobe items); `slotIndex` is the slot being swapped, or the
 * outfit length to add a piece. Ties keep the input order.
 */
export function rankSwapCandidates(
  outfitItems: ReadonlyArray<EngineItem | null>,
  slotIndex: number,
  candidates: EngineItem[],
  req: DayRequirement = DEFAULT_SWAP_REQUIREMENT,
): RankedSwap<EngineItem>[] {
  const rest = outfitItems.filter((i, index): i is EngineItem => i !== null && index !== slotIndex);
  const baseRules = new Set(itemRules(rest, req));
  return candidates
    .map((candidate, order) => {
      const items = rest.concat(candidate);
      const lessIdeal = itemRules(items, req).some(r => !baseRules.has(r));
      return { item: candidate, score: scoreOutfit(outfitOf(items), req, NO_PREFS).score, lessIdeal, order };
    })
    .sort((a, b) => Number(a.lessIdeal) - Number(b.lessIdeal) || b.score - a.score || a.order - b.order)
    .map(({ order: _order, ...ranked }) => ranked);
}

/** Engine items by wardrobe id, built once per wardrobe (resolving attributes is the costly part). */
export type SwapIndex = ReadonlyMap<string, EngineItem>;

export function buildSwapIndex(wardrobeItems: SavedWardrobeItem[]): SwapIndex {
  return new Map(toEngineItems(wardrobeItems, null).map(i => [i.id, i]));
}

/**
 * Wardrobe-level adapter for the swap UI: resolves the outfit and candidates
 * to engine items and ranks them. Candidates the engine cannot resolve keep
 * their order between the good matches and the flagged ones.
 */
export function rankWardrobeSwapCandidates(args: {
  outfitItems: OutfitItem[];
  slotIndex: number;
  candidates: SavedWardrobeItem[];
  wardrobeItems: SavedWardrobeItem[];
  req?: DayRequirement | null;
  /** A prebuilt index of wardrobeItems; candidates missing from it are resolved here. */
  index?: SwapIndex;
}): RankedSwap<SavedWardrobeItem>[] {
  const { outfitItems, slotIndex, candidates, wardrobeItems } = args;
  const base = args.index ?? buildSwapIndex(wardrobeItems);
  const extra = candidates.filter(c => !base.has(c.id));
  const byId: SwapIndex = extra.length ? new Map([...base, ...buildSwapIndex(extra)]) : base;
  const resolved = outfitItems.map(i => (i.wardrobeItemId ? byId.get(i.wardrobeItemId) ?? null : null));
  const known = candidates.filter(c => byId.has(c.id));
  const savedById = new Map(candidates.map(c => [c.id, c]));
  const ranked = rankSwapCandidates(
    resolved,
    slotIndex,
    known.map(c => byId.get(c.id)!),
    args.req ?? DEFAULT_SWAP_REQUIREMENT,
  ).map(r => ({ ...r, item: savedById.get(r.item.id)! }));
  const unknown = candidates.filter(c => !byId.has(c.id)).map(item => ({ item, score: 0, lessIdeal: false }));
  // Unscored pieces sit after the good matches but before the flagged ones.
  return ranked.filter(r => !r.lessIdeal).concat(unknown, ranked.filter(r => r.lessIdeal));
}
