jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/supabase', () => ({
  supabase: { functions: { invoke: jest.fn() } },
}));

import { mapFashionSearchResults } from '../SerpAPISearchService';
import { serpAPISearchService } from '../SerpAPISearchService';
import { supabase } from '../../../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';

describe('fashion search result mapping', () => {
  it('preserves source gallery, description, currency and exact product link', () => {
    const item = {
      title: 'Satin dress', brand: 'MESHKI', price: '$129.00', currency: 'CAD',
      image: 'https://images.example/front.jpg',
      url: 'https://shop.example/dress?color=black',
      description: 'Lined satin with a draped neckline.',
      enrichedData: { images: ['https://images.example/front.jpg', 'https://images.example/back.jpg'] },
    };
    expect(mapFashionSearchResults([item], 'dress')[0]).toMatchObject({ ...item, enriched: true });
  });
  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.clear();
  });

  it('retains product facts used by inline similar-product cards', () => {
    const [result] = mapFashionSearchResults([{
      title: 'Tailored Jacket',
      brand: 'Label',
      price: '$129.00',
      priceNumeric: 129,
      image: 'https://images.example/jacket.jpg',
      url: 'https://shop.example/jacket',
      merchant: 'Retailer',
      source: 'google_shopping',
      rating: 4.7,
      reviewCount: 42,
      delivery: 'Free delivery',
    }], 'jacket');

    expect(result).toMatchObject({
      merchant: 'Retailer',
      source: 'google_shopping',
      priceNumeric: 129,
      rating: 4.7,
      reviewCount: 42,
      delivery: 'Free delivery',
    });
  });

  it('uses distinct provider product ids when shopping cards share a generic link', () => {
    const results = mapFashionSearchResults([
      {
        title: 'Black pointed pump',
        image: 'https://images.example/pump.jpg',
        url: 'https://shopping.google.com/generic',
        productId: 'pump-1',
        source: 'google_shopping',
      },
      {
        title: 'Black ankle-strap heel',
        image: 'https://images.example/heel.jpg',
        url: 'https://shopping.google.com/generic',
        productId: 'heel-2',
        source: 'google_shopping',
      },
    ], 'black dress heels');

    expect(results.map(result => result.id)).toHaveLength(2);
    expect(new Set(results.map(result => result.id)).size).toBe(2);
  });

  it('forwards Discover pool metadata to the fashion-search edge function', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { success: true, results: [] },
      error: null,
    });

    await serpAPISearchService.search('tops best sellers', 1, 12, {
      surface: 'discover',
      cacheEnabled: false,
      discoverPool: {
        category: 'tops',
        segmentKey: 'gender:female',
        segmentType: 'gender',
        genderSegment: 'female',
        ttlDays: 90,
      },
    });

    expect(supabase.functions.invoke).toHaveBeenCalledWith('fashion-search', {
      body: expect.objectContaining({
        query: 'tops best sellers',
        num: 12,
        surface: 'discover',
        discoverPool: expect.objectContaining({
          category: 'tops',
          segmentKey: 'gender:female',
          ttlDays: 90,
        }),
      }),
    });
  });

  it('passes a guided shopping fetch failure back to the fallback without logging a red-screen error', async () => {
    jest.mocked(supabase.functions.invoke).mockResolvedValueOnce({
      data: null, error: new Error('Failed to send a request to the Edge Function'),
    });
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(serpAPISearchService.search('tailored trousers', 1, 24, { surface: 'guided-shopping' }))
        .rejects.toThrow('Failed to send a request to the Edge Function');
      expect(logError).not.toHaveBeenCalled();
    } finally {
      logError.mockRestore();
    }
  });

  it('forwards planner match context and a real server cache refresh', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { success: true, results: [] },
      error: null,
    });

    await serpAPISearchService.search('women black slingback pumps', 1, 18, {
      surface: 'planner-match',
      cacheEnabled: false,
      matchContext: {
        category: 'footwear',
        gender: 'women',
        occasion: 'evening',
        formality: 'dressy',
      },
    });

    expect(supabase.functions.invoke).toHaveBeenCalledWith('fashion-search', {
      body: expect.objectContaining({
        surface: 'planner-match',
        cacheMode: 'refresh',
        matchContext: expect.objectContaining({
          category: 'footwear',
          gender: 'women',
          formality: 'dressy',
        }),
      }),
    });
  });
});

describe('mapFashionSearchResults', () => {
  describe('with shopping-source items', () => {
    it('falls back to "Unknown" when brand is missing', () => {
      const results = mapFashionSearchResults(
        [{ title: 'Black Tee', url: 'https://shop.example/tee', source: 'google_shopping' }],
        'tee',
      );
      expect(results[0].brand).toBe('Unknown');
    });
  });

  describe('with image-source items', () => {
    it('preserves empty brand for google_images results', () => {
      const results = mapFashionSearchResults(
        [{ title: 'Outfit', url: 'https://vogue.com/article', source: 'google_images', brand: '' }],
        'outfit',
      );
      expect(results[0].brand).toBe('');
    });

    it('produces unique ids even when items share the same url', () => {
      const sharedUrl = 'https://vogue.com/best-outfits';
      const results = mapFashionSearchResults(
        [
          { title: 'A', url: sharedUrl, image: 'https://img/a.jpg', source: 'google_images' },
          { title: 'B', url: sharedUrl, image: 'https://img/b.jpg', source: 'google_images' },
          { title: 'C', url: sharedUrl, image: 'https://img/c.jpg', source: 'google_images' },
        ],
        'outfits',
      );
      const ids = results.map((r) => r.id);
      expect(new Set(ids).size).toBe(3);
    });

    it('preserves an authorized hotspot source for the exact displayed lifestyle image', () => {
      const [result] = mapFashionSearchResults(
        [{
          title: 'Street Look',
          image: 'https://publisher.example/full-look.jpg',
          hotspotImage: 'https://publisher.example/full-look.jpg',
          hotspotSource: {
            imageUrl: 'https://publisher.example/full-look.jpg',
            authorization: { expiresAt: 123, signature: 'sig' },
          },
          originalImageUrl: 'https://publisher.example/full-look.jpg',
          url: 'https://publisher.example/article',
          source: 'google_images',
        }],
        'look',
      );

      expect(result).toMatchObject({
        image: 'https://publisher.example/full-look.jpg',
        hotspotImage: 'https://publisher.example/full-look.jpg',
        hotspotSource: {
          imageUrl: 'https://publisher.example/full-look.jpg',
          authorization: { expiresAt: 123, signature: 'sig' },
        },
        originalImageUrl: 'https://publisher.example/full-look.jpg',
      });
    });

    it('preserves provider detail metadata for HasData shopping rows', () => {
      const [result] = mapFashionSearchResults(
        [{
          title: 'Linen Blazer',
          image: 'https://images.example/blazer.webp',
          url: 'https://api.hasdata.com/scrape/google/immersive-product?pageToken=token',
          source: 'google_shopping',
          provider: 'hasdata',
          productId: 'product-1',
          immersiveProductPageToken: 'token',
          detailLookupUrl: 'https://api.hasdata.com/scrape/google/immersive-product?pageToken=token',
        }],
        'linen blazer',
      );

      expect(result).toMatchObject({
        provider: 'hasdata',
        productId: 'product-1',
        immersiveProductPageToken: 'token',
        detailLookupUrl: 'https://api.hasdata.com/scrape/google/immersive-product?pageToken=token',
      });
    });
  });
});
