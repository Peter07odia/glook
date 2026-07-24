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
