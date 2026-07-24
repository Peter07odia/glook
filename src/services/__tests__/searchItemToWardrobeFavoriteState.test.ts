jest.mock('../../lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../../lib/supabase';
import { searchItemToWardrobeService } from '../searchItemToWardrobeService';

describe('wardrobe membership metadata mapping', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns membership favorite state and applies a personal category override', async () => {
    const order = jest.fn().mockResolvedValue({
      data: [{
        id: 'membership-1',
        is_favorite: true,
        category_override: 'bottoms',
        name_override: 'Red Ruched Maxi Dress',
        brand_override: '',
        fashion_items: {
          id: 'item-1',
          name: 'Black Ribbed Tee',
          description: null,
          gender_target: 'unisex',
          price: null,
          images: ['https://example.com/tee.png'],
          flat_lay_url: null,
          flat_lay_processing_status: null,
          flat_lay_metadata: null,
          style_attributes: { source_type: 'user_upload' },
          created_at: '2026-07-05T12:00:00.000Z',
          category_id: 'category-1',
          categories: { name: 'tops' },
        },
      }],
      error: null,
    });
    const eqCollection = jest.fn().mockReturnValue({ order });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const select = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ select });

    const result = await searchItemToWardrobeService.getWardrobeItems('user-1');

    expect(result).toEqual([
      expect.objectContaining({
        id: 'item-1',
        membership_id: 'membership-1',
        is_favorite: true,
        category_type: 'bottoms',
        name: 'Red Ruched Maxi Dress',
        brand: '',
        name_override: 'Red Ruched Maxi Dress',
        brand_override: '',
      }),
    ]);
  });

  it('extracts a Fashion Nova brand from a saved wardrobe item title', async () => {
    const order = jest.fn().mockResolvedValue({
      data: [{
        id: 'membership-2',
        is_favorite: false,
        category_override: null,
        name_override: null,
        brand_override: null,
        fashion_items: {
          id: 'item-2',
          name: 'Fashion Nova Anaya Sleeveless High Neck Mini Dress',
          description: null,
          gender_target: 'unknown',
          price: null,
          images: ['https://example.com/dress.png'],
          tags: ['search', 'Unknown Brand'],
          flat_lay_url: null,
          flat_lay_processing_status: null,
          flat_lay_metadata: null,
          style_attributes: { source_type: 'search' },
          created_at: '2026-07-05T12:00:00.000Z',
          category_id: 'category-2',
          categories: { name: 'dresses' },
        },
      }],
      error: null,
    });
    const eqCollection = jest.fn().mockReturnValue({ order });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const select = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ select });

    const result = await searchItemToWardrobeService.getWardrobeItems('user-1');

    expect(result).toEqual([
      expect.objectContaining({
        id: 'item-2',
        brand: 'Fashion Nova',
        brand_override: null,
      }),
    ]);
  });
});
