import {
  getNextVisibleTrendingCount,
  getVisibleTrendingResults,
  isDatabaseFavoriteItemId,
  mergeLikedProfileItems,
  removeLikedProfileItem,
  resolveFinderImageSize,
  shouldShowRecentSearches,
  toggleLikedId,
} from '../searchScreenState';

describe('search screen state helpers', () => {
  it('keeps gallery, price currency and product URL when a saved item opens in Profile', () => {
    const item = { id: 'catalog-dress', title: 'Satin dress', price: '$129.00', currency: 'CAD',
      productSource: 'apify_catalog', image: 'https://images.example/front.jpg',
      url: 'https://shop.example/dress?color=black', description: 'Lined satin.',
      enriched: true, enrichedData: { images: ['https://images.example/front.jpg', 'https://images.example/back.jpg'] },
      savedAt: '2026-11-15T00:00:00Z' };
    const [result] = mergeLikedProfileItems([item], []);
    expect(result).toMatchObject({ price: 129, priceLabel: 'CA$129.00', currency: 'CAD',
      productSource: item.productSource, url: item.url, description: item.description, enrichedData: item.enrichedData });
  });
  it('shows search history only while the focused field is empty', () => {
    expect(shouldShowRecentSearches(true, '', 2)).toBe(true);
    expect(shouldShowRecentSearches(true, '   ', 2)).toBe(true);
    expect(shouldShowRecentSearches(true, 'dress', 2)).toBe(false);
    expect(shouldShowRecentSearches(false, '', 2)).toBe(false);
    expect(shouldShowRecentSearches(true, '', 0)).toBe(false);
  });

  it('reveals trending results in fixed show-more pages', () => {
    const results = Array.from({ length: 18 }, (_, index) => ({ id: `item-${index}` }));

    expect(getVisibleTrendingResults(results, 8)).toHaveLength(8);
    expect(getNextVisibleTrendingCount(8, results.length, 8)).toBe(16);
    expect(getNextVisibleTrendingCount(16, results.length, 8)).toBe(18);
  });

  it('toggles liked ids without mutating the previous set', () => {
    const original = new Set(['a']);
    const removed = toggleLikedId(original, 'a');
    const added = toggleLikedId(original, 'b');

    expect(original.has('a')).toBe(true);
    expect(removed.has('a')).toBe(false);
    expect(added.has('a')).toBe(true);
    expect(added.has('b')).toBe(true);
  });

  it('normalizes and dedupes locally saved liked items before database favorites', () => {
    const merged = mergeLikedProfileItems(
      [
        {
          id: 'same',
          title: 'Local Jacket',
          brand: 'Local Brand',
          image: 'local.jpg',
          savedAt: '2026-05-31T00:00:00.000Z',
        },
      ],
      [
        {
          id: 'favorite-row',
          item_id: 'same',
          fashion_items: {
            id: 'same',
            name: 'Database Jacket',
            images: ['database.jpg'],
            brands: { name: 'Database Brand' },
          },
        },
      ]
    );

    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      id: 'same',
      title: 'Local Jacket',
      image: 'local.jpg',
    });
  });

  it('coerces saved string prices into numbers for the liked item details modal', () => {
    const merged = mergeLikedProfileItems(
      [
        {
          id: 'priced',
          title: 'Priced Dress',
          price: '$129.50',
          originalPrice: '$180.00',
          savedAt: '2026-05-31T00:00:00.000Z',
        },
      ],
      []
    );

    expect(merged[0].price).toBe(129.5);
    expect(merged[0].originalPrice).toBe(180);
  });

  it('removes a liked profile item by id', () => {
    const items = [
      { id: 'keep', title: 'Keep' },
      { id: 'remove', title: 'Remove' },
    ];

    expect(removeLikedProfileItem(items, 'remove')).toEqual([
      { id: 'keep', title: 'Keep' },
    ]);
  });

  it('only treats uuid item ids as database favorites', () => {
    expect(isDatabaseFavoriteItemId('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isDatabaseFavoriteItemId('serp_1603747722')).toBe(false);
  });

  describe('resolveFinderImageSize (Glook Finder hero card)', () => {
    it('caps a tall portrait photo at the height ceiling', () => {
      // 720x1280 portrait, 360 max width, 250 max height → height wins.
      const size = resolveFinderImageSize(720, 1280, 360, 250);
      expect(size.height).toBe(250);
      expect(size.width).toBeCloseTo(250 * (720 / 1280));
    });

    it('caps a wide landscape photo at the width ceiling', () => {
      const size = resolveFinderImageSize(1280, 720, 360, 250);
      expect(size.width).toBeCloseTo(360);
      expect(size.height).toBeCloseTo(360 * (720 / 1280));
    });

    it('falls back to 3:4 portrait when natural dimensions are unusable', () => {
      const size = resolveFinderImageSize(0, Number.NaN, 360, 250);
      expect(size.width / size.height).toBeCloseTo(0.75);
      expect(size.height).toBeLessThanOrEqual(250);
    });
  });
});
