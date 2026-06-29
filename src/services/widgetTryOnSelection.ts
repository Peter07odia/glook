import { validateOutfit } from '../features/chat/outfitValidator';
import type { OutfitItem, PlannedOutfit, WardrobeCategory } from '../features/planner/types';

const TRY_ON_CATEGORIES = new Set<WardrobeCategory>([
  'tops', 'bottoms', 'dresses', 'outerwear', 'footwear',
]);

export interface WidgetTryOnSelection {
  items: OutfitItem[];
  canGenerate: boolean;
  missingSlots: string[];
}

export function selectWidgetTryOnItems(outfit: PlannedOutfit): WidgetTryOnSelection {
  const items = outfit.items.filter(item => {
    if (!item.category || !TRY_ON_CATEGORIES.has(item.category)) return false;
    if (item.source === 'wardrobe') return Boolean(item.wardrobeItemId || item.ownershipSource === 'owned');
    return item.source === 'suggestion' && item.acceptedSuggestion === true;
  });
  const validation = validateOutfit(items);
  return {
    items,
    canGenerate: validation.missingSlots.length === 0 && validation.duplicateSlots.length === 0,
    missingSlots: validation.missingSlots,
  };
}
