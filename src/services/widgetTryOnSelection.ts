import { validateOutfit } from '../features/chat/outfitValidator';
import type { OutfitItem, PlannedOutfit, WardrobeCategory } from '../features/planner/types';

const TRY_ON_CATEGORIES = new Set<WardrobeCategory>([
  'tops', 'bottoms', 'outfit_set', 'dresses', 'outerwear', 'footwear',
]);

export interface WidgetTryOnSelection {
  items: OutfitItem[];
  canGenerate: boolean;
  missingSlots: string[];
  duplicateSlots: string[];
  missingImageItems: string[];
}

export function selectWidgetTryOnItems(outfit: PlannedOutfit): WidgetTryOnSelection {
  const items = outfit.items.filter(item => {
    if (!item.category || !TRY_ON_CATEGORIES.has(item.category)) return false;
    if (item.source === 'wardrobe') return Boolean(item.wardrobeItemId || item.ownershipSource === 'owned');
    return item.source === 'suggestion' && item.acceptedSuggestion === true;
  });
  const validation = validateOutfit(items);
  const missingImageItems = items
    .filter(item => typeof item.image !== 'string' || item.image.trim().length === 0)
    .map(item => item.name || 'Unnamed item');
  return {
    items,
    canGenerate:
      validation.missingSlots.length === 0
      && validation.duplicateSlots.length === 0
      && missingImageItems.length === 0,
    missingSlots: validation.missingSlots,
    duplicateSlots: validation.duplicateSlots,
    missingImageItems,
  };
}

export function buildWidgetTryOnFingerprint(outfit: PlannedOutfit): string {
  const selected = selectWidgetTryOnItems(outfit).items.map(item => ({
    category: item.category || null,
    id: item.wardrobeItemId || item.id,
    image: item.image || null,
    source: item.source,
    acceptedSuggestion: item.acceptedSuggestion === true,
  }));

  selected.sort((left, right) => {
    const leftKey = `${left.category || ''}:${left.id || ''}`;
    const rightKey = `${right.category || ''}:${right.id || ''}`;
    return leftKey.localeCompare(rightKey);
  });

  return JSON.stringify(selected);
}
