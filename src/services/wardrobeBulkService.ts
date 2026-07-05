import { supabase } from '../lib/supabase';
import type { CategoryType } from './itemCategorizationService';

// The checked-in generated database type predates the installed Supabase client
// and resolves mutation payloads to `never`. Keep this compatibility cast local
// until the project regenerates the complete database schema types.
const wardrobeMemberships = () => supabase.from('user_favorites') as any;

export interface WardrobeBulkResult {
  succeededIds: string[];
  failedIds: string[];
  error?: string;
}

const emptyResult = (): WardrobeBulkResult => ({
  succeededIds: [],
  failedIds: [],
  error: undefined,
});

const toResult = (
  requestedIds: string[],
  rows: Array<{ item_id: string }> | null,
  error?: string,
): WardrobeBulkResult => {
  const succeededSet = new Set((rows || []).map(row => row.item_id));
  return {
    succeededIds: requestedIds.filter(id => succeededSet.has(id)),
    failedIds: requestedIds.filter(id => !succeededSet.has(id)),
    error,
  };
};

export const wardrobeBulkService = {
  async setFavorite(
    userId: string,
    itemIds: string[],
    value: boolean,
  ): Promise<WardrobeBulkResult> {
    if (itemIds.length === 0) return emptyResult();

    const { data, error } = await wardrobeMemberships()
      .update({ is_favorite: value })
      .eq('user_id', userId)
      .eq('collection_name', 'wardrobe')
      .in('item_id', itemIds)
      .select('item_id');

    return toResult(itemIds, data, error?.message);
  },

  async moveCategory(
    userId: string,
    itemIds: string[],
    category: CategoryType,
  ): Promise<WardrobeBulkResult> {
    if (itemIds.length === 0) return emptyResult();

    const { data, error } = await wardrobeMemberships()
      .update({ category_override: category })
      .eq('user_id', userId)
      .eq('collection_name', 'wardrobe')
      .in('item_id', itemIds)
      .select('item_id');

    return toResult(itemIds, data, error?.message);
  },

  async removeMemberships(
    userId: string,
    itemIds: string[],
  ): Promise<WardrobeBulkResult> {
    if (itemIds.length === 0) return emptyResult();

    const { data, error } = await wardrobeMemberships()
      .delete()
      .eq('user_id', userId)
      .eq('collection_name', 'wardrobe')
      .in('item_id', itemIds)
      .select('item_id');

    return toResult(itemIds, data, error?.message);
  },
};
