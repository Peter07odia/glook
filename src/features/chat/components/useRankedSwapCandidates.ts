import { useMemo } from 'react';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { OutfitItem } from '../../planner/types';
import { buildSwapIndex, rankWardrobeSwapCandidates, type RankedSwap } from '../../stylist/engine/swapRanking';
import type { DayRequirement } from '../../stylist/types';
import { wardrobeItemCategory } from '../categoryInference';
import { accessoryKindOf, type AccessoryKind } from '../../wardrobe/accessoryKind';

const NONE: RankedSwap<SavedWardrobeItem>[] = [];

/**
 * Ranked swap candidates for the one open slot (null when none is open).
 * Candidates are the slot's match results, else the wardrobe items of its
 * category. The engine-item index is built once per wardrobe, and the ranking
 * recomputes only when the slot, its candidates, the outfit or the day change.
 */
export function useRankedSwapCandidates(args: {
  slotIndex: number | null;
  category: string | undefined;
  matchResults: SavedWardrobeItem[] | undefined;
  outfitItems: OutfitItem[];
  wardrobeItems: SavedWardrobeItem[];
  req: DayRequirement | null | undefined;
  /** Accessories: only this kind (a bag for a bag). */
  accessoryKind?: AccessoryKind | null;
}): RankedSwap<SavedWardrobeItem>[] {
  const { slotIndex, category, matchResults, outfitItems, wardrobeItems, req, accessoryKind } = args;
  const index = useMemo(() => buildSwapIndex(wardrobeItems), [wardrobeItems]);
  // Callers may rebuild the requirement each render; key it by value.
  const reqKey = req ? JSON.stringify(req) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableReq = useMemo(() => req ?? null, [reqKey]);
  return useMemo(() => {
    if (slotIndex === null) return NONE;
    // The slot's category by the same logic as outfit matching (stored category,
    // else name inference); a wrong-category swap is worse than an empty list.
    const inCategory = matchResults ?? (category ? wardrobeItems.filter(wi => wardrobeItemCategory(wi) === category) : wardrobeItems);
    const candidates = accessoryKind ? inCategory.filter(wi => accessoryKindOf(wi) === accessoryKind) : inCategory;
    return rankWardrobeSwapCandidates({ outfitItems, slotIndex, candidates, wardrobeItems, req: stableReq, index });
  }, [accessoryKind, category, index, matchResults, outfitItems, stableReq, slotIndex, wardrobeItems]);
}
