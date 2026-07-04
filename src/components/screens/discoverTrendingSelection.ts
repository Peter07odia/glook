import type { SearchResult } from '../../services/search';
import type { DiscoverCategory } from '../../services/discoverFeedService';

export type DiscoverFeedMap = Record<DiscoverCategory, SearchResult[]>;

export function applySharedTrendingSelection(
  feed: DiscoverFeedMap,
  sharedTrending: SearchResult[],
): DiscoverFeedMap {
  if (sharedTrending.length === 0) return feed;
  return { ...feed, trending: sharedTrending };
}

export function usesSharedTrendingSelection(category: DiscoverCategory): boolean {
  return category === 'trending';
}
