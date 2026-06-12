import { enrichOutfitItems, pickBestSearchResult } from '../enrichPlanItems';
import { OutfitItem } from '../../planner/types';
import { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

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
