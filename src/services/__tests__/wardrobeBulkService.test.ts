jest.mock('../../lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../../lib/supabase';
import { wardrobeBulkService } from '../wardrobeBulkService';

const mockMembershipMutation = (response: { data: Array<{ item_id: string }> | null; error: any }) => {
  const select = jest.fn().mockResolvedValue(response);
  const inItems = jest.fn().mockReturnValue({ select });
  const eqCollection = jest.fn().mockReturnValue({ in: inItems });
  const eqUser = jest.fn().mockReturnValue({ eq: eqCollection });
  return { select, inItems, eqCollection, eqUser };
};

describe('wardrobeBulkService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('favorites only scoped wardrobe memberships and reports missing ids', async () => {
    const chain = mockMembershipMutation({
      data: [{ item_id: 'item-1' }],
      error: null,
    });
    const update = jest.fn().mockReturnValue({ eq: chain.eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    const result = await wardrobeBulkService.setFavorite(
      'user-1',
      ['item-1', 'item-2'],
      true,
    );

    expect(supabase.from).toHaveBeenCalledWith('user_favorites');
    expect(update).toHaveBeenCalledWith({ is_favorite: true });
    expect(chain.eqUser).toHaveBeenCalledWith('user_id', 'user-1');
    expect(chain.eqCollection).toHaveBeenCalledWith('collection_name', 'wardrobe');
    expect(chain.inItems).toHaveBeenCalledWith('item_id', ['item-1', 'item-2']);
    expect(result).toEqual({
      succeededIds: ['item-1'],
      failedIds: ['item-2'],
      error: undefined,
    });
  });

  it('stores category organization on the membership row', async () => {
    const chain = mockMembershipMutation({
      data: [{ item_id: 'item-1' }],
      error: null,
    });
    const update = jest.fn().mockReturnValue({ eq: chain.eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    const result = await wardrobeBulkService.moveCategory(
      'user-1',
      ['item-1'],
      'bottoms',
    );

    expect(update).toHaveBeenCalledWith({ category_override: 'bottoms' });
    expect(supabase.from).not.toHaveBeenCalledWith('fashion_items');
    expect(result.failedIds).toEqual([]);
  });

  it('deletes memberships without deleting fashion items', async () => {
    const chain = mockMembershipMutation({
      data: [{ item_id: 'item-1' }],
      error: null,
    });
    const remove = jest.fn().mockReturnValue({ eq: chain.eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ delete: remove });

    const result = await wardrobeBulkService.removeMemberships('user-1', ['item-1']);

    expect(supabase.from).toHaveBeenCalledWith('user_favorites');
    expect(supabase.from).not.toHaveBeenCalledWith('fashion_items');
    expect(remove).toHaveBeenCalled();
    expect(result.succeededIds).toEqual(['item-1']);
  });

  it('returns every requested id as failed when Supabase rejects the operation', async () => {
    const chain = mockMembershipMutation({
      data: null,
      error: { message: 'permission denied' },
    });
    const update = jest.fn().mockReturnValue({ eq: chain.eqUser });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    const result = await wardrobeBulkService.setFavorite(
      'user-1',
      ['item-1', 'item-2'],
      false,
    );

    expect(result).toEqual({
      succeededIds: [],
      failedIds: ['item-1', 'item-2'],
      error: 'permission denied',
    });
  });

  it('treats empty selections as a successful no-op', async () => {
    const result = await wardrobeBulkService.setFavorite('user-1', [], true);

    expect(result).toEqual({ succeededIds: [], failedIds: [], error: undefined });
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
