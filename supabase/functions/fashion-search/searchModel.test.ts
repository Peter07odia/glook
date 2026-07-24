import {
  buildDiscoverPoolKey,
  buildFashionSearchCacheKey,
  normalizeHasDataImages,
  normalizeHasDataImmersiveProduct,
  normalizeHasDataShopping,
  normalizeSerpGoogleShopping,
  deduplicateResults,
  parseSerpApiKeys,
  resolveSearchEndpoint,
  scoreSearchResults,
  allowsBroadCacheFallback,
} from './searchModel';

describe('fashion search model helpers', () => {
  it('normalizes HasData image results into lifestyle discover items', () => {
    const results = normalizeHasDataImages({
      imagesResults: [{
        title: 'Spring Brunch Outfit',
        link: 'https://publisher.example/outfits',
        source: 'Publisher',
        thumbnail: 'https://images.example/thumb.jpg',
        original: 'https://images.example/original.jpg',
        originalWidth: 1000,
        originalHeight: 1400,
      }],
    }, { query: 'spring outfit', limit: 12 });

    expect(results).toEqual([expect.objectContaining({
      title: 'Spring Brunch Outfit',
      brand: '',
      merchant: 'Publisher',
      source: 'google_images',
      image: 'https://images.example/original.jpg',
      originalImageUrl: 'https://images.example/original.jpg',
      hotspotImage: 'https://images.example/original.jpg',
      url: 'https://publisher.example/outfits',
    })]);
  });

  it('normalizes HasData shopping results while preserving the detail lookup token', () => {
    const results = normalizeHasDataShopping({
      shoppingResults: [{
        title: 'Linen Blazer',
        source: 'LOFT',
        price: '$148.50',
        extractedPrice: 148.5,
        thumbnail: 'https://images.example/blazer.webp',
        delivery: 'Free delivery',
        productId: 'product-1',
        immersiveProductPageToken: 'token-1',
        hasdataLink: 'https://api.hasdata.com/scrape/google/immersive-product?pageToken=token-1',
      }],
    }, { query: 'linen blazer', limit: 10 });

    expect(results).toEqual([expect.objectContaining({
      title: 'Linen Blazer',
      brand: 'LOFT',
      merchant: 'LOFT',
      price: '$148.50',
      priceNumeric: 148.5,
      source: 'google_shopping',
      image: 'https://images.example/blazer.webp',
      url: 'https://api.hasdata.com/scrape/google/immersive-product?pageToken=token-1',
      productId: 'product-1',
      immersiveProductPageToken: 'token-1',
      detailLookupUrl: 'https://api.hasdata.com/scrape/google/immersive-product?pageToken=token-1',
    })]);
  });

  it('normalizes HasData immersive product stores into direct product offers', () => {
    const [result] = normalizeHasDataImmersiveProduct({
      productResults: {
        title: 'Linen Blazer',
        thumbnails: ['https://images.example/blazer-1.webp'],
        stores: [{
          name: 'LOFT',
          link: 'https://www.loft.com/linen-blazer',
          price: '$148.50',
          extractedPrice: 148.5,
          shipping: 'Free shipping',
          rating: 4.5,
          reviews: 31,
        }],
      },
    }, { query: 'linen blazer', limit: 5 });

    expect(result).toMatchObject({
      title: 'Linen Blazer',
      brand: 'LOFT',
      merchant: 'LOFT',
      price: '$148.50',
      priceNumeric: 148.5,
      image: 'https://images.example/blazer-1.webp',
      url: 'https://www.loft.com/linen-blazer',
      rating: 4.5,
      reviewCount: 31,
      delivery: 'Free shipping',
      source: 'google_shopping',
    });
  });

  it('keeps distinct SerpAPI shopping cards when Google supplies one generic link', () => {
    const results = normalizeSerpGoogleShopping({
      shopping_results: [
        {
          title: 'Black pointed-toe pump',
          source: 'Store One',
          price: '$89.00',
          thumbnail: 'https://images.example/pump.jpg',
          link: 'https://shopping.google.com/generic',
          product_link: 'https://store-one.example/pump',
          product_id: 'pump-1',
        },
        {
          title: 'Black ankle-strap heel',
          source: 'Store Two',
          price: '$99.00',
          thumbnail: 'https://images.example/heel.jpg',
          link: 'https://shopping.google.com/generic',
          product_link: 'https://store-two.example/heel',
          product_id: 'heel-2',
        },
      ],
    }, { query: 'black dress heels', limit: 10 });

    expect(deduplicateResults(results)).toHaveLength(2);
    expect(results.map(item => item.url)).toEqual([
      'https://store-one.example/pump',
      'https://store-two.example/heel',
    ]);
  });

  it('builds stable cache keys that separate provider, surface, market, query, and limit', () => {
    const key = buildFashionSearchCacheKey({
      provider: 'hasdata',
      surface: 'discover',
      market: 'us',
      query: '  Spring   Outfit  ',
      limit: 12,
    });

    expect(key).toBe(buildFashionSearchCacheKey({
      provider: 'hasdata',
      surface: 'discover',
      market: 'us',
      query: 'spring outfit',
      limit: 12,
    }));
    expect(key).not.toBe(buildFashionSearchCacheKey({
      provider: 'serpapi',
      surface: 'discover',
      market: 'us',
      query: 'spring outfit',
      limit: 12,
    }));
  });

  it('builds stable Discover pool keys separated by category and reusable segment', () => {
    const item = {
      title: 'Linen Blazer',
      brand: 'LOFT',
      merchant: 'LOFT',
      price: '$148.00',
      priceNumeric: 148,
      image: 'https://images.example/blazer.jpg',
      url: 'https://store.example/blazer',
      rating: null,
      reviewCount: null,
      source: 'google_shopping',
      delivery: '',
    };

    expect(buildDiscoverPoolKey({
      category: 'Trending',
      market: 'US',
      segmentKey: 'gender:female',
      item,
    })).toBe(buildDiscoverPoolKey({
      category: 'trending',
      market: 'us',
      segmentKey: 'gender:female',
      item,
    }));
    expect(buildDiscoverPoolKey({
      category: 'for you',
      market: 'us',
      segmentKey: 'profile:abc',
      item,
    })).not.toBe(buildDiscoverPoolKey({
      category: 'trending',
      market: 'us',
      segmentKey: 'gender:female',
      item,
    }));
  });

  it('routes every active surface to shopping results for product-only Discover', () => {
    expect(resolveSearchEndpoint('discover')).toBe('shopping');
    expect(resolveSearchEndpoint('search')).toBe('shopping');
    expect(resolveSearchEndpoint('trending')).toBe('shopping');
    expect(resolveSearchEndpoint('similar')).toBe('shopping');
    expect(resolveSearchEndpoint('planner-match')).toBe('shopping');
  });

  it('never allows unrelated cache fallback for intent-driven searches', () => {
    expect(allowsBroadCacheFallback('planner-match')).toBe(false);
    expect(allowsBroadCacheFallback('search')).toBe(false);
    expect(allowsBroadCacheFallback('similar')).toBe(false);
    expect(allowsBroadCacheFallback('discover')).toBe(true);
    expect(allowsBroadCacheFallback('trending')).toBe(true);
  });

  it('parses comma-separated SerpAPI keys while preserving fallback order', () => {
    expect(parseSerpApiKeys(' primary ', 'secondary, tertiary ', 'secondary')).toEqual([
      'primary',
      'secondary',
      'tertiary',
    ]);
  });

  it('penalizes complete but thin result sets when scoring cache quality', () => {
    const fullResult = {
      title: 'Linen Blazer',
      brand: 'LOFT',
      merchant: 'LOFT',
      price: '$148.00',
      priceNumeric: 148,
      image: 'https://images.example/blazer.jpg',
      url: 'https://store.example/blazer',
      rating: null,
      reviewCount: null,
      source: 'google_shopping',
      delivery: '',
    };

    expect(scoreSearchResults([fullResult], 12)).toBeLessThan(0.1);
    expect(scoreSearchResults(Array.from({ length: 12 }, (_, index) => ({
      ...fullResult,
      url: `https://store.example/blazer-${index}`,
    })), 12)).toBe(1);
  });
});
