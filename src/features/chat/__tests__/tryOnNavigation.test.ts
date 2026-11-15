import { buildOutfitTryOnParams, buildTryOnParams } from '../tryOnNavigation';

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

describe('buildOutfitTryOnParams', () => {
  const owned = (id: string, name: string, category: any) => ({
    id, name, category, source: 'wardrobe' as const, image: `https://img/${id}.jpg`,
  });

  it('sends every owned piece with its wardrobe id', () => {
    const params = buildOutfitTryOnParams(
      [owned('a', 'Black Tank', 'tops'), { ...owned('b', 'Flare Jeans', 'bottoms'), wardrobeItemId: 'w-b' }],
      7,
    );
    expect(params).toEqual({
      outfit: {
        nonce: 7,
        pieces: [
          { id: 'a', wardrobeItemId: 'a', name: 'Black Tank', category: 'tops', image: 'https://img/a.jpg' },
          { id: 'b', wardrobeItemId: 'w-b', name: 'Flare Jeans', category: 'bottoms', image: 'https://img/b.jpg' },
        ],
      },
    });
  });

  it('skips unaccepted suggestions and pieces without an image', () => {
    const params = buildOutfitTryOnParams([
      owned('a', 'Black Tank', 'tops'),
      { id: 's', name: 'Suggested Loafers', source: 'suggestion' as const, image: 'https://img/s.jpg' },
      { ...owned('c', 'Coat', 'outerwear'), image: undefined },
      { id: 'x', name: 'Accepted Bag', source: 'suggestion' as const, acceptedSuggestion: true, image: 'https://img/x.jpg' },
    ], 1);
    expect(params?.outfit.pieces.map(p => p.id)).toEqual(['a', 'x']);
    expect(params?.outfit.pieces[1].wardrobeItemId).toBeUndefined();
  });

  it('returns null when nothing can be tried on', () => {
    expect(buildOutfitTryOnParams([], 1)).toBeNull();
    expect(buildOutfitTryOnParams([{ id: 's', name: 'Idea', source: 'suggestion' as const }], 1)).toBeNull();
  });
});
