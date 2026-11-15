import { inferCategory } from '../chat/categoryInference';
import type { OutfitItem, PlannedOutfit } from './types';

export function normalizeOutfitItem(item: OutfitItem): OutfitItem {
  const category = item.category || inferCategory(item.name);
  const acceptedSuggestion = item.source === 'suggestion'
    ? item.acceptedSuggestion === true
    : false;

  return {
    ...item,
    category,
    acceptedSuggestion,
    ownershipSource: item.source === 'wardrobe'
      ? 'owned'
      : acceptedSuggestion
        ? 'accepted_suggestion'
        : item.ownershipSource,
  };
}

export function normalizePlannedOutfit(outfit: PlannedOutfit): PlannedOutfit {
  return {
    ...outfit,
    items: Array.isArray(outfit.items) ? outfit.items.map(normalizeOutfitItem) : [],
    transitionItems: outfit.transitionItems?.map(normalizeOutfitItem),
    ...(outfit.optionalLayer ? { optionalLayer: normalizeOutfitItem(outfit.optionalLayer) } : {}),
  };
}
