jest.mock('../../lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../../lib/supabase';
import { wardrobeItemDetailsService } from '../wardrobeItemDetailsService';

// select('attribute_overrides').eq().eq().eq().maybeSingle() -> current overrides
const readChain = (attributeOverrides: unknown) => {
  const maybeSingle = jest.fn().mockResolvedValue({ data: { attribute_overrides: attributeOverrides }, error: null });
  const eq3 = jest.fn().mockReturnValue({ maybeSingle });
  const eq2 = jest.fn().mockReturnValue({ eq: eq3 });
  const eq1 = jest.fn().mockReturnValue({ eq: eq2 });
  return jest.fn().mockReturnValue({ eq: eq1 });
};

const updateChain = () => {
  const single = jest.fn().mockResolvedValue({ data: { item_id: 'item-1' }, error: null });
  const select = jest.fn().mockReturnValue({ single });
  const eqItem = jest.fn().mockReturnValue({ select });
  const eqCollection = jest.fn().mockReturnValue({ eq: eqItem });
  const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
  return jest.fn().mockReturnValue({ eq: eqUser });
};

describe('wardrobeItemDetailsService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('merges new tags into saved overrides instead of replacing them', async () => {
    const update = updateChain();
    (supabase.from as jest.Mock).mockReturnValue({ update, select: readChain({ formality: 4, colors: ['red'] }) });

    await wardrobeItemDetailsService.updateDetails('user-1', 'item-1', {
      title: 'Coat',
      brand: null,
      attributes: { colors: ['blue'], seasons: [], occasions: [] },
    });

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      attribute_overrides: { formality: 4, colors: ['blue'], seasons: [], occasions: [] },
    }));
  });

  it('stores stylist overrides alongside existing tags', async () => {
    const update = updateChain();
    (supabase.from as jest.Mock).mockReturnValue({ update, select: readChain({ colors: ['red'] }) });

    await wardrobeItemDetailsService.updateDetails('user-1', 'item-1', {
      title: 'Coat',
      brand: null,
      stylist: { warmth: 5, gender: 'unisex' },
    });

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      attribute_overrides: { colors: ['red'], warmth: 5, gender: 'unisex' },
    }));
  });

  it('does not read or write overrides when only the name changes', async () => {
    const update = updateChain();
    const select = readChain(null);
    (supabase.from as jest.Mock).mockReturnValue({ update, select });

    await wardrobeItemDetailsService.updateDetails('user-1', 'item-1', { title: 'Coat', brand: null });

    expect(select).not.toHaveBeenCalled();
    expect(update.mock.calls[0][0]).not.toHaveProperty('attribute_overrides');
  });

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

  it('stores a chosen category in the same personal column as Move Category', async () => {
    const single = jest.fn().mockResolvedValue({ data: { item_id: 'item-1' }, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const eqItem = jest.fn().mockReturnValue({ select });
    const eqCollection = jest.fn().mockReturnValue({ eq: eqItem });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const update = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    await wardrobeItemDetailsService.updateDetails(
      'user-1',
      'item-1',
      { title: 'Green Beaded Gown', brand: 'Zara', category: 'dresses' },
    );

    expect(update).toHaveBeenCalledWith({
      name_override: 'Green Beaded Gown',
      brand_override: 'Zara',
      category_override: 'dresses',
    });
  });

  it('stores personal colour, season, and occasion tags', async () => {
    const single = jest.fn().mockResolvedValue({ data: { item_id: 'item-1' }, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const eqItem = jest.fn().mockReturnValue({ select });
    const eqCollection = jest.fn().mockReturnValue({ eq: eqItem });
    const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
    const update = jest.fn().mockReturnValue({ eq: eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update, select: readChain(null) });

    await wardrobeItemDetailsService.updateDetails('user-1', 'item-1', {
      title: 'Gown',
      brand: 'PatBO',
      attributes: { colors: ['green'], seasons: ['summer'], occasions: ['formal', 'party'] },
    });

    expect(update).toHaveBeenCalledWith({
      name_override: 'Gown',
      brand_override: 'PatBO',
      attribute_overrides: { colors: ['green'], seasons: ['summer'], occasions: ['formal', 'party'] },
    });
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
