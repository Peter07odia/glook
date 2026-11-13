/**
 * Shared garment-category inference from an item name.
 * Order matters: one-piece and outerwear words win over fabric/top words
 * ("shirt dress" is a dress, "knit cardigan" is outerwear).
 */

import type { WardrobeCategory } from '../planner/types';
import { detectOutfitSetFromText } from '../../services/itemSetDetection';
export type { WardrobeCategory } from '../planner/types';

export function inferCategory(name: string): WardrobeCategory | undefined {
  const lower = name.toLowerCase();
  if (/\b(dress|gown|jumpsuit|romper)\b/.test(lower)) return 'dresses';
  if (/\b(jacket|coat|blazer|cardigan|vest|parka|trench)\b/.test(lower)) return 'outerwear';
  // Nouns are optionally plural (s?) — product titles often use the singular
  // ("Baggy Fit Jean", "Ankle Boot", "Leather Loafer"). 'flats' and 'oxfords'
  // stay plural-only: their singular ("flat", "oxford") is an adjective/shirt
  // word that would mis-match (e.g. "Oxford Shirt", "flat-front chino").
  if (/\b(shoes?|sneakers?|boots?|sandals?|loafers?|heels?|flats|oxfords|trainers?|pumps?|mules?|slides?|slippers?|wedges?)\b/.test(lower)) return 'footwear';
  if (/\b(pants|jeans?|trousers?|chinos?|shorts|skirts?|leggings?|joggers?)\b/.test(lower)) return 'bottoms';
  if (/\b(shirt|top|blouse|tee|t-shirt|sweater|hoodie|polo|tank|turtleneck|camisole|bodysuit)\b/.test(lower)) return 'tops';
  if (/\b(bag|hat|cap|belt|scarf|watch|sunglasses|jewelry|necklace|bracelet|earrings?|purse|handbag|tote|clutch|gloves|tie)\b/.test(lower)) return 'accessories';
  return undefined;
}

/** Words that say an item really is a coordinated set. */
const SET_WORDS = /\bsets?\b|\bco[-\s]?ords?\b|\b(?:two|2)[-\s]?piece\b|\bconjunto\b|\bmatching\b|\bsuits?\b|\btracksuits?\b/;
const GARMENT = '(?:tops?|shirts?|blouses?|tees?|tanks?|camis?|bras?|bralettes?|sweaters?|hoodies?|jackets?|blazers?|cardigans?|vests?|coats?|pants|trousers?|jeans?|skirts?|shorts|leggings?|joggers?)';
/** Two garments joined by "and" or "&": "Linen Shirt and Shorts". */
const JOINED_GARMENTS = new RegExp(`\\b${GARMENT}\\b.*(?:\\band\\b|&).*\\b${GARMENT}\\b`);
/** Single-garment words that undo an automatic outfit_set filing. */
const SINGLE_GARMENT_CATEGORY: Array<[RegExp, WardrobeCategory]> = [
  [/\b(?:jackets?|coats?|blazers?|trench(?:es)?|bombers?|cardigans?|vests?)\b/, 'outerwear'],
  [/\b(?:jeans?|skirts?|trousers?|pants)\b/, 'bottoms'],
  [/\b(?:shirts?|tops?|blouses?)\b/, 'tops'],
];

/**
 * For an item filed as outfit_set: the single garment its name or detected
 * sub-category names, unless either text says it is a set. Null when the
 * text does not settle it.
 */
function singleGarmentOfMisfiledSet(texts: string[]): WardrobeCategory | null {
  const lower = texts.map(t => t.toLowerCase());
  if (lower.some(t => SET_WORDS.test(t) || JOINED_GARMENTS.test(t))) return null;
  for (const [pattern, category] of SINGLE_GARMENT_CATEGORY) {
    if (lower.some(t => pattern.test(t))) return category;
  }
  return null;
}

const USER_CATEGORIES: ReadonlySet<string> = new Set([
  'tops', 'bottoms', 'dresses', 'outerwear', 'footwear', 'accessories', 'outfit_set',
]);

/**
 * Effective category of a stored wardrobe item. A user's category override
 * always wins. Otherwise trust category_type when it is a real garment
 * category; 'outfit_set' rows and missing values fall back to text: a single
 * named garment (a jacket the model filed as a set) is that garment, and a
 * set keeps its set category. Single source of truth for matching AND swap
 * filtering.
 */
export function wardrobeItemCategory(item: {
  category_type?: string | null;
  category_override?: string | null;
  name: string;
  ai_analysis?: { description?: string | null } | null;
  style_attributes?: Record<string, any> | null;
}): WardrobeCategory | undefined {
  if (item.category_override && USER_CATEGORIES.has(item.category_override)) {
    return item.category_override as WardrobeCategory;
  }
  if (item.category_type && item.category_type !== 'outfit_set') {
    return item.category_type as WardrobeCategory;
  }

  const subCategory = item.style_attributes?.categorization?.detectedSubCategory;
  const texts = [item.name, typeof subCategory === 'string' ? subCategory : ''].filter(Boolean);
  const extractedAsSet = item.style_attributes?.extraction?.kind === 'set';
  if (item.category_type === 'outfit_set' || extractedAsSet) {
    const single = singleGarmentOfMisfiledSet(texts);
    if (single) return single;
  }

  const textDetection = detectOutfitSetFromText({
    name: item.name,
    category: item.category_type,
    description: item.ai_analysis?.description,
  });
  if (extractedAsSet || textDetection.isSet) {
    return 'outfit_set';
  }

  return inferCategory(item.name);
}
