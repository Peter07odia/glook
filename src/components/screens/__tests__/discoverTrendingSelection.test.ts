import type { SearchResult } from '../../../services/search';
import type { DiscoverCategory } from '../../../services/discoverFeedService';
import {
  applySharedTrendingSelection,
  usesSharedTrendingSelection,
} from '../discoverTrendingSelection';

const item = (id: string): SearchResult => ({
  id,
  title: id,
  brand: 'Brand',
  image: `https://images.example/${id}.jpg`,
  url: `https://store.example/${id}`,
});

const feed = {
  trending: [item('discover-trending')],
  'for you': [item('for-you')],
  tops: [],
  shirts: [],
  trousers: [],
  jeans: [],
  hoodies: [],
  jackets: [],
  outerwear: [],
  coats: [],
  shoes: [],
  jumpsuits: [],
  sets: [],
  dresses: [],
  skirts: [],
} satisfies Record<DiscoverCategory, SearchResult[]>;

describe('Discover shared Trending selection', () => {
  it('replaces only the Trending bucket when shared items exist', () => {
    const shared = [item('shared-1'), item('shared-2')];
    const result = applySharedTrendingSelection(feed, shared);

    expect(result.trending).toEqual(shared);
    expect(result['for you']).toBe(feed['for you']);
  });

  it('retains the Discover Trending bucket when shared results are empty', () => {
    expect(applySharedTrendingSelection(feed, [])).toBe(feed);
  });

  it('routes only the Trending category to the shared selector', () => {
    expect(usesSharedTrendingSelection('trending')).toBe(true);
    expect(usesSharedTrendingSelection('for you')).toBe(false);
    expect(usesSharedTrendingSelection('tops')).toBe(false);
  });
});
