import type { SearchResult } from '../../services/search/GoogleSearchService';
import type { WardrobeCategory } from '../planner/types';
import { wardrobeItemCategory } from './categoryInference';

export function buildPlannerFindQuery(input: {
  target: string;
  expectedCategory?: WardrobeCategory;
  genderToken?: 'men' | 'women' | null;
  matchingContext?: Array<string | null | undefined>;
}): string {
  return buildPlannerFindQueries(input)[0];
}

/**
 * Shopping providers work more reliably with short product searches. Return a
 * precise query first, followed by broader category-safe fallbacks.
 */
export function buildPlannerFindQueries(input: {
  target: string;
  expectedCategory?: WardrobeCategory;
  genderToken?: 'men' | 'women' | null;
  matchingContext?: Array<string | null | undefined>;
}): string[] {
  const categoryTarget: Partial<Record<WardrobeCategory, string>> = {
    accessories: 'accessory',
    bottoms: 'bottoms',
    dresses: 'dress',
    footwear: 'shoes',
    outfit_set: 'matching two-piece outfit set',
    outerwear: 'outerwear',
    tops: 'top',
  };
  const searchTarget = input.expectedCategory
    ? categoryTarget[input.expectedCategory] || input.target
    : input.target === 'set'
      ? 'matching two-piece outfit set'
      : input.target;
  const genderTarget = input.genderToken === 'women'
    ? "women's"
    : input.genderToken === 'men'
      ? "men's"
      : '';
  const context = (input.matchingContext || []).filter(Boolean).join(' ').trim();
  const compatibilityTarget = buildCompatibilityTarget(searchTarget, input.expectedCategory, context);
  const contextColors = extractColors(context);
  const contextHint = buildContextHint(input.expectedCategory, context);
  const primary = [genderTarget, ...contextColors.slice(0, 1), compatibilityTarget, contextHint]
    .filter(Boolean)
    .join(' ')
    .trim();
  const broadTarget = buildBroadTarget(searchTarget, input.expectedCategory, context);
  const broad = [genderTarget, broadTarget].filter(Boolean).join(' ').trim();
  const categoryFallback = [genderTarget, searchTarget].filter(Boolean).join(' ').trim();

  return [...new Set([primary, broad, categoryFallback].filter(Boolean))];
}

/**
 * Queries for "Find similar online" when swapping a piece: the piece itself
 * (its type, colour and material from the photo analysis), then broader. The
 * rest of the outfit is for ranking, not for the query.
 */
export function buildSimilarItemQueries(input: {
  genderToken?: 'men' | 'women' | null;
  /** The piece's type, e.g. "platform mule sandal". */
  subCategory: string;
  color?: string | null;
  materials?: string[];
}): string[] {
  const gender = input.genderToken === 'women' ? "women's" : input.genderToken === 'men' ? "men's" : '';
  const type = input.subCategory.trim().toLowerCase();
  const words = new Set(type.split(/\s+/));
  // Colour and one material that the type does not already say ("leather boots").
  const extra = [input.color, ...(input.materials ?? []).slice(0, 1)]
    .map(v => (v ?? '').trim().toLowerCase())
    .filter(v => v && !v.split(/\s+/).every(w => words.has(w)));
  const unique = [...new Set(extra)];
  const join = (...parts: string[]) => parts.filter(Boolean).join(' ').trim();
  const lastWord = type.split(/\s+/).pop() ?? type;
  return [...new Set([
    join(gender, ...unique, type),
    join(gender, ...unique.slice(1), type),
    join(gender, type),
    join(gender, lastWord),
  ].filter(Boolean))];
}

