import type { SavedItem } from '../../services/savedItemsService';
import type { ProductEnrichment } from '../../services/search/GoogleSearchService';
import { formatProductPrice } from '../ui/productPresentation';

export interface LikedProfileItem {
  id: string;
  title: string;
  brand?: string;
  price?: number;
  currency?: string;
  catalog?: SavedItem['catalog'];
  priceLabel?: string;
  productSource?: string;
  description?: string;
  enriched?: boolean;
  enrichedData?: ProductEnrichment;
  originalPrice?: number;
  image?: string;
  url?: string;
  discount?: number;
}

export function shouldShowRecentSearches(
  isInputFocused: boolean,
  query: string,
  recentSearchCount: number,
): boolean {
  return isInputFocused && query.trim().length === 0 && recentSearchCount > 0;
}

export function coercePrice(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }

  if (typeof value !== 'string') return undefined;

  const normalized = value.replace(/[^0-9.-]/g, '');
  if (!normalized) return undefined;

  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Sizes the Glook Finder hero image so the card stays compact: the image
 * fits within maxWidth and its rendered height never exceeds maxHeight
 * (roughly a third of the screen). Falls back to a 3:4 portrait when the
 * natural dimensions are unusable.
 */
export function resolveFinderImageSize(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const hasNatural =
    Number.isFinite(naturalWidth) &&
    Number.isFinite(naturalHeight) &&
    naturalWidth > 0 &&
    naturalHeight > 0;
  const aspect = hasNatural ? naturalWidth / naturalHeight : 0.75;
  const height = Math.min(maxHeight, maxWidth / aspect);
  return { width: height * aspect, height };
}

export function getVisibleTrendingResults<T>(results: T[], visibleCount: number): T[] {
  return results.slice(0, Math.max(0, visibleCount));
}

export function getNextVisibleTrendingCount(
  currentCount: number,
  totalCount: number,
  pageSize: number
): number {
  return Math.min(totalCount, currentCount + pageSize);
}

export function toggleLikedId(previous: Set<string>, itemId: string): Set<string> {
  const next = new Set(previous);
  if (next.has(itemId)) {
    next.delete(itemId);
  } else {
    next.add(itemId);
  }
  return next;
}

export function normalizeSavedItemForProfile(item: SavedItem): LikedProfileItem {
  return {
    id: item.id,
    title: item.title,
    brand: item.brand,
    price: coercePrice(item.price),
    priceLabel: formatProductPrice(item.price, item.currency),
    currency: item.currency,
    catalog: item.catalog,
    productSource: item.productSource,
    description: item.description,
    enriched: item.enriched,
    enrichedData: item.enrichedData,
    originalPrice: coercePrice(item.originalPrice),
    image: item.image,
    url: item.url,
  };
}

export function normalizeFavoriteForProfile(favorite: any): LikedProfileItem | null {
  const fashionItem = favorite?.fashion_items || favorite?.fashion_item;
  if (!fashionItem) return null;

  return {
    id: fashionItem.id || favorite.item_id || favorite.id,
    title: fashionItem.name || fashionItem.title || 'Liked item',
    brand: fashionItem.brands?.name || fashionItem.brand,
    price: coercePrice(fashionItem.price),
    currency: fashionItem.currency,
    priceLabel: formatProductPrice(fashionItem.price, fashionItem.currency),
    description: fashionItem.description,
    enrichedData: Array.isArray(fashionItem.images) ? { images: fashionItem.images } : undefined,
    originalPrice: coercePrice(fashionItem.original_price),
    image: fashionItem.images?.[0] || fashionItem.image_url || fashionItem.image,
    url: fashionItem.url,
    discount: fashionItem.discount_percentage,
  };
}

export function mergeLikedProfileItems(
  savedItems: SavedItem[],
  databaseFavorites: any[]
): LikedProfileItem[] {
  const merged: LikedProfileItem[] = [];
  const seen = new Set<string>();

  for (const item of savedItems) {
    const normalized = normalizeSavedItemForProfile(item);
    if (seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    merged.push(normalized);
  }

  for (const favorite of databaseFavorites) {
    const normalized = normalizeFavoriteForProfile(favorite);
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    merged.push(normalized);
  }

  return merged;
}

export function removeLikedProfileItem<T extends { id: string }>(items: T[], itemId: string): T[] {
  return items.filter(item => item.id !== itemId);
}

export function isDatabaseFavoriteItemId(itemId: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(itemId);
}
