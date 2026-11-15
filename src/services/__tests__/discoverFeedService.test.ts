jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../search', () => ({
  googleCustomSearchService: { searchFashionItems: jest.fn() },
}));
const mockSupabaseLimit = jest.fn();
const mockSupabaseOrder = jest.fn(() => ({ limit: mockSupabaseLimit }));
const mockSupabaseGt = jest.fn(() => ({ order: mockSupabaseOrder }));
const mockSupabaseEq = jest.fn(() => ({ eq: mockSupabaseEq, gt: mockSupabaseGt }));
const mockSupabaseSelect = jest.fn(() => ({ eq: mockSupabaseEq }));
const mockSupabaseFrom = jest.fn(() => ({ select: mockSupabaseSelect }));
jest.mock('../../lib/supabase', () => ({
  supabase: { from: (...args: any[]) => mockSupabaseFrom.apply(null, args) },
}));
const mockRefreshProfile = jest.fn();
jest.mock('../../lib/store/userStore', () => ({
  useUserStore: { getState: jest.fn(() => ({ user: null, refreshProfile: mockRefreshProfile })) },
}));
jest.mock('../../lib/personalization', () => ({
  augmentSearchQuery: (query: string) => query,
  buildPersonalizationProfile: (profile?: any) => ({
    signature: [
      profile?.gender ?? 'unknown',
      (profile?.styles ?? []).join(','),
      (profile?.brands ?? []).join(','),
      (profile?.favoriteColors ?? []).join(','),
      profile?.fitPreference ?? '',
      profile?.budgetRange ?? '',
    ].join('|'),
    gender: profile?.gender ?? null,
    preferredStyles: profile?.styles ?? [],
    preferredBrands: profile?.brands ?? [],
    favoriteColors: profile?.favoriteColors ?? [],
    fitPreference: profile?.fitPreference ?? null,
    budgetRange: profile?.budgetRange ?? null,
  }),
}));
jest.mock('../hotspotService', () => ({
  hotspotService: {
    clearLocalCache: jest.fn(),
    getHotspotsForImages: jest.fn().mockResolvedValue([]),
  },
}));

import { googleCustomSearchService } from '../search';
import {
  DISCOVER_CATEGORIES,
  getDiscoverCategories,
  buildDiscoverCategoryQuery,
  buildDiscoverSearchRequest,
  discoverFeedService,
} from '../discoverFeedService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useUserStore } from '../../lib/store/userStore';
import type { User } from '../../lib/store/userStore';
import { mapFashionSearchResults } from '../search/SerpAPISearchService';

const maleProfile = { gender: 'male' } as User;
const femaleProfile = { gender: 'female' } as User;

