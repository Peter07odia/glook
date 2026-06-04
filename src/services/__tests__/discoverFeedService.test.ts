jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../search', () => ({
  googleCustomSearchService: { searchFashionItems: jest.fn() },
}));
const mockRefreshProfile = jest.fn();
jest.mock('../../lib/store/userStore', () => ({
  useUserStore: { getState: () => ({ user: null, refreshProfile: mockRefreshProfile }) },
}));
jest.mock('../../lib/personalization', () => ({
  augmentSearchQuery: (query: string) => query,
  buildPersonalizationProfile: () => ({ signature: 'anon' }),
}));
jest.mock('../hotspotService', () => ({
  hotspotService: {
    clearLocalCache: jest.fn(),
    getHotspotsForImages: jest.fn().mockResolvedValue([]),
  },
}));

import { googleCustomSearchService } from '../search';
import { buildDiscoverCategoryQuery, discoverFeedService } from '../discoverFeedService';
import type { User } from '../../lib/store/userStore';

const maleProfile = { gender: 'male' } as User;
const femaleProfile = { gender: 'female' } as User;

describe('Discover product catalog queries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (googleCustomSearchService.searchFashionItems as jest.Mock).mockResolvedValue([]);
  });

  it('uses broad, sales-led shopping prompts with the male possessive', () => {
    expect(buildDiscoverCategoryQuery('for you', maleProfile)).toBe("popular men's clothing");
    expect(buildDiscoverCategoryQuery("trendin'", maleProfile)).toBe("men's clothing best sellers");
    expect(buildDiscoverCategoryQuery('tops', maleProfile)).toBe("men's tops best sellers");
    expect(buildDiscoverCategoryQuery('trousers', maleProfile)).toBe("men's trousers pants best sellers");
    expect(buildDiscoverCategoryQuery('jeans', maleProfile)).toBe("popular men's denim jeans");
    expect(buildDiscoverCategoryQuery('hoodies', maleProfile)).toBe("men's hoodies sweatshirts best sellers");
    expect(buildDiscoverCategoryQuery('jackets', maleProfile)).toBe("men's jackets best sellers");
  });

  it('swaps in the female possessive without changing structure', () => {
    expect(buildDiscoverCategoryQuery('for you', femaleProfile)).toBe("popular women's clothing");
    expect(buildDiscoverCategoryQuery('tops', femaleProfile)).toBe("women's tops best sellers");
    expect(buildDiscoverCategoryQuery('jeans', femaleProfile)).toBe("popular women's denim jeans");
  });

  it('falls back to a broad cross-gender mix when gender is unset', () => {
    expect(buildDiscoverCategoryQuery('for you', null)).toBe('popular clothing');
    expect(buildDiscoverCategoryQuery('tops', null)).toBe('tops best sellers');
    expect(buildDiscoverCategoryQuery('jeans', null)).toBe('popular denim jeans');

    // No forced department for users without a binary gender preference.
    for (const category of ['for you', "trendin'", 'tops', 'jeans'] as const) {
      expect(buildDiscoverCategoryQuery(category, null)).not.toMatch(/men's|women's/i);
    }
  });

  it('keeps Discover free of style/brand and editorial noise', () => {
    for (const category of ['for you', "trendin'", 'tops', 'trousers', 'jeans'] as const) {
      expect(buildDiscoverCategoryQuery(category, maleProfile)).not.toMatch(
        /street style|lookbook|inspiration|real people|new balance|nike|casual|spring \d{4}/i,
      );
    }
  });

  it('refreshes profile and bypasses nested SerpAPI cache on manual refresh', async () => {
    await discoverFeedService.refreshFeed();

    expect(mockRefreshProfile).toHaveBeenCalled();
    expect(googleCustomSearchService.searchFashionItems).toHaveBeenCalled();
    expect(googleCustomSearchService.searchFashionItems).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ cacheEnabled: false }),
    );
  });
});
