import type { SavedWardrobeItem } from '../../services/searchItemToWardrobeService';

export type WardrobeSort = 'newest' | 'oldest' | 'a-z';

export interface WardrobeFilters {
  categories: string[];
  colors: string[];
  brands: string[];
  favoritesOnly: boolean;
  seasons: string[];
  occasions: string[];
}

export interface WardrobeFilterOptions {
  categories: string[];
  colors: string[];
  brands: string[];
  seasons: string[];
  occasions: string[];
}

export interface WardrobeItemViewModel {
  id: string;
  membershipId: string;
  name: string;
  brand: string;
  imageUri: string;
  originalImageUri: string | null;
  flatLayImageUri: string | null;
  flatLayStatus: 'pending' | 'processing' | 'completed' | 'failed' | null;
  safetyStatus: string | null;
  sourceType: 'search' | 'user_upload' | 'discover_extraction';
  category: string;
  colors: string[];
  seasons: string[];
  occasions: string[];
  createdAt: string;
  isFavorite: boolean;
  raw: SavedWardrobeItem;
}

export const createEmptyWardrobeFilters = (): WardrobeFilters => ({
  categories: [],
  colors: [],
  brands: [],
  favoritesOnly: false,
  seasons: [],
  occasions: [],
});

const normalizeValues = (values: unknown[]): string[] => [
  ...new Set(
    values
      .flatMap(value => Array.isArray(value) ? value : [value])
      .filter((value): value is string => typeof value === 'string')
      .map(value => value.trim().toLowerCase())
      .filter(Boolean),
  ),
];

const visibleCategory = (category: SavedWardrobeItem['category_type']): string => {
  if (category === 'footwear') return 'shoes';
  return category || 'uncategorized';
};

export function normalizeWardrobeItem(item: SavedWardrobeItem): WardrobeItemViewModel {
  const analysis = item.ai_analysis;
  const sourceType = item.source_type || 'search';
  const colors = normalizeValues([
    analysis?.colors?.primary,
    analysis?.colors?.secondary,
    analysis?.colors?.accents || [],
  ]);

  return {
    id: item.id,
    membershipId: item.membership_id,
    name: item.name || 'Untitled item',
    brand: item.brand?.trim() || 'Unknown Brand',
    imageUri: sourceType === 'search'
      ? (item.image_url || item.flat_lay_url || '')
      : (item.flat_lay_url || item.image_url || ''),
    originalImageUri: item.image_url || null,
    flatLayImageUri: item.flat_lay_url || null,
    flatLayStatus: item.flat_lay_processing_status || null,
    safetyStatus: item.safety_status || null,
    sourceType,
    category: visibleCategory(item.category_type),
    colors,
    seasons: normalizeValues([analysis?.seasons || []]),
    occasions: normalizeValues([analysis?.occasions || []]),
    createdAt: item.created_at || '',
    isFavorite: item.is_favorite === true,
    raw: item,
  };
}

const matchesAny = (values: string[], selected: string[]): boolean => {
  if (selected.length === 0) return true;
  const available = new Set(values.map(value => value.toLowerCase()));
  return selected.some(value => available.has(value.toLowerCase()));
};

const createdAtTime = (value: string): number => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function deriveVisibleWardrobeItems(
  items: WardrobeItemViewModel[],
  state: {
    query: string;
    category: string;
    filters: WardrobeFilters;
    sort: WardrobeSort;
  },
): WardrobeItemViewModel[] {
  const query = state.query.trim().toLowerCase();

  return items
    .filter(item => state.category === 'all' || item.category === state.category)
    .filter(item => !query || [
      item.name,
      item.brand,
      item.category,
      ...item.colors,
      ...item.seasons,
      ...item.occasions,
    ].some(value => value.toLowerCase().includes(query)))
    .filter(item => matchesAny([item.category], state.filters.categories))
    .filter(item => matchesAny(item.colors, state.filters.colors))
    .filter(item => matchesAny([item.brand], state.filters.brands))
    .filter(item => matchesAny(item.seasons, state.filters.seasons))
    .filter(item => matchesAny(item.occasions, state.filters.occasions))
    .filter(item => !state.filters.favoritesOnly || item.isFavorite)
    .slice()
    .sort((left, right) => {
      if (state.sort === 'a-z') return left.name.localeCompare(right.name);
      const delta = createdAtTime(left.createdAt) - createdAtTime(right.createdAt);
      return state.sort === 'oldest' ? delta : -delta;
    });
}

const sortedUnique = (values: string[]): string[] => [
  ...new Set(values.filter(Boolean)),
].sort((left, right) => left.localeCompare(right));

export function getWardrobeFilterOptions(items: WardrobeItemViewModel[]): WardrobeFilterOptions {
  return {
    categories: sortedUnique(items.map(item => item.category).filter(category => category !== 'uncategorized')),
    colors: sortedUnique(items.flatMap(item => item.colors)),
    brands: sortedUnique(items.map(item => item.brand).filter(brand => brand !== 'Unknown Brand')),
    seasons: sortedUnique(items.flatMap(item => item.seasons)),
    occasions: sortedUnique(items.flatMap(item => item.occasions)),
  };
}

export function countWardrobeFilters(filters: WardrobeFilters): number {
  return filters.categories.length
    + filters.colors.length
    + filters.brands.length
    + filters.seasons.length
    + filters.occasions.length
    + (filters.favoritesOnly ? 1 : 0);
}
