import { MAX_WARDROBE_PHOTOS, wardrobeSaveItemFrom } from '../wardrobeSavePayload';

const base = {
  id: 'apify_1',
  title: 'Ribbed Knit Midi Dress',
  brand: 'Brand',
  price: '$40',
  url: 'https://shop.example/p/1',
  image: 'https://cdn.example/front.jpg',
} as const;

describe('wardrobeSaveItemFrom', () => {
  it('keeps every product photo, the main one first, without duplicates', () => {
    const item = wardrobeSaveItemFrom({
      ...base,
      enrichedData: { images: ['https://cdn.example/front.jpg', 'https://cdn.example/back.jpg', 'https://cdn.example/side.jpg'] },
    } as never);
    expect(item.images).toEqual(['https://cdn.example/front.jpg', 'https://cdn.example/back.jpg', 'https://cdn.example/side.jpg']);
    expect(item.image).toBe('https://cdn.example/front.jpg');
  });

  it(`caps the photos at ${MAX_WARDROBE_PHOTOS}`, () => {
    const many = Array.from({ length: 10 }, (_, i) => `https://cdn.example/${i}.jpg`);
    const item = wardrobeSaveItemFrom({ ...base, image: many[0], enrichedData: { images: many } } as never);
    expect(item.images).toHaveLength(MAX_WARDROBE_PHOTOS);
  });

  it('passes the catalog facts the wardrobe uses instead of an AI guess', () => {
    const item = wardrobeSaveItemFrom({
      ...base,
      catalog: { adult: true, department: 'women', country: 'US', currency: 'USD', category: 'dresses', kind: 'clothing', currentColor: 'Black', retailer: 'shop', collectedAt: 'x', descriptionSource: 'retailer' },
    } as never);
    expect(item.catalog).toEqual({ department: 'women', category: 'dresses', kind: 'clothing', currentColor: 'Black', retailer: 'shop', styleTags: undefined });
  });

  it('sends a plain search result with a single photo as before', () => {
    const item = wardrobeSaveItemFrom(base as never);
    expect(item.images).toBeUndefined();
    expect(item.catalog).toBeUndefined();
  });
});
