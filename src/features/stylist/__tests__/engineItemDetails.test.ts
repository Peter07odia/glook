import { toEngineItems } from '../engine/engineItem';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const saved = (description: string | null, analysisDescription?: string): SavedWardrobeItem =>
  ({
    id: 'dress',
    membership_id: 'm-dress',
    is_favorite: false,
    name: 'Viola Dress',
    image_url: 'https://example.test/dress.jpg',
    source_type: 'search',
    category_type: 'dresses',
    description,
    style_attributes: {
      categorization: {
        status: 'complete',
        categoryType: 'dresses',
        colors: { primary: 'black' },
        ...(analysisDescription ? { description: analysisDescription } : {}),
        stylist: { formality: 3, warmth: 3 },
      },
    },
  }) as unknown as SavedWardrobeItem;

describe('engine item details', () => {
  it('uses the photo analysis description', () => {
    const [item] = toEngineItems([saved('Long retailer copy about the dress.', 'A black vegan leather shirt dress.')], 'female');
    expect(item.details).toBe('A black vegan leather shirt dress.');
  });

  it('falls back to retailer copy, cut at a word boundary', () => {
    const copy = `We mean business in the Viola dress, cut to a long sleeve midi silhouette ${'with a statement collar '.repeat(10)}`;
    const [item] = toEngineItems([saved(copy)], 'female');
    expect(item.details!.length).toBeLessThanOrEqual(201);
    expect(item.details!.startsWith('We mean business in the Viola dress')).toBe(true);
    expect(item.details!.endsWith('…')).toBe(true);
  });

  it('has no details when there is no usable text', () => {
    const [item] = toEngineItems([saved('$ac')], 'female');
    expect(item.details).toBeUndefined();
  });
});
