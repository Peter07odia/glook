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
const GARMENT_WORD = /\b(?:tops?|shirts?|blouses?|tees?|tanks?|camis?|bras?|bralettes?|sweaters?|hoodies?|jackets?|blazers?|cardigans?|vests?|coats?|pants|trousers?|jeans?|skirts?|shorts|leggings?|joggers?)\b/g;
/** Joiners between two garments: "Shirt and Shorts", "Top & Pants", "Blazer with Shorts", "Jacket + Trousers", "Top, Skirt". */
const JOINER = /\band\b|&|\bwith\b|\+|,/;
/** Single-garment words that undo an automatic outfit_set filing. */
const SINGLE_GARMENT_CATEGORY: Array<[RegExp, WardrobeCategory]> = [
  [/\b(?:jackets?|coats?|blazers?|trench(?:es)?|bombers?|cardigans?|vests?)\b/, 'outerwear'],
  [/\b(?:jeans?|skirts?|trousers?|pants|shorts?)\b/, 'bottoms'],
  [/\b(?:shirts?|tops?|blouses?)\b/, 'tops'],
];
/** One-piece words: a dress, gown or jumpsuit is one garment whatever else the name says ("Blazer Dress"). */
const ONE_PIECE = /\b(?:dress(?:es)?|gowns?|jumpsuits?)\b/;
/** One garment whose name holds two garment words. */
const COMPOUND_GARMENT = /\bshirt[- ]?jackets?\b|\bshackets?\b/g;
/** A layer word before "top" describes the top ("Jacket Top", "Vest Top"); it is one top, not two garments. */
const LAYER_STYLE_TOP = /\b(?:jackets?|vests?|cardigans?)[- ]tops?\b/g;

const singular = (word: string) => word.replace(/(?<!s)s$/, '');

/** Two different garment words with a joiner between them. */
function joinsTwoGarments(text: string): boolean {
  const matches = [...text.matchAll(GARMENT_WORD)];
  for (let i = 0; i < matches.length; i += 1) {
    for (let j = i + 1; j < matches.length; j += 1) {
      if (singular(matches[i][0]) === singular(matches[j][0])) continue;
      const between = text.slice(matches[i].index! + matches[i][0].length, matches[j].index);
      if (JOINER.test(between)) return true;
    }
  }
  return false;
}

/** Garment categories named in a text ("Plaid Blazer Mini Skirt" names outerwear and bottoms). */
function garmentCategoriesIn(text: string): WardrobeCategory[] {
  if (ONE_PIECE.test(text)) return ['dresses'];
  const cleaned = text.replace(LAYER_STYLE_TOP, ' top ').replace(COMPOUND_GARMENT, ' jacket ');
  return SINGLE_GARMENT_CATEGORY.filter(([pattern]) => pattern.test(cleaned)).map(([, category]) => category);
}

/**
 * For an item filed as outfit_set: 'outfit_set' when its name or detected
 * sub-category says it is a set (set words, two garments joined, or garments
 * from two categories); otherwise the single garment named. Null when the
 * text does not settle it.
 */
function categoryOfFiledSet(texts: string[]): WardrobeCategory | null {
  const lower = texts.map(t => t.toLowerCase());
  if (lower.some(t => SET_WORDS.test(t) || joinsTwoGarments(t))) return 'outfit_set';
  const categories = new Set(lower.flatMap(garmentCategoriesIn));
  if (categories.size > 1) return 'outfit_set';
  return categories.size === 1 ? [...categories][0] : null;
}

const USER_CATEGORIES: ReadonlySet<string> = new Set([
  'tops', 'bottoms', 'dresses', 'outerwear', 'footwear', 'accessories', 'outfit_set',
]);

/**
 * Effective category of a stored wardrobe item. A user's category override
 * always wins, then the category read from the item's photo. Otherwise trust category_type when it is a real garment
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
  // The category read from the item's photo (stylist re-tag) beats the stored one.
  const photoCategory = item.style_attributes?.categorization?.stylist?.photoCategory;
  if (typeof photoCategory === 'string' && USER_CATEGORIES.has(photoCategory)) {
    return photoCategory as WardrobeCategory;
  }
  if (item.category_type && item.category_type !== 'outfit_set') {
    return item.category_type as WardrobeCategory;
  }

  const categorization = item.style_attributes?.categorization;
  const subCategory = typeof categorization?.detectedSubCategory === 'string' ? categorization.detectedSubCategory : '';
  const description = item.ai_analysis?.description
    ?? (typeof categorization?.description === 'string' ? categorization.description : undefined);
  const textDetection = detectOutfitSetFromText({
    name: item.name,
    category: item.category_type,
    subCategory,
    description,
  });
  if (textDetection.isSet) return 'outfit_set';

  const extractedAsSet = item.style_attributes?.extraction?.kind === 'set';
  if (item.category_type === 'outfit_set' || extractedAsSet) {
    const fromText = categoryOfFiledSet([item.name, subCategory].filter(Boolean));
    if (fromText) return fromText;
  }
  if (extractedAsSet) return 'outfit_set';

  return inferCategory(item.name);
}
