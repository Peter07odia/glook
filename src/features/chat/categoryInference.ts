/**
 * Shared garment-category inference from an item name.
 * Order matters: one-piece and outerwear words win over fabric/top words
 * ("shirt dress" is a dress, "knit cardigan" is outerwear).
 */

export type WardrobeCategory =
  | 'tops'
  | 'bottoms'
  | 'outerwear'
  | 'dresses'
  | 'footwear'
  | 'accessories';

export function inferCategory(name: string): WardrobeCategory | undefined {
  const lower = name.toLowerCase();
  if (/\b(dress|gown|jumpsuit|romper)\b/.test(lower)) return 'dresses';
  if (/\b(jacket|coat|blazer|cardigan|vest|parka|trench)\b/.test(lower)) return 'outerwear';
  // Nouns are optionally plural (s?) — product titles often use the singular
  // ("Baggy Fit Jean", "Ankle Boot", "Leather Loafer"). 'flats' and 'oxfords'
  // stay plural-only: their singular ("flat", "oxford") is an adjective/shirt
  // word that would mis-match (e.g. "Oxford Shirt", "flat-front chino").
  if (/\b(shoes?|sneakers?|boots?|sandals?|loafers?|heels?|flats|oxfords|trainers?)\b/.test(lower)) return 'footwear';
  if (/\b(pants|jeans?|trousers?|chinos?|shorts|skirts?|leggings?|joggers?)\b/.test(lower)) return 'bottoms';
  if (/\b(shirt|top|blouse|tee|t-shirt|sweater|hoodie|polo|tank|turtleneck|camisole|bodysuit)\b/.test(lower)) return 'tops';
  if (/\b(bag|hat|cap|belt|scarf|watch|sunglasses|jewelry|necklace|bracelet|earrings?|purse|handbag|tote|clutch|gloves|tie)\b/.test(lower)) return 'accessories';
  return undefined;
}

/**
 * Effective category of a stored wardrobe item: trust category_type when it is
 * a real garment category; 'outfit_set' rows and missing values fall back to
 * name inference. Single source of truth for matching AND swap filtering.
 */
export function wardrobeItemCategory(item: {
  category_type?: string | null;
  name: string;
}): WardrobeCategory | undefined {
  if (item.category_type && item.category_type !== 'outfit_set') {
    return item.category_type as WardrobeCategory;
  }
  return inferCategory(item.name);
}