const DRESS_CONTEXT = /\b(dress|gown|jumpsuit|romper)\b/i;
const DRESSY_CONTEXT = /\b(gown|cocktail|party|evening|formal|wedding|date|backless|ruched|lace|satin|silk|bodycon|mini dress|glam|romantic|elegant|faux leather|pu leather|leather|glossy)\b/i;
const CASUAL_DRESS_CONTEXT = /\b(casual|sundress|shirt dress|t-shirt dress|denim dress|day dress|beach|brunch)\b/i;
const EDGE_DRESS_CONTEXT = /\b(faux leather|pu leather|leather|bodycon|sleek|glossy|edgy)\b/i;
const ROMANTIC_DRESS_CONTEXT = /\b(lace|floral|romantic|soft|ruffle|satin|silk)\b/i;
const SPORTY_CONTEXT = /\b(sporty|athletic|athleisure|gym|workout|running|joggers?|hoodie|sweatpants?|tracksuit|streetwear)\b/i;
const BUSINESS_CONTEXT = /\b(business|office|professional|interview|meeting|tailored|blazer|suit)\b/i;
const ATHLETIC_FOOTWEAR = /\b(air\s*max|running|trainer|sneaker|athletic|basketball|sport|gym|nike|adidas|new balance|puma|reebok|hoka|asics|brooks|skechers|saucony|salomon|merrell|under armour|on cloud|cloudrunner|cloudswift|cloudmonster)\b/i;
const DRESS_FOOTWEAR = /\b(heels?|pumps?|slingbacks?|strappy|dress sandals?|mules?|ballet flats?|mary janes?|pointed[- ]toe|stilettos?|kitten heels?|court shoes?|d'orsay|ankle strap|peep[- ]toe)\b/i;
const CASUAL_DRESS_FOOTWEAR = /\b(flats?|sandals?|espadrilles?|wedges?|ankle boots?|loafers?)\b/i;
const BUSINESS_FOOTWEAR = /\b(loafer|pump|slingback|oxford|derby|court heel|pointed)\b/i;
const COLOR_WORDS = /\b(black|white|ivory|cream|beige|tan|camel|brown|grey|gray|silver|gold|navy|blue|teal|green|olive|red|burgundy|maroon|pink|rose|purple|lilac|orange|yellow)\b/gi;

function extractColors(context: string): string[] {
  return [...new Set((context.match(COLOR_WORDS) || []).map(color => color.toLowerCase()))];
}

function buildContextHint(
  expectedCategory: WardrobeCategory | undefined,
  context: string,
): string | null {
  if (expectedCategory === 'footwear') {
    if (DRESS_CONTEXT.test(context) && !SPORTY_CONTEXT.test(context)) return 'for a dress';
    if (SPORTY_CONTEXT.test(context) && !DRESSY_CONTEXT.test(context)) return 'for a sporty outfit';
    if (BUSINESS_CONTEXT.test(context)) return 'for a work outfit';
  }
  if (expectedCategory === 'outerwear' && DRESS_CONTEXT.test(context)) return 'for a dress';
  return null;
}

function buildBroadTarget(
  searchTarget: string,
  expectedCategory: WardrobeCategory | undefined,
  context: string,
): string {
  if (expectedCategory === 'footwear') {
    if (EDGE_DRESS_CONTEXT.test(context) && DRESS_CONTEXT.test(context)) {
      return 'slingback heels strappy sandals';
    }
    if (ROMANTIC_DRESS_CONTEXT.test(context) && DRESS_CONTEXT.test(context)) {
      return 'strappy sandals kitten heels';
    }
    if (DRESSY_CONTEXT.test(context) && !SPORTY_CONTEXT.test(context)) {
      return 'heels pumps slingbacks dress shoes';
    }
    if (SPORTY_CONTEXT.test(context) && !DRESSY_CONTEXT.test(context)) {
      return 'fashion sneakers trainers';
    }
    if (BUSINESS_CONTEXT.test(context)) return 'loafers pumps work shoes';
    if (DRESS_CONTEXT.test(context)) return 'ballet flats sandals low heels dress shoes';
  }
  if (expectedCategory === 'outerwear') return 'blazer jacket cardigan outerwear';
  return searchTarget;
}

function buildCompatibilityTarget(
  searchTarget: string,
  expectedCategory: WardrobeCategory | undefined,
  context: string,
): string {
  if (expectedCategory !== 'footwear') return searchTarget;
  const dressy = DRESSY_CONTEXT.test(context);
  const casualDress = DRESS_CONTEXT.test(context) && CASUAL_DRESS_CONTEXT.test(context);
  const sporty = SPORTY_CONTEXT.test(context);
  if (EDGE_DRESS_CONTEXT.test(context) && DRESS_CONTEXT.test(context) && !sporty) {
    return 'pointed toe pumps ankle strap stiletto heels';
  }
  if (ROMANTIC_DRESS_CONTEXT.test(context) && DRESS_CONTEXT.test(context) && !sporty) {
    return 'slingback kitten heels strappy sandals';
  }
  if (dressy && !casualDress && !sporty) return 'pointed toe pumps slingback heels';
  if (sporty && !dressy) return 'stylish sneakers';
  if (BUSINESS_CONTEXT.test(context)) return 'polished loafers';
  if (DRESS_CONTEXT.test(context)) return 'flats sandals low heels';
  return searchTarget;
}

/**
 * Planner "Find" actions are category-specific. Keep only results that can be
 * identified as the requested garment type; an empty list is safer than
 * showing a dress in a shoes picker.
 */
export function filterSearchResultsForCategory(
  results: SearchResult[],
  expectedCategory: WardrobeCategory | undefined,
): SearchResult[] {
  if (!expectedCategory) return results;

  return results.filter(result => {
    const searchableText = [result.title, result.description, result.url]
      .filter(Boolean)
      .join(' ');
    const inferred = wardrobeItemCategory({ name: searchableText });
    return inferred === expectedCategory
      || (!inferred && result.plannerCategoryHint === expectedCategory);
  });
}

/**
 * Keep visually reviewable candidates, including products with vague model
 * names. Obvious hard mismatches are removed before images are sent to AI.
 */
export function shortlistSearchResultsForVisualReview(
  results: SearchResult[],
  expectedCategory: WardrobeCategory | undefined,
  matchingContext: Array<string | null | undefined>,
): SearchResult[] {
  const categoryMatches = filterSearchResultsForCategory(results, expectedCategory);
  if (expectedCategory !== 'footwear') return categoryMatches;

  const context = matchingContext.filter(Boolean).join(' ');
  const hasDress = DRESS_CONTEXT.test(context);
  const dressy = DRESSY_CONTEXT.test(context);
  const sporty = SPORTY_CONTEXT.test(context);
  const contextColors = extractColors(context);

  return categoryMatches
    .filter(result => {
      const text = [result.title, result.description, result.url].filter(Boolean).join(' ');
      if (hasDress && !sporty && ATHLETIC_FOOTWEAR.test(text)) return false;
      if (sporty && !dressy && DRESS_FOOTWEAR.test(text)) return false;
      return true;
    })
    .map((result, index) => {
      const text = [result.title, result.description, result.url].filter(Boolean).join(' ');
      let score = 0;
      if (dressy && DRESS_FOOTWEAR.test(text)) score += 30;
      if (sporty && ATHLETIC_FOOTWEAR.test(text)) score += 30;
      if (contextColors.some(color => new RegExp(`\\b${color}\\b`, 'i').test(text))) score += 15;
      return { result, score, index };
    })
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(entry => entry.result);
}

export function rankSearchResultsForOutfit(
  results: SearchResult[],
  expectedCategory: WardrobeCategory | undefined,
  matchingContext: Array<string | null | undefined>,
): SearchResult[] {
  const categoryMatches = filterSearchResultsForCategory(results, expectedCategory);
  if (expectedCategory !== 'footwear') return categoryMatches;

  const context = matchingContext.filter(Boolean).join(' ');
  const dressy = DRESSY_CONTEXT.test(context);
  const hasDress = DRESS_CONTEXT.test(context);
  const casualDress = hasDress && CASUAL_DRESS_CONTEXT.test(context);
  const sporty = SPORTY_CONTEXT.test(context);
  const business = BUSINESS_CONTEXT.test(context);
  const contextColors = extractColors(context);

  const compatible = categoryMatches.filter(result => {
    const text = [result.title, result.description, result.url].filter(Boolean).join(' ');
    if (hasDress && !sporty && ATHLETIC_FOOTWEAR.test(text)) return false;
    if (dressy && !casualDress && !sporty && !DRESS_FOOTWEAR.test(text)) return false;
    if (hasDress && !dressy && !sporty && !DRESS_FOOTWEAR.test(text) && !CASUAL_DRESS_FOOTWEAR.test(text)) return false;
    if (sporty && !dressy && DRESS_FOOTWEAR.test(text)) return false;
    return true;
  });

  return compatible
    .map((result, index) => {
      const text = [result.title, result.description, result.url].filter(Boolean).join(' ');
      let score = 0;
      if (dressy && DRESS_FOOTWEAR.test(text)) score += 30;
      if (hasDress && !dressy && CASUAL_DRESS_FOOTWEAR.test(text)) score += 18;
      if (sporty && ATHLETIC_FOOTWEAR.test(text)) score += 30;
      if (business && BUSINESS_FOOTWEAR.test(text)) score += 20;
      if (contextColors.some(color => new RegExp(`\\b${color}\\b`, 'i').test(text))) score += 15;
      return { result, score, index };
    })
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(entry => entry.result);
}
