jest.mock('../search/GoogleSearchService', () => ({
  googleSearchService: { searchFashionItems: jest.fn() },
}));

import { googleSearchService } from '../search/GoogleSearchService';
import { buildOutfitMatchingContext, outfitMatchingService } from '../outfitMatchingService';

const outfit = {
  name: 'Evening look',
  createdAt: 1,
  occasions: ['evening'],
  items: [
    { id: 'dress', name: 'Black ruched mini dress', image: 'dress.jpg', source: 'wardrobe', category: 'dresses' },
  ],
} as any;

describe('outfitMatchingService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('builds context from the base outfit and not the selected replacement title', () => {
    const context = buildOutfitMatchingContext({
      ...outfit,
      items: [...outfit.items, { id: 'shoe', name: 'Previously selected pump', source: 'suggestion', category: 'footwear' }],
    }, 1);
    expect(context.text).toContain('Black ruched mini dress');
    expect(context.text).not.toContain('Previously selected pump');
  });

  it('uses the full saved wardrobe analysis when building a replacement context', () => {
    const richOutfit = {
      ...outfit,
      items: [{
        ...outfit.items[0],
        wardrobeItemId: 'saved-dress',
        styleMetadata: { primaryColor: 'black' },
      }],
    };
    const context = buildOutfitMatchingContext(richOutfit, undefined, [{
      id: 'saved-dress',
      name: 'Fashion Nova Anaya Sleeveless High Neck Mini Dress',
      image_url: 'dress.jpg',
      membership_id: 'member',
      is_favorite: false,
      source_type: 'search',
      ai_analysis: {
        category: 'dress',
        subCategory: 'mini dress',
        dressType: 'bodycon',
        colors: { primary: 'black' },
        materials: ['faux leather', 'PU leather'],
        patterns: ['solid'],
        styles: ['edgy'],
        fitType: 'fitted',
        description: 'A black sleeveless high-neck faux leather mini dress with a sleek glossy bodycon silhouette.',
        confidence: 0.98,
      },
    }] as any);

    expect(context.text).toContain('faux leather');
    expect(context.text).toContain('bodycon');
    expect(context.text).toContain('sleek glossy');
  });

  it('returns fresh category-safe matches using planner-match cache isolation', async () => {
    (googleSearchService.searchFashionItems as jest.Mock).mockResolvedValue([
      { id: 'pump', title: 'Black pointed pump', brand: 'Test', image: 'pump.jpg', url: 'pump', description: 'women heel pump' },
      { id: 'runner', title: 'Brooks Ghost running shoe', brand: 'Test', image: 'runner.jpg', url: 'runner', description: 'women running sneaker' },
    ]);

    const response = await outfitMatchingService.findWebMatches({
      outfit,
      targetCategory: 'footwear',
      genderToken: 'women',
      refresh: true,
    });

    expect(response.results.map(result => result.id)).toEqual(['pump']);
    expect(googleSearchService.searchFashionItems).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ surface: 'planner-match', cacheMode: 'refresh', cacheEnabled: false }),
    );
    expect(response.queries[0]).toContain('pointed toe pumps');
  });

  it('falls through every fallback query when earlier queries return sparse results', async () => {
    (googleSearchService.searchFashionItems as jest.Mock)
      .mockResolvedValueOnce([
        { id: 'pump-1', title: 'Black pointed pump', brand: 'Test', image: '1.jpg', url: 'pump-1', description: 'women heel pump' },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'pump-2', title: 'Black slingback heel', brand: 'Test', image: '2.jpg', url: 'pump-2', description: 'women slingback heel' },
      ]);

    const response = await outfitMatchingService.findWebMatches({
      outfit,
      targetCategory: 'footwear',
      genderToken: 'women',
      refresh: false,
    });

    expect(response.queries.length).toBeGreaterThanOrEqual(3);
    expect(googleSearchService.searchFashionItems).toHaveBeenCalledTimes(response.queries.length);
    expect(response.results.map(result => result.id)).toEqual(['pump-1', 'pump-2']);
  });

  it('bypasses cached marketplace results even for an initial manual web search', async () => {
    (googleSearchService.searchFashionItems as jest.Mock).mockResolvedValue([]);

    await outfitMatchingService.findWebMatches({
      outfit,
      targetCategory: 'footwear',
      genderToken: 'women',
      refresh: false,
    });

    expect(googleSearchService.searchFashionItems).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ cacheMode: 'refresh', cacheEnabled: false }),
    );
  });
});

