import { inferCategory } from '../chat/categoryInference';
import { BAG_PATTERN, CORE_CATEGORIES } from '../stylist/engine/engineItem';
import type { OutfitItem } from './types';

/** The id a kept ("Keep this piece") outfit item is tracked by: its wardrobe id, else its own id. */
export const pinIdOf = (item: OutfitItem): string => item.wardrobeItemId ?? item.id;

/**
 * Pieces the planner honours when kept: core pieces and shoes (the look must
 * contain them) and a bag or outer layer (forced in). Other accessories are not
 * planned, so they cannot be kept.
 */
export function isPinnable(item: OutfitItem): boolean {
  if (item.source !== 'wardrobe') return false;
  const category = item.category ?? inferCategory(item.name);
  if (!category) return false;
  if (CORE_CATEGORIES.has(category) || category === 'footwear' || category === 'outerwear') return true;
  return category === 'accessories' && BAG_PATTERN.test(item.name);
}
