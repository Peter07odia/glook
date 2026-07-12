import { buildTryOnParams } from '../tryOnNavigation';

describe('buildTryOnParams', () => {
  const product = {
    id: 'p1',
    title: 'Relaxed Wool Trousers',
    brand: 'COS',
    image: 'https://cdn.example.com/trousers.jpg',
    url: 'https://shop.example.com/trousers',
    source: 'web' as const,
  };

  it('builds a TryOn preparation payload from a search product', () => {
    const params = buildTryOnParams(product);

    expect(params).toEqual({
      preparation: {
        sourceImageUrl: 'https://cdn.example.com/trousers.jpg',
        sourceTitle: 'Relaxed Wool Trousers',
        sourceType: 'search',
        composition: 'single_piece',
        label: 'Relaxed Wool Trousers',
      },
    });
  });

  it('returns null when the product has no image', () => {
    expect(buildTryOnParams({ ...product, image: undefined })).toBeNull();
    expect(buildTryOnParams({ ...product, image: '' })).toBeNull();
  });

  it('returns null when the product is missing', () => {
    expect(buildTryOnParams(null)).toBeNull();
    expect(buildTryOnParams(undefined)).toBeNull();
  });

  it('falls back to a generic label when the title is blank', () => {
    const params = buildTryOnParams({ ...product, title: '  ' });
    expect(params?.preparation.sourceTitle).toBe('Selected item');
    expect(params?.preparation.label).toBe('Selected item');
  });
});
