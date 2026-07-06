jest.mock('../../lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../../lib/supabase';
import { wardrobeItemDetailsService } from '../wardrobeItemDetailsService';

describe('wardrobeItemDetailsService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('stores normalized personal overrides on one scoped wardrobe membership', async () => {
    const single = jest.fn().mockResolvedValue({
      data: {
        item_id: 'item-1',
        name_override: 'Red Ruched Maxi Dress',
        brand_override: '',
      },
      error: null,
    });
    const select = jest.fn().mockReturnValue({ single });
    const eqItem = jest.fn().mockReturnValue({ select });
    const eqCollection = jest.fn().mockReturnValue({ eq: eqItem });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const update = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    const result = await wardrobeItemDetailsService.updateDetails(
      'user-1',
      'item-1',
      { title: '  Red Ruched Maxi Dress  ', brand: null },
    );

    expect(supabase.from).toHaveBeenCalledWith('user_favorites');
    expect(update).toHaveBeenCalledWith({
      name_override: 'Red Ruched Maxi Dress',
      brand_override: '',
    });
    expect(eqUser).toHaveBeenCalledWith('user_id', 'user-1');
    expect(eqCollection).toHaveBeenCalledWith('collection_name', 'wardrobe');
    expect(eqItem).toHaveBeenCalledWith('item_id', 'item-1');
    expect(result).toEqual({ title: 'Red Ruched Maxi Dress', brand: null });
  });

  it('rejects invalid details before touching Supabase', async () => {
    await expect(wardrobeItemDetailsService.updateDetails(
      'user-1',
      'item-1',
      { title: '   ', brand: 'Brand' },
    )).rejects.toThrow('Product name is required');

    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('preserves the draft by surfacing persistence errors', async () => {
    const single = jest.fn().mockResolvedValue({
      data: null,
      error: { message: 'Network unavailable' },
    });
    const select = jest.fn().mockReturnValue({ single });
    const eqItem = jest.fn().mockReturnValue({ select });
    const eqCollection = jest.fn().mockReturnValue({ eq: eqItem });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const update = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    await expect(wardrobeItemDetailsService.updateDetails(
      'user-1',
      'item-1',
      { title: 'Red Dress', brand: 'Glook' },
    )).rejects.toThrow('Network unavailable');
  });
});
