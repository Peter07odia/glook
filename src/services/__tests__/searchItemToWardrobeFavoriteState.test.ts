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
});
