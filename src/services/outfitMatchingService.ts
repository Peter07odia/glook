import type { OutfitItem, PlannedOutfit, WardrobeCategory } from '../features/planner/types';
import {
  buildPlannerFindQueries,
  shortlistSearchResultsForVisualReview,
} from '../features/chat/searchCategoryFilter';
import { wardrobeItemCategory } from '../features/chat/categoryInference';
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
}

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

function richWardrobeValues(item: OutfitItem, wardrobeItems?: SavedWardrobeItem[]): Array<string | null | undefined> {
  const saved = wardrobeItems?.find(candidate => candidate.id === item.wardrobeItemId)
    || wardrobeItems?.find(candidate => candidate.id === item.id)
    || wardrobeItems?.find(candidate => normalizedName(candidate.name) === normalizedName(item.name));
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
    const queries = buildPlannerFindQueries({
      target,
      expectedCategory: request.targetCategory,
      genderToken: request.genderToken,
      matchingContext: context.values,
    });
    const excluded = new Set(request.excludedProductKeys || []);
    const collected: SearchResult[] = [];
    const seen = new Set<string>();

    // This is an explicit shopping action. Do not reuse phone/server cache
    // entries here: a user who taps Search web or Refresh expects current,
    // different marketplace options for this exact outfit context. Every
    // fallback query gets a chance because the category shortlist filter can
    // leave the precise query with only one or two survivors.
    for (const query of queries) {
      const raw = await googleSearchService.searchFashionItems(query, {
        limit: 12,
        cacheEnabled: false,
        cacheMode: 'refresh',
        surface: 'planner-match',
        matchContext: {
          category: request.targetCategory,
          gender: request.genderToken,
          occasion: request.outfit.occasions?.join(' '),
          formality: inferFormality(context.text),
        },
      });
      const hinted = raw.map(result => ({
        ...result,
        plannerCategoryHint: request.targetCategory,
      }));
      const ranked = shortlistSearchResultsForVisualReview(hinted, request.targetCategory, context.values);
      for (const result of ranked) {
        const key = productKey(result);
        if (excluded.has(key) || seen.has(key)) continue;
        seen.add(key);
        collected.push(result);
      }
      if (collected.length >= 6) break;
    }

    return {
      results: collected.slice(0, 6),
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
    const categoryCandidates = wardrobeItems.filter(item => {
      if (wardrobeItemCategory(item) !== request.targetCategory) return false;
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
