import { ChatIntent, OutfitCategory, OutfitPlan } from '../types/chat';
import { googleCustomSearchService, SearchResult } from './search';

export interface OutfitSearchSection {
  category: OutfitCategory;
  query: string;
  items: SearchResult[];
}

export interface OutfitSearchOptions {
  maxSections?: number;
  primaryLimit?: number;
  secondaryLimit?: number;
}

const DEFAULT_OPTIONS: Required<OutfitSearchOptions> = {
  maxSections: 4,
  primaryLimit: 6,
  secondaryLimit: 4
};

const normalizeQuery = (parts: string[]): string =>
  parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

const pickDescriptor = (values: string[] = []): string | undefined =>
  values.find(Boolean);

const shouldIncludeBottom = (intent: ChatIntent): boolean => {
  const mainItem = intent.mainItem ?? '';
  if (mainItem.includes('dress') || mainItem.includes('gown') || mainItem.includes('jumpsuit')) {
    return false;
  }
  return true;

};

const shouldIncludeLayer = (intent: ChatIntent): boolean => {
  if (intent.secondaryItems.some((item) => item.includes('blazer') || item.includes('jacket'))) {
    return true;
  }
  if (!intent.occasion) return false;
  return ['work', 'evening event', 'formal'].includes(intent.occasion);
};

const shouldIncludeAccessories = (intent: ChatIntent): boolean =>
  intent.secondaryItems.some((item) =>
    item.includes('earring') ||
    item.includes('necklace') ||
    item.includes('belt') ||
    item.includes('accessory')
  );

const getCategoryOrder = (intent: ChatIntent): OutfitCategory[] => {
  const categories: OutfitCategory[] = ['primary'];

  if (shouldIncludeLayer(intent)) {
    categories.push('layer');
  }

  if (shouldIncludeBottom(intent)) {
    categories.push('bottom');
  }

  categories.push('shoe');
  categories.push('bag');

  if (shouldIncludeAccessories(intent)) {
    categories.push('accessory');
  }

  return Array.from(new Set(categories));
};

const buildCategoryTerm = (category: OutfitCategory, intent: ChatIntent): string => {
  const { mainItem = '', secondaryItems = [] } = intent;

  switch (category) {
    case 'primary':
      return mainItem || `${intent.occasion ?? 'outfit'} look`;
    case 'layer':
      return secondaryItems.find((item) => item.includes('blazer') || item.includes('jacket')) || 'tailored blazer';
    case 'bottom':
      if (mainItem.includes('top') || mainItem.includes('blouse')) {
        return 'tailored trousers';
      }
      return secondaryItems.find((item) => item.includes('pants') || item.includes('skirt')) || 'coordinating bottom';
    case 'shoe':
      return secondaryItems.find((item) => item.includes('heel') || item.includes('shoe')) || 'occasion shoes';
    case 'bag':
      return secondaryItems.find((item) => item.includes('bag') || item.includes('clutch')) || 'evening bag';
    case 'accessory':
      return secondaryItems.find((item) => item.includes('earring') || item.includes('necklace')) || 'statement accessories';
    default:
      return 'fashion piece';
  }
};

const buildQueryParts = (intent: ChatIntent, category: OutfitCategory, plan: OutfitPlan): string[] => {
  const parts: string[] = [];
  const palette = pickDescriptor(intent.palette);
  const styleVibe = pickDescriptor(intent.styleVibes);
  const brand = pickDescriptor(intent.brandPreferences);
  const budget = intent.budget;

  if (palette) parts.push(palette);
  if (styleVibe) parts.push(styleVibe);
  if (intent.occasion) parts.push(intent.occasion);

  const planEntry = plan[category];
  if (planEntry?.query) {
    parts.push(planEntry.query);
  } else {
    parts.push(buildCategoryTerm(category, intent));
  }

  if (brand) parts.push(brand);
  if (budget) parts.push(budget);

  parts.push('fashion');
  parts.push('2024');

  return parts;
};

export const buildOutfitSearchKey = (intent: ChatIntent): string =>
  [
    intent.mainItem ?? 'none',
    intent.occasion ?? 'none',
    intent.palette.slice(0, 2).join('-'),
    intent.styleVibes.slice(0, 2).join('-'),
    intent.brandPreferences.slice(0, 2).join('-'),
    intent.confirmed ? 'confirmed' : 'draft',
    intent.lastUpdatedAt
  ].join('|');

export async function generateOutfitSuggestions(
  intent: ChatIntent,
  plan: OutfitPlan,
  options: OutfitSearchOptions = {}
): Promise<OutfitSearchSection[]> {
  const resolvedOptions = { ...DEFAULT_OPTIONS, ...options };
  const categories = getCategoryOrder(intent).slice(0, resolvedOptions.maxSections);
  const sections: OutfitSearchSection[] = [];

  for (const category of categories) {
    const query = normalizeQuery(buildQueryParts(intent, category, plan));
    if (!query) continue;

    const limit =
      category === 'primary' ? resolvedOptions.primaryLimit : resolvedOptions.secondaryLimit;

    try {
      const response = await googleCustomSearchService.search(query, 1, limit, {
        cacheEnabled: true
      });

      const items = (response.results || []).slice(0, limit);

      if (items.length > 0) {
        sections.push({
          category,
          query,
          items
        });
      }
    } catch (error) {
      console.error(`❌ Outfit search failed for ${category}:`, error);
    }
  }

  return sections;
}
