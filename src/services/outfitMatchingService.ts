import type { OutfitItem, PlannedOutfit, WardrobeCategory } from '../features/planner/types';
import {
  buildPlannerFindQueries,
  buildSimilarItemQueries,
  shortlistSearchResultsForVisualReview,
} from '../features/chat/searchCategoryFilter';
import { wardrobeItemCategory } from '../features/chat/categoryInference';
import { accessoryKindFromText, accessoryKindInfo, accessoryKindOf, type AccessoryKind } from '../features/wardrobe/accessoryKind';
import { googleSearchService, type SearchResult } from './search/GoogleSearchService';
import type { SavedWardrobeItem } from './searchItemToWardrobeService';

export interface OutfitMatchRequest {
  outfit: PlannedOutfit;
  targetCategory: WardrobeCategory;
  targetIndex?: number;
  genderToken?: 'men' | 'women' | null;
  excludedProductKeys?: string[];
  refresh?: boolean;
  /** Full saved wardrobe analysis is used for fast, item-specific matching. */
  wardrobeItems?: SavedWardrobeItem[];
  /**
   * Swapping a piece: search for pieces like the target item itself (its type,
   * colour, material). Without it (filling an empty slot) the search matches
   * the rest of the outfit.
   */
  similarToTarget?: boolean;
  /**
   * Accessories only: the kind to match (bag, sunglasses …). Defaults to the
   * kind of the item being swapped, so a bag is swapped for a bag.
   */
  accessoryKind?: AccessoryKind | null;
  /** Most picks to return (default 6). */
  maxResults?: number;
  /**
   * Stop trying the broader backup queries once this many picks are found
   * (default maxResults); each query is a paid search.
   */
  enoughResults?: number;
}

/**
 * The search's biggest batch per call. Google Shopping returns about 40 per
 * call with no paging, plus Amazon; the fashion-search function caps at 60.
 * "More" in the app reveals these, it never searches again.
 */
const SEARCH_BATCH = 60;

export interface OutfitWebMatchResponse {
  results: SearchResult[];
  quality: 'visual' | 'metadata';
  queries: string[];
}

const CATEGORY_LABELS: Record<WardrobeCategory, string> = {
  accessories: 'accessory',
  bottoms: 'bottoms',
  dresses: 'dress',
  footwear: 'shoes',
  outfit_set: 'matching set',
  outerwear: 'outerwear',
  tops: 'top',
};

function productKey(result: Pick<SearchResult, 'id' | 'url' | 'productId'>): string {
  return result.productId || result.url || result.id;
}

