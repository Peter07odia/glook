import AsyncStorage from '@react-native-async-storage/async-storage';

const mockSelect = jest.fn();
const mockFrom = jest.fn((_table: string) => ({ select: mockSelect }));

jest.mock('../../supabase', () => ({
  supabase: {
    from: (table: string) => mockFrom(table),
  },
}));

const mockImagePrefetch = jest.fn((_urls: string[]) => Promise.resolve(true));
jest.mock('expo-image', () => ({
  Image: { prefetch: (urls: string[]) => mockImagePrefetch(urls) },
}));

import {
  getBrandsCached,
  prefetchBrands,
  resetBrandsCacheForTests,
  FEATURED_BRANDS,
} from '../brandsService';

const BRANDS_CACHE_KEY = 'brands_cache_v1';

const sampleBrands = [
  { id: '1', 'Brand Name': 'Nike', 'Public URL': 'https://cdn.example/nike.png', category: 'sport' },
  { id: '2', 'Brand Name': 'Gucci', 'Public URL': 'https://cdn.example/gucci.png', category: 'luxury' },
];

const flushAsync = async () => {
  await new Promise((resolve) => setImmediate(resolve));
};

describe('brandsService cache', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetBrandsCacheForTests();
    await AsyncStorage.clear();
    mockSelect.mockResolvedValue({ data: sampleBrands, error: null });
  });

  it('fetches from the network once and memoizes in-session', async () => {
    const first = await getBrandsCached();
    const second = await getBrandsCached();

    expect(first).toEqual(sampleBrands);
    expect(second).toEqual(sampleBrands);
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });

  it('dedupes concurrent calls into one network request', async () => {
    const [a, b] = await Promise.all([getBrandsCached(), getBrandsCached()]);

    expect(a).toEqual(sampleBrands);
    expect(b).toEqual(sampleBrands);
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });

  it('serves a fresh AsyncStorage cache without any network call', async () => {
    await AsyncStorage.setItem(
      BRANDS_CACHE_KEY,
      JSON.stringify({ at: Date.now(), brands: sampleBrands })
    );

    const result = await getBrandsCached();
    await flushAsync();

    expect(result).toEqual(sampleBrands);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('serves a stale cache immediately and refreshes in the background', async () => {
    const staleAt = Date.now() - 25 * 60 * 60 * 1000; // 25h old (TTL is 24h)
    await AsyncStorage.setItem(
      BRANDS_CACHE_KEY,
      JSON.stringify({ at: staleAt, brands: sampleBrands })
    );
    const freshBrands = [
      { id: '3', 'Brand Name': 'Zara', 'Public URL': 'https://cdn.example/zara.png', category: 'fashion' },
    ];
    mockSelect.mockResolvedValue({ data: freshBrands, error: null });

    const result = await getBrandsCached();
    expect(result).toEqual(sampleBrands); // stale served instantly

    await flushAsync();
    expect(mockFrom).toHaveBeenCalledTimes(1); // background refresh fired

    const stored = JSON.parse((await AsyncStorage.getItem(BRANDS_CACHE_KEY)) as string);
    expect(stored.brands).toEqual(freshBrands);
  });

  it('persists network results to AsyncStorage', async () => {
    await getBrandsCached();
    await flushAsync();

    const stored = JSON.parse((await AsyncStorage.getItem(BRANDS_CACHE_KEY)) as string);
    expect(stored.brands).toEqual(sampleBrands);
    expect(typeof stored.at).toBe('number');
  });
});

describe('prefetchBrands', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetBrandsCacheForTests();
    await AsyncStorage.clear();
  });

  it('warms featured brand logo URLs via expo-image prefetch', async () => {
    const featured = FEATURED_BRANDS[0];
    mockSelect.mockResolvedValue({
      data: [
        { id: '9', 'Brand Name': featured, 'Public URL': 'https://cdn.example/featured.png', category: 'x' },
        { id: '10', 'Brand Name': 'Unfeatured Co', 'Public URL': 'https://cdn.example/other.png', category: 'x' },
      ],
      error: null,
    });

    await prefetchBrands();

    expect(mockImagePrefetch).toHaveBeenCalledTimes(1);
    const urls = mockImagePrefetch.mock.calls[0][0] as string[];
    expect(urls).toContain('https://cdn.example/featured.png');
    expect(urls).not.toContain('https://cdn.example/other.png');
  });

  it('never throws when the network fails', async () => {
    mockSelect.mockResolvedValue({ data: null, error: { message: 'down' } });

    await expect(prefetchBrands()).resolves.toBeUndefined();
    expect(mockImagePrefetch).not.toHaveBeenCalled();
  });
});
