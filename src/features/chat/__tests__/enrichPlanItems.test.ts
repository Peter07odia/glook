import {
  enrichOutfitItems,
  hydrateOutfitItemCategories,
  pickBestSearchResult,
  mergeEnrichedOutfits,
  enrichWeeklyPlanSuggestions,
} from '../enrichPlanItems';
import { OutfitItem, PlannedOutfit } from '../../planner/types';
import { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { googleSearchService } from '../../../services/search/GoogleSearchService';
import { validateOutfit } from '../outfitValidator';

jest.mock('../../../services/search/GoogleSearchService', () => ({
  googleSearchService: { searchFashionItems: jest.fn() },
}));
jest.mock('../../../services/search/BraveSearchService', () => ({
  braveSearchService: { searchFashionItems: jest.fn() },
}));

const wardrobeItem = (overrides: Partial<SavedWardrobeItem>): SavedWardrobeItem =>
  ({
    id: 'w1',
    name: 'Item',
    brand: undefined,
    price: undefined,
    image_url: 'https://img.example/item.jpg',
    flat_lay_url: undefined,
    category_type: undefined,
    style_attributes: undefined,
    ...overrides,
  } as unknown as SavedWardrobeItem);

const planItem = (name: string): OutfitItem => ({
  id: `w-${name}`,
  name,
  source: 'wardrobe',
});

describe('enrichOutfitItems', () => {
  it('never matches an item to a different garment category', () => {
    const wardrobe = [
      wardrobeItem({ id: 'boots', name: 'Black Leather Boots', category_type: 'footwear' }),
    ];

    const [result] = enrichOutfitItems([planItem('Black Leather Jacket')], wardrobe);

    // Shares "black leather" but boots ≠ jacket: must NOT inherit the boots photo
    expect(result.image).toBeUndefined();
  });

  it('downgrades unmatched wardrobe claims to suggestions so they stay actionable', () => {
    const wardrobe = [
      wardrobeItem({ id: 'tee', name: 'Plain White Tee', category_type: 'tops' }),
    ];

    const [result] = enrichOutfitItems([planItem('Crimson velvet smoking slippers')], wardrobe);

    expect(result.source).toBe('suggestion');
  });

  it('still enriches exact matches with the wardrobe photo', () => {
    const wardrobe = [
      wardrobeItem({ id: 'blazer', name: 'Navy Blazer', category_type: 'outerwear', brand: 'Zara' } as any),
    ];

    const [result] = enrichOutfitItems([planItem('Navy Blazer')], wardrobe);

    expect(result.image).toBe('https://img.example/item.jpg');
    expect(result.source).toBe('wardrobe');
  });

  it('matches outfit_set wardrobe rows by name instead of rejecting them', () => {
    const wardrobe = [
      wardrobeItem({ id: 'set', name: 'Navy Blazer', category_type: 'outfit_set' }),
    ];

    const [result] = enrichOutfitItems([planItem('Navy Blazer')], wardrobe);

    expect(result.image).toBe('https://img.example/item.jpg');
    expect(result.source).toBe('wardrobe');
  });

  it('keeps the parsed brand when downgrading unmatched wardrobe claims', () => {
    const [result] = enrichOutfitItems(
      [planItem('Crimson velvet smoking slippers | Gucci')],
      [wardrobeItem({ id: 'tee', name: 'Plain White Tee', category_type: 'tops' })]
    );

    expect(result.source).toBe('suggestion');
    expect(result.name).toBe('Crimson velvet smoking slippers');
    expect(result.brand).toBe('Gucci');
  });

  it('sets wardrobeItemId on a fuzzy-matched wardrobe item so taste signals survive name divergence', () => {
    const wardrobe = [
      wardrobeItem({ id: 'tee-123', name: 'Black Crew Neck Tee', category_type: 'tops' }),
    ];

    const [result] = enrichOutfitItems([planItem('Black Tee')], wardrobe);

    expect(result.source).toBe('wardrobe');
    expect(result.wardrobeItemId).toBe('tee-123');
  });

  it('preserves footwear for branded shoe names that contain no shoe keyword', () => {
    const airJordanName = 'Air Jordan 4 Retro Travis Scott Cactus Jack';
    const wardrobe = [
      wardrobeItem({
        id: 'air-jordan-4',
        name: airJordanName,
        brand: 'Air Jordan 4',
        category_type: 'footwear',
      }),
    ];

    const [result] = enrichOutfitItems([planItem(airJordanName)], wardrobe);
    const validation = validateOutfit([
      { ...planItem('American Eagle Standard Fit T-Shirt'), category: 'tops' },
      { ...planItem('RSQ Mens Ultra Baggy Jeans'), category: 'bottoms' },
      result,
    ]);

    expect(result.category).toBe('footwear');
    expect(validation.missingSlots).toEqual([]);
  });

  it('repairs a restored Air Jordan snapshot from its wardrobe item id', () => {
    const airJordanName = 'Air Jordan 4 Retro Travis Scott Cactus Jack';
    const wardrobe = [
      wardrobeItem({
        id: 'air-jordan-4',
        name: airJordanName,
        category_type: 'footwear',
      }),
    ];
    const legacySnapshot = {
      ...planItem(airJordanName),
      wardrobeItemId: 'air-jordan-4',
    };

    const [result] = hydrateOutfitItemCategories([legacySnapshot], wardrobe);

    expect(result.category).toBe('footwear');
  });

  it('does not set wardrobeItemId when an item is downgraded to a suggestion', () => {
    const wardrobe = [
      wardrobeItem({ id: 'tee', name: 'Plain White Tee', category_type: 'tops' }),
    ];

    const [result] = enrichOutfitItems([planItem('Crimson velvet smoking slippers')], wardrobe);

    expect(result.source).toBe('suggestion');
    expect(result.wardrobeItemId).toBeUndefined();
  });
});

describe('mergeEnrichedOutfits', () => {
  const outfit = (overrides: Partial<PlannedOutfit>): PlannedOutfit => ({
    name: 'Outfit',
    items: [],
    createdAt: Date.now(),
    ...overrides,
  });

  const suggestion = (name: string, overrides: Partial<OutfitItem> = {}): OutfitItem => ({
    id: `s-${name}`,
    name,
    source: 'suggestion',
    ...overrides,
  });

  it('patches image/brand/price/url onto an imageless suggestion item matched by name', () => {
    const current = {
      '2026-06-15': outfit({ items: [suggestion('Brown loafers')] }),
    };
    const enriched = {
      '2026-06-15': outfit({
        items: [
          suggestion('Brown loafers', {
            image: 'https://img.example/loafers.jpg',
            brand: 'Clarks',
            price: 89,
            url: 'https://shop.example/loafers',
          }),
        ],
      }),
    };

    const result = mergeEnrichedOutfits(current, enriched);

    expect(result['2026-06-15'].items[0]).toMatchObject({
      name: 'Brown loafers',
      image: 'https://img.example/loafers.jpg',
      brand: 'Clarks',
      price: 89,
      url: 'https://shop.example/loafers',
    });
  });

  it('preserves a concurrently swapped item and other outfit fields', () => {
    const current = {
      '2026-06-15': outfit({
        items: [suggestion('White sneakers')],
        missingSlots: ['outerwear'],
        clashWarning: undefined,
      }),
    };
    const enriched = {
      '2026-06-15': outfit({
        items: [
          suggestion('Brown loafers', {
            image: 'https://img.example/loafers.jpg',
          }),
        ],
        missingSlots: [],
      }),
    };

    const result = mergeEnrichedOutfits(current, enriched);

    expect(result['2026-06-15'].items).toEqual([suggestion('White sneakers')]);
    expect(result['2026-06-15'].missingSlots).toEqual(['outerwear']);
  });

  it('leaves wardrobe-source items and already-imaged items untouched', () => {
    const wardrobeItem: OutfitItem = {
      id: 'w-1',
      name: 'Navy Blazer',
      source: 'wardrobe',
      image: 'https://img.example/blazer.jpg',
    };
    const imagedSuggestion = suggestion('Black belt', { image: 'https://img.example/belt.jpg' });

    const current = {
      '2026-06-15': outfit({ items: [wardrobeItem, imagedSuggestion] }),
    };
    const enriched = {
      '2026-06-15': outfit({
        items: [
          { ...wardrobeItem, image: 'https://img.example/different.jpg' },
          { ...imagedSuggestion, image: 'https://img.example/different-belt.jpg' },
        ],
      }),
    };

    const result = mergeEnrichedOutfits(current, enriched);

    expect(result['2026-06-15'].items).toEqual([wardrobeItem, imagedSuggestion]);
  });
});

describe('pickBestSearchResult', () => {
  const result = (id: string, title: string, image?: string) =>
    ({ id, title, image: image ?? 'https://img.example/' + id + '.jpg' } as any);

  it('prefers the result whose title matches the description, not the first', () => {
    const results = [
      result('r1', 'Mens running shorts blue'),
      result('r2', 'Linen midi skirt in sage green'),
      result('r3', 'Sage green throw pillow'),
    ];
    expect(pickBestSearchResult('Linen midi skirt in sage green', results)?.id).toBe('r2');
  });

  it('skips results without images', () => {
    const results = [
      { id: 'r1', title: 'Linen midi skirt sage green', image: undefined } as any,
      result('r2', 'Linen skirt green'),
    ];
    expect(pickBestSearchResult('Linen midi skirt in sage green', results)?.id).toBe('r2');
  });
});

describe('enrichWeeklyPlanSuggestions budget', () => {
  const mockSearch = googleSearchService.searchFashionItems as jest.Mock;

  beforeEach(() => {
    mockSearch.mockReset();
    // Every search returns one usable result with an image.
    mockSearch.mockResolvedValue([
      { id: 'r1', title: 'match', image: 'https://img/r1.jpg', brand: 'B', price: '$10', url: 'u' },
    ]);
  });

  const sugg = (name: string) => ({ id: name, name, source: 'suggestion' as const });
  const dayOutfit = (names: string[]) => ({ name: 'Look', items: names.map(sugg), createdAt: 0 });

  it('enriches items on every day, not just the earliest (per-day budget)', async () => {
    // 7 days x 4 suggestions = 28; old global cap of 10 starved later days.
    const outfits: Record<string, any> = {};
    for (let d = 0; d < 7; d++) {
      outfits[`2026-06-1${d}`] = dayOutfit([`a${d}`, `b${d}`, `c${d}`, `d${d}`]);
    }
    const result = await enrichWeeklyPlanSuggestions(outfits);
    // Every day should have at least its items enriched (all 4 have images).
    for (const dk of Object.keys(outfits)) {
      const imaged = result[dk].items.filter((i: any) => i.image).length;
      expect(imaged).toBeGreaterThan(0);
    }
  });

  it('caps searches per day at the perDay limit', async () => {
    const outfits = { '2026-06-10': dayOutfit(['a', 'b', 'c', 'd', 'e', 'f', 'g']) }; // 7 suggestions
    await enrichWeeklyPlanSuggestions(outfits, 5, 3); // perDay = 3
    expect(mockSearch).toHaveBeenCalledTimes(3);
  });

  it('respects the global ceiling across days', async () => {
    const outfits: Record<string, any> = {};
    for (let d = 0; d < 7; d++) outfits[`2026-06-1${d}`] = dayOutfit(['a', 'b', 'c', 'd', 'e']);
    await enrichWeeklyPlanSuggestions(outfits, 12, 5); // global 12, perDay 5
    expect(mockSearch).toHaveBeenCalledTimes(12);
  });
});