function normalizedName(value: string | null | undefined): string {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function textList(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  const values = value.filter((entry): entry is string => typeof entry === 'string' && Boolean(entry.trim()));
  return values.length ? values.join(' ') : undefined;
}

function savedItemFor(item: OutfitItem, wardrobeItems?: SavedWardrobeItem[]): SavedWardrobeItem | undefined {
  return wardrobeItems?.find(candidate => candidate.id === item.wardrobeItemId)
    || wardrobeItems?.find(candidate => candidate.id === item.id)
    || wardrobeItems?.find(candidate => normalizedName(candidate.name) === normalizedName(item.name));
}

/** The accessory kind a request is about: given, else the swapped item's. */
function requestAccessoryKind(request: OutfitMatchRequest, wardrobeItems?: SavedWardrobeItem[]): AccessoryKind | null {
  if (request.targetCategory !== 'accessories') return null;
  if (request.accessoryKind) return request.accessoryKind;
  const target = request.targetIndex !== undefined ? request.outfit.items[request.targetIndex] : undefined;
  if (!target) return null;
  const saved = savedItemFor(target, wardrobeItems);
  return (saved ? accessoryKindOf(saved) : null) ?? accessoryKindFromText(target.name);
}

/** The swapped piece's own type, colour and materials, from its photo analysis. */
function similarItemFacts(item: OutfitItem, wardrobeItems?: SavedWardrobeItem[]) {
  const saved = savedItemFor(item, wardrobeItems);
  const categorization = saved?.style_attributes?.categorization;
  const analysis = saved?.ai_analysis || saved?.style_attributes?.ai_analysis || categorization?.analysis;
  const subCategory = categorization?.detectedSubCategory || analysis?.subCategory;
  if (typeof subCategory !== 'string' || !subCategory.trim()) return null;
  const colors = categorization?.colors || analysis?.colors;
  const materials = (categorization?.materials || analysis?.materials || item.styleMetadata?.materials) as unknown;
  return {
    subCategory,
    color: (colors?.primary as string | undefined) || item.styleMetadata?.primaryColor || null,
    materials: Array.isArray(materials) ? materials.filter((m): m is string => typeof m === 'string') : [],
  };
}

function richWardrobeValues(item: OutfitItem, wardrobeItems?: SavedWardrobeItem[]): Array<string | null | undefined> {
  const saved = savedItemFor(item, wardrobeItems);
  const categorization = saved?.style_attributes?.categorization;
  const analysis = saved?.ai_analysis
    || saved?.style_attributes?.ai_analysis
    || categorization?.analysis;
  const colors = analysis?.colors || categorization?.colors;
  const layering = analysis?.layeringAttributes || categorization?.layeringAttributes;

  return [
    item.name,
    item.styleMetadata?.primaryColor,
    item.styleMetadata?.secondaryColor,
    item.styleMetadata?.materials?.join(' '),
    item.styleMetadata?.patterns?.join(' '),
    item.styleMetadata?.styles?.join(' '),
    item.styleMetadata?.fitType,
    item.styleMetadata?.occasions?.join(' '),
    saved?.name,
    saved?.brand,
    analysis?.description,
    analysis?.subCategory,
    analysis?.dressType,
    colors?.primary,
    colors?.secondary,
    textList(colors?.accents),
    textList(analysis?.materials || categorization?.materials),
    textList(analysis?.patterns || categorization?.patterns),
    textList(analysis?.styles || categorization?.styles),
    analysis?.fitType || categorization?.fitType,
    textList(analysis?.occasions || categorization?.occasions),
    textList(analysis?.seasons || categorization?.seasons),
    layering?.layeringCategory,
    layering?.layeringReasoning,
  ];
}

export function buildOutfitMatchingContext(
  outfit: PlannedOutfit,
  targetIndex?: number,
  wardrobeItems?: SavedWardrobeItem[],
): { baseItems: OutfitItem[]; values: Array<string | null | undefined>; text: string } {
  const baseItems = outfit.items.filter((_, index) => index !== targetIndex);
  const values: Array<string | null | undefined> = [
    outfit.occasions?.join(' '),
    outfit.weatherNote,
    ...baseItems.flatMap(item => richWardrobeValues(item, wardrobeItems)),
  ];
  return { baseItems, values, text: values.filter(Boolean).join(' ') };
}

function inferFormality(context: string): string {
  if (/\b(formal|evening|wedding|cocktail|gown|party|date|bodycon|backless|ruched|mini dress)\b/i.test(context)) {
    return 'dressy';
  }
  if (/\b(business|office|professional|meeting|interview|tailored)\b/i.test(context)) {
    return 'business';
  }
  if (/\b(athletic|athleisure|gym|workout|running|joggers?|hoodie|streetwear)\b/i.test(context)) {
    return 'sporty';
  }
  return 'casual';
}

class OutfitMatchingService {
  async findWebMatches(request: OutfitMatchRequest): Promise<OutfitWebMatchResponse> {
    const context = buildOutfitMatchingContext(request.outfit, request.targetIndex, request.wardrobeItems);
    const target = CATEGORY_LABELS[request.targetCategory];
    // Swapping a piece: search for pieces like it; its own facts also lead the ranking.
    const targetItem = request.targetIndex !== undefined ? request.outfit.items[request.targetIndex] : undefined;
    const similar = request.similarToTarget && targetItem ? similarItemFacts(targetItem, request.wardrobeItems) : null;
    const rankingValues = similar && targetItem
      ? [...richWardrobeValues(targetItem, request.wardrobeItems), ...context.values]
      : context.values;
    // An accessory with no type to copy searches for its kind ("necklace"), never "accessory".
    const kind = requestAccessoryKind(request, request.wardrobeItems);
    const queries = similar
      ? buildSimilarItemQueries({ genderToken: request.genderToken, ...similar })
      : buildPlannerFindQueries({
        target: kind ? accessoryKindInfo(kind).noun : target,
        expectedCategory: kind ? undefined : request.targetCategory,
        genderToken: request.genderToken,
        matchingContext: context.values,
      });
    const excluded = new Set(request.excludedProductKeys || []);
    const maxResults = request.maxResults ?? 6;
    const collected: SearchResult[] = [];
    const seen = new Set<string>();

    // This is an explicit shopping action. Do not reuse phone/server cache
    // entries here: a user who taps Search web or Refresh expects current,
    // different marketplace options for this exact outfit context. Every
    // fallback query gets a chance because the category shortlist filter can
    // leave the precise query with only one or two survivors.
    for (const query of queries) {
      const raw = await googleSearchService.searchFashionItems(query, {
        // At least 12 (the old default), at most the search's biggest batch.
        limit: Math.min(SEARCH_BATCH, Math.max(12, maxResults)),
        cacheEnabled: false,
        cacheMode: 'refresh',
        surface: 'planner-match',
        matchContext: {
          category: request.targetCategory,
          gender: request.genderToken,
          occasion: request.outfit.occasions?.join(' '),
          formality: inferFormality(rankingValues.filter(Boolean).join(' ')),
        },
      });
      const hinted = raw.map(result => ({
        ...result,
        plannerCategoryHint: request.targetCategory,
      }));
      const ranked = shortlistSearchResultsForVisualReview(hinted, request.targetCategory, rankingValues);
      for (const result of ranked) {
        const key = productKey(result);
        if (excluded.has(key) || seen.has(key)) continue;
        seen.add(key);
        collected.push(result);
      }
      if (collected.length >= (request.enoughResults ?? maxResults)) break;
    }

    return {
      results: collected.slice(0, maxResults),
      quality: 'metadata',
      queries,
    };
  }

  async rankWardrobeMatches(
    request: OutfitMatchRequest,
    wardrobeItems: SavedWardrobeItem[],
  ): Promise<SavedWardrobeItem[]> {
    const context = buildOutfitMatchingContext(request.outfit, request.targetIndex, wardrobeItems);
    const expectedGender = request.genderToken === 'women' ? 'female' : request.genderToken === 'men' ? 'male' : null;
    const kind = requestAccessoryKind(request, wardrobeItems);
    const categoryCandidates = wardrobeItems.filter(item => {
      if (wardrobeItemCategory(item) !== request.targetCategory) return false;
      // A bag is swapped for a bag, sunglasses for sunglasses.
      if (kind && accessoryKindOf(item) !== kind) return false;
      if (!expectedGender || !item.gender_target || item.gender_target === 'unknown' || item.gender_target === 'unisex') return true;
      return item.gender_target === expectedGender;
    });
    const byId = new Map(categoryCandidates.map(item => [item.id, item]));
    const searchable = categoryCandidates.map(item => {
      const categorization = item.style_attributes?.categorization;
      return {
        id: item.id,
        title: item.name,
        brand: item.brand || '',
        image: item.flat_lay_url || item.image_url,
        url: item.original_url || `wardrobe://${item.id}`,
        description: [
          CATEGORY_LABELS[request.targetCategory],
          item.ai_analysis?.description,
          categorization?.colors?.primary,
          categorization?.colors?.secondary,
          categorization?.styles?.join(' '),
          categorization?.occasions?.join(' '),
        ].filter(Boolean).join(' '),
        plannerCategoryHint: request.targetCategory,
      } as SearchResult;
    });
    const ranked = shortlistSearchResultsForVisualReview(searchable, request.targetCategory, context.values).slice(0, 12);
    return ranked
      .map(result => byId.get(result.id))
      .filter((item): item is SavedWardrobeItem => Boolean(item));
  }
}

export const outfitMatchingService = new OutfitMatchingService();