describe('Discover product catalog queries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.clear();
    mockSupabaseLimit.mockResolvedValue({ data: [], error: null });
    (googleCustomSearchService.searchFashionItems as jest.Mock).mockResolvedValue([]);
    (useUserStore.getState as jest.Mock).mockReturnValue({ user: null, refreshProfile: mockRefreshProfile });
  });

  it('opens Discover on Trending before For You', () => {
    expect(DISCOVER_CATEGORIES.slice(0, 2)).toEqual(['trending', 'for you']);
  });

  it('uses broad, sales-led shopping prompts with the male possessive', () => {
    expect(buildDiscoverCategoryQuery('trending', maleProfile)).toBe("men's clothing best sellers");
    expect(buildDiscoverCategoryQuery('for you', maleProfile)).toBe("popular men's clothing");
    expect(buildDiscoverCategoryQuery('tops', maleProfile)).toBe("men's tops best sellers");
    expect(buildDiscoverCategoryQuery('trousers', maleProfile)).toBe("men's trousers pants best sellers");
    expect(buildDiscoverCategoryQuery('jeans', maleProfile)).toBe("popular men's denim jeans");
    expect(buildDiscoverCategoryQuery('hoodies', maleProfile)).toBe("men's hoodies sweatshirts best sellers");
    expect(buildDiscoverCategoryQuery('jackets', maleProfile)).toBe("men's stylish jackets");
  });

  it('swaps in the female possessive without changing structure', () => {
    expect(buildDiscoverCategoryQuery('for you', femaleProfile)).toBe("popular women's clothing");
    expect(buildDiscoverCategoryQuery('tops', femaleProfile)).toBe("women's tops best sellers");
    expect(buildDiscoverCategoryQuery('jeans', femaleProfile)).toBe("popular women's denim jeans");
  });

  it('falls back to a broad cross-gender mix when gender is unset', () => {
    expect(buildDiscoverCategoryQuery('trending', null)).toBe('clothing best sellers');
    expect(buildDiscoverCategoryQuery('for you', null)).toBe('popular clothing');
    expect(buildDiscoverCategoryQuery('tops', null)).toBe('tops best sellers');
    expect(buildDiscoverCategoryQuery('jeans', null)).toBe('popular denim jeans');

    // No forced department for users without a binary gender preference.
    for (const category of ['trending', 'for you', 'tops', 'jeans'] as const) {
      expect(buildDiscoverCategoryQuery(category, null)).not.toMatch(/men's|women's/i);
    }
  });

  it('builds broad, gendered queries for the expanded category set', () => {
    // New categories must yield non-empty, possessive-led prompts for binary
    // genders and a clean gender-neutral phrasing otherwise.
    expect(buildDiscoverCategoryQuery('shirts', maleProfile)).toBe("men's shirts button-up best sellers");
    expect(buildDiscoverCategoryQuery('outerwear', maleProfile)).toBe("men's fashion outerwear");
    expect(buildDiscoverCategoryQuery('coats', femaleProfile)).toBe("women's stylish coats");
    expect(buildDiscoverCategoryQuery('shoes', femaleProfile)).toBe("women's shoes best sellers");
    expect(buildDiscoverCategoryQuery('jumpsuits', femaleProfile)).toBe("women's jumpsuits rompers best sellers");
    expect(buildDiscoverCategoryQuery('sets', maleProfile)).toBe("men's co-ord matching sets best sellers");
    expect(buildDiscoverCategoryQuery('dresses', femaleProfile)).toBe("women's dresses best sellers");
    expect(buildDiscoverCategoryQuery('skirts', null)).toBe('skirts best sellers');
  });

  it('exposes a gender-aware chip rail via getDiscoverCategories', () => {
    const female = getDiscoverCategories(femaleProfile);
    const male = getDiscoverCategories(maleProfile);
    const broad = getDiscoverCategories(null);

    // Female and broad audiences see the full superset (incl. dresses/skirts).
    expect(female).toEqual(DISCOVER_CATEGORIES);
    expect(broad).toEqual(DISCOVER_CATEGORIES);
    expect(female).toEqual(expect.arrayContaining(['dresses', 'skirts']));

    // Men do not see dresses or skirts, but keep everything else.
    expect(male).not.toContain('dresses');
    expect(male).not.toContain('skirts');
    expect(male).toEqual(expect.arrayContaining(['shirts', 'outerwear', 'coats', 'shoes', 'jumpsuits', 'sets']));

    // Order is preserved (trending/for you still lead) and nothing is reordered.
    expect(male.slice(0, 2)).toEqual(['trending', 'for you']);
    expect(male).toEqual(DISCOVER_CATEGORIES.filter((c) => c !== 'dresses' && c !== 'skirts'));
  });

  it('keeps Trending and category tabs free of style/brand narrowing', () => {
    for (const category of ['trending', 'tops', 'trousers', 'jeans'] as const) {
      expect(buildDiscoverCategoryQuery(category, maleProfile)).not.toMatch(
        /street style|lookbook|inspiration|real people|new balance|nike|casual|spring \d{4}/i,
      );
    }
  });

  it('uses precise profile settings only for For You search requests', () => {
    const profile = {
      gender: 'female',
      styles: ['minimalist'],
      brands: ['COS'],
      favoriteColors: ['navy'],
      fitPreference: 'relaxed',
      budgetRange: '$100-$200',
    } as User;

    expect(buildDiscoverSearchRequest('trending', profile).query).toBe("women's clothing best sellers");
    expect(buildDiscoverSearchRequest('tops', profile).query).toBe("women's tops best sellers");
    expect(buildDiscoverSearchRequest('for you', profile).query).toBe("popular women's clothing minimalist COS");
    expect(buildDiscoverSearchRequest('for you', profile).discoverPool.profileSignature).toContain('navy');
    expect(buildDiscoverSearchRequest('for you', profile).discoverPool.profileSignature).toContain('relaxed');
  });

  it('refreshes only the requested category without clearing hotspot cache', async () => {
    await discoverFeedService.refreshCategory('tops');

    expect(mockRefreshProfile).toHaveBeenCalled();
    expect(googleCustomSearchService.searchFashionItems).toHaveBeenCalledTimes(1);
    expect(googleCustomSearchService.searchFashionItems).toHaveBeenCalledWith(
      "tops best sellers",
      expect.objectContaining({
        cacheEnabled: false,
        discoverPool: expect.objectContaining({ category: 'tops' }),
      }),
    );
    const { hotspotService } = require('../hotspotService');
    expect(hotspotService.clearLocalCache).not.toHaveBeenCalled();
  });

  it('rotates cached shared-pool items before calling the provider', async () => {
    mockSupabaseLimit.mockResolvedValue({
      data: Array.from({ length: 24 }, (_, index) => ({
        item: {
          id: `cached-${index}`,
          title: `Cached ${index}`,
          brand: 'Brand',
          image: `https://images.example/${index}.jpg`,
          url: `https://store.example/${index}`,
        },
      })),
      error: null,
    });

    const first = await discoverFeedService.refreshCategory('trending');
    const second = await discoverFeedService.refreshCategory('trending');

    expect(googleCustomSearchService.searchFashionItems).not.toHaveBeenCalled();
    expect(first[0].id).toBe('cached-0');
    expect(second[0].id).toBe('cached-20');
  });

  it('rotates provider fallback results on refresh when the shared pool is unavailable', async () => {
    (googleCustomSearchService.searchFashionItems as jest.Mock).mockResolvedValue(
      Array.from({ length: 24 }, (_, index) => ({
        id: `provider-${index}`,
        title: `Provider ${index}`,
        brand: 'Brand',
        image: `https://images.example/provider-${index}.jpg`,
        url: `https://store.example/provider-${index}`,
      })),
    );

    const first = await discoverFeedService.refreshCategory('trending');
    const second = await discoverFeedService.refreshCategory('trending');

    expect(first[0].id).toBe('provider-0');
    expect(second[0].id).toBe('provider-20');
  });

  it('gives raw shared-pool products distinct ids matching the provider path', async () => {
    const products = Array.from({ length: 24 }, (_, index) => ({
      title: `For You product ${index}`,
      source: 'google_shopping',
      productId: `product-${index}`,
      url: `https://store.example/item/${index}`,
      image: `https://images.example/item/${index}.jpg`,
    }));
    mockSupabaseLimit.mockResolvedValue({ data: products.map(item => ({ item })), error: null });

    const first = await discoverFeedService.refreshCategory('for you');
    const rotated = await discoverFeedService.refreshCategory('for you');
    const providerItems = mapFashionSearchResults(products, 'any query');

    expect(first.every(item => typeof item.id === 'string' && item.id.length > 0)).toBe(true);
    expect(new Set(first.map(item => item.id)).size).toBe(products.length);
    expect(first.map(item => item.id)).toEqual(providerItems.map(item => item.id));
    for (const item of rotated) {
      expect(item.id).toBe(first.find(previous => previous.url === item.url)?.id);
    }
    expect(googleCustomSearchService.searchFashionItems).not.toHaveBeenCalled();
  });

  it('repairs missing ids in a warm local feed without refetching or dropping existing ids', async () => {
    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const week = Math.ceil(((now.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getDay() + 1) / 7);
    const itemsByCategory = Object.fromEntries(DISCOVER_CATEGORIES.map(category => [category, []]));
    const products = Array.from({ length: 40 }, (_, index) => ({
      title: `Cached For You ${index}`,
      productId: `cached-product-${index}`,
      url: `https://store.example/cached/${index}`,
      image: `https://images.example/cached/${index}.jpg`,
    }));
    itemsByCategory['for you'] = products as any;
    itemsByCategory.shirts = [{ ...products[0], id: 'existing-shirt-id' }] as any;
    const fetchedAt = Date.now();
    await AsyncStorage.setItem('discover_feed_cache_v15', JSON.stringify({
      itemsByCategory, fetchedAt, weekKey: `${now.getFullYear()}-W${week}`, profileHash: 'anon',
    }));

    const feed = await discoverFeedService.getFeed();
    const nextRead = await discoverFeedService.getFeedByCategory('for you');

    expect(new Set(feed['for you'].map(item => item.id)).size).toBe(40);
    expect(feed['for you'].map(item => item.id)).toEqual(mapFashionSearchResults(products, '').map(item => item.id));
    expect(nextRead.map(item => item.id)).toEqual(feed['for you'].map(item => item.id));
    expect(feed.shirts[0].id).toBe('existing-shirt-id');
    expect(googleCustomSearchService.searchFashionItems).not.toHaveBeenCalled();
    expect(mockSupabaseFrom).not.toHaveBeenCalled();
    const repaired = JSON.parse((await AsyncStorage.getItem('discover_feed_cache_v15'))!);
    expect(repaired.itemsByCategory['for you'].map((item: { id: string }) => item.id)).toEqual(nextRead.map(item => item.id));
    expect(repaired.fetchedAt).toBe(fetchedAt);
  });

  it('broadens For You when the precise query returns too few items', async () => {
    (useUserStore.getState as jest.Mock).mockReturnValue({
      user: { gender: 'male', styles: ['casual'], brands: ['New Balance'] } as User,
      refreshProfile: mockRefreshProfile,
    });
    (googleCustomSearchService.searchFashionItems as jest.Mock)
      .mockResolvedValueOnce([{
        id: 'narrow-1',
        title: 'Narrow New Balance Item',
        brand: 'New Balance',
        image: 'https://images.example/narrow.jpg',
        url: 'https://store.example/narrow',
      }])
      .mockResolvedValueOnce(Array.from({ length: 15 }, (_, index) => ({
        id: `style-${index}`,
        title: `Casual Item ${index}`,
        brand: 'Brand',
        image: `https://images.example/style-${index}.jpg`,
        url: `https://store.example/style-${index}`,
      })))
      .mockResolvedValueOnce(Array.from({ length: 12 }, (_, index) => ({
        id: `broad-${index}`,
        title: `Broad Item ${index}`,
        brand: 'Brand',
        image: `https://images.example/broad-${index}.jpg`,
        url: `https://store.example/broad-${index}`,
      })));

    const items = await discoverFeedService.refreshCategory('for you');

    expect(googleCustomSearchService.searchFashionItems).toHaveBeenNthCalledWith(
      1,
      "popular men's clothing casual New Balance",
      expect.any(Object),
    );
    expect(googleCustomSearchService.searchFashionItems).toHaveBeenNthCalledWith(
      2,
      "popular men's clothing casual",
      expect.any(Object),
    );
    expect(googleCustomSearchService.searchFashionItems).toHaveBeenNthCalledWith(
      3,
      "popular men's clothing",
      expect.any(Object),
    );
    expect(items.length).toBeGreaterThan(20);
  });

  it('exposes an explicit cache invalidation hook for profile preference changes', async () => {
    await AsyncStorage.setItem('discover_feed_cache_v15', JSON.stringify({ fetchedAt: Date.now() }));

    await discoverFeedService.invalidateCache();

    await expect(AsyncStorage.getItem('discover_feed_cache_v15')).resolves.toBeNull();
  });

  it('prewarms only four Trending images on a cold full-feed load', async () => {
    mockSupabaseLimit.mockResolvedValue({
      data: Array.from({ length: 24 }, (_, index) => ({ item: {
        id: `warm-${index}`, title: `Warm ${index}`, brand: 'Brand',
        image: `https://serpapi.com/images/warm-${index}.jpg`, url: `https://store.example/warm-${index}`,
      } })), error: null,
    });
    await discoverFeedService.invalidateCache();
    await discoverFeedService.getFeed();
    const { hotspotService } = require('../hotspotService');
    expect(hotspotService.getHotspotsForImages).toHaveBeenCalledTimes(1);
    expect(hotspotService.getHotspotsForImages).toHaveBeenCalledWith(
      Array.from({ length: 4 }, (_, i) => `https://serpapi.com/images/warm-${i}.jpg`),
    );
  });
});