describe('find similar online (swapping a piece)', () => {
  beforeEach(() => jest.clearAllMocks());

  const casualOutfit = {
    name: 'Casual Star',
    createdAt: 1,
    occasions: ['day off'],
    items: [
      { id: 'tee', name: 'Camo Star Long Sleeve Tee', image: 'tee.jpg', source: 'wardrobe', category: 'tops' },
      { id: 'jeans', name: 'Low Rise 90s Loose Jeans', image: 'jeans.jpg', source: 'wardrobe', category: 'bottoms' },
      { id: 'raffia', wardrobeItemId: 'saved-raffia', name: 'Sunkissed Raffia', image: 'raffia.jpg', source: 'wardrobe', category: 'footwear' },
    ],
  } as any;
  const wardrobe = [{
    id: 'saved-raffia',
    name: 'Sunkissed Raffia',
    image_url: 'raffia.jpg',
    membership_id: 'm',
    is_favorite: false,
    source_type: 'search',
    style_attributes: {
      categorization: {
        status: 'complete',
        categoryType: 'footwear',
        detectedSubCategory: 'platform mule sandal',
        colors: { primary: 'beige' },
        materials: ['raffia', 'wood'],
      },
    },
  }] as any;

  it('searches for the piece itself (type, colour, material), not shoes for the rest of the outfit', async () => {
    (googleSearchService.searchFashionItems as jest.Mock).mockResolvedValue([]);
    const response = await outfitMatchingService.findWebMatches({
      outfit: casualOutfit,
      targetCategory: 'footwear',
      targetIndex: 2,
      genderToken: 'women',
      wardrobeItems: wardrobe,
      similarToTarget: true,
    });
    expect(response.queries[0]).toBe("women's beige raffia platform mule sandal");
    expect(response.queries).toContain("women's platform mule sandal");
    for (const query of response.queries) expect(query).not.toMatch(/sneaker|running/i);
  });

  it('filling an empty slot still matches the rest of the outfit', async () => {
    (googleSearchService.searchFashionItems as jest.Mock).mockResolvedValue([]);
    const response = await outfitMatchingService.findWebMatches({
      outfit: casualOutfit,
      targetCategory: 'footwear',
      targetIndex: 2,
      genderToken: 'women',
      wardrobeItems: wardrobe,
    });
    expect(response.queries[0]).not.toMatch(/raffia/);
  });
});

describe('accessories keep their kind', () => {
  beforeEach(() => jest.clearAllMocks());

  const acc = (id: string, name: string, sub: string) => ({
    id, name, image_url: `${id}.jpg`, membership_id: id, is_favorite: false, source_type: 'search', category_type: 'accessories',
    style_attributes: { categorization: { status: 'complete', categoryType: 'accessories', detectedSubCategory: sub, colors: { primary: 'black' } } },
  });
  const wardrobe = [
    acc('maria', 'Maria Faux Suede Shoulder Bag', 'shoulder bag'),
    acc('aventure', 'Aventure mini nappa leather bag', 'handbag'),
    acc('bedford', 'Bedford Sunglasses', 'sunglasses'),
    acc('bangles', 'Embellished Bangles', 'bangle bracelets'),
  ] as any;
  const lookWithBag = {
    name: 'Look', createdAt: 1,
    items: [
      { id: 'tee', name: 'Black tee', source: 'wardrobe', category: 'tops' },
      { id: 'bag', wardrobeItemId: 'maria', name: 'Maria Faux Suede Shoulder Bag', source: 'wardrobe', category: 'accessories' },
    ],
  } as any;

  it('swapping a bag offers only bags from the wardrobe', async () => {
    const results = await outfitMatchingService.rankWardrobeMatches({
      outfit: lookWithBag, targetCategory: 'accessories', targetIndex: 1, genderToken: 'women',
    }, wardrobe);
    expect(results.map(r => r.id).sort()).toEqual(['aventure', 'maria']);
  });

  it('adding a necklace searches for necklaces', async () => {
    (googleSearchService.searchFashionItems as jest.Mock).mockResolvedValue([]);
    const response = await outfitMatchingService.findWebMatches({
      outfit: lookWithBag, targetCategory: 'accessories', genderToken: 'women', wardrobeItems: wardrobe, accessoryKind: 'necklace',
    });
    expect(response.queries[0]).toMatch(/necklace/);
    for (const q of response.queries) expect(q).not.toMatch(/\baccessory\b/);
  });
});

describe('online picks in one go', () => {
  beforeEach(() => jest.clearAllMocks());
  const look = {
    name: 'Look', createdAt: 1,
    items: [{ id: 'bag', name: 'Black mini leather bag', source: 'wardrobe', category: 'accessories' }],
  } as any;
  const bags = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`, title: `Leather shoulder bag ${prefix}${i}`, brand: 'B', image: 'x.jpg', url: `${prefix}${i}`, description: 'women handbag',
  }));

  it('asks the search for its full batch (60) and keeps every pick that passes', async () => {
    (googleSearchService.searchFashionItems as jest.Mock).mockResolvedValue(bags('a', 40));
    const response = await outfitMatchingService.findWebMatches({
      outfit: look, targetCategory: 'accessories', targetIndex: 0, genderToken: 'women', maxResults: 60, enoughResults: 12,
    });
    expect((googleSearchService.searchFashionItems as jest.Mock).mock.calls[0][1].limit).toBe(60);
    expect(response.results).toHaveLength(40);
  });

  it('runs the broader backup searches only when the first gives too few picks (one paid call usually)', async () => {
    (googleSearchService.searchFashionItems as jest.Mock).mockResolvedValue(bags('b', 30));
    await outfitMatchingService.findWebMatches({
      outfit: look, targetCategory: 'accessories', targetIndex: 0, genderToken: 'women', maxResults: 60, enoughResults: 12,
    });
    expect(googleSearchService.searchFashionItems).toHaveBeenCalledTimes(1);
  });
});
