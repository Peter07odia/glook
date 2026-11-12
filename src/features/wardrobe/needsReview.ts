/** Items whose stylist attributes Gem is unsure about and the user should confirm. */
import type { SavedWardrobeItem } from '../../services/searchItemToWardrobeService';
import { normalizeModelStylist, resolveStylistAttributes } from '../stylist/attributes/resolve';

const LOW_CONFIDENCE = 0.6;
const GENDERED_CATEGORIES = new Set(['tops', 'bottoms', 'dresses', 'footwear']);

export function needsStylistReview(item: SavedWardrobeItem): boolean {
  const overrides = (item.attribute_overrides ?? {}) as Record<string, unknown>;
  if (typeof overrides.formality === 'number') return false;

  const { confidence } = normalizeModelStylist(item.style_attributes?.categorization?.stylist);
  if (confidence !== undefined && confidence < LOW_CONFIDENCE) return true;

  const category = item.category_override ?? item.category_type;
  return (
    !!category &&
    GENDERED_CATEGORIES.has(category) &&
    resolveStylistAttributes(item).effectiveGender === 'unknown'
  );
}

export function countNeedsReview(items: SavedWardrobeItem[]): number {
  return items.filter(needsStylistReview).length;
}
