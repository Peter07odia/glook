import fs from 'fs';
import path from 'path';

const source = fs.readFileSync(
  path.resolve(__dirname, '..', 'DiscoverScreen.tsx'),
  'utf8',
);

describe('Discover shared Trending integration', () => {
  it('composes the shared Trending service into the initial feed load', () => {
    expect(source).toContain("import { trendingItemsService } from '../../services/trendingItemsService'");
    expect(source).toContain('Promise.allSettled([');
    expect(source).toContain('trendingItemsService.getTrendingItems()');
    expect(source).toContain('applySharedTrendingSelection(discoverResult.value, sharedTrending)');
  });

  it('routes only Trending pull-to-refresh through the shared service', () => {
    expect(source).toContain('usesSharedTrendingSelection(activeCategory)');
    expect(source).toContain('trendingItemsService.refreshTrendingItems()');
    expect(source).toContain('discoverFeedService.refreshCategory(activeCategory)');
  });
});
