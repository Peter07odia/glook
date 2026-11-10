import { supabase } from '../lib/supabase';
import {
  normalizeWardrobeDetails,
  type WardrobeDetailsUpdate,
} from '../features/wardrobe/wardrobeItemDetails';

const wardrobeMemberships = () => supabase.from('user_favorites') as any;

export const wardrobeItemDetailsService = {
  async updateDetails(
    userId: string,
    itemId: string,
    changes: WardrobeDetailsUpdate,
  ): Promise<WardrobeDetailsUpdate> {
    const normalized = normalizeWardrobeDetails(changes);
    const { data, error } = await wardrobeMemberships()
      .update({
        name_override: normalized.title,
        // Empty string is an intentional personal override meaning "Unknown Brand".
        // Null remains reserved for falling back to the catalog brand.
        brand_override: normalized.brand || '',
        // Same personal column the bulk "Move Category" action writes.
        ...(normalized.category ? { category_override: normalized.category } : {}),
        ...(normalized.attributes ? { attribute_overrides: normalized.attributes } : {}),
      })
      .eq('user_id', userId)
      .eq('collection_name', 'wardrobe')
      .eq('item_id', itemId)
      .select('item_id, name_override, brand_override')
      .single();

    if (error) throw new Error(error.message);
    if (!data) throw new Error('Wardrobe item could not be updated');

    return normalized;
  },
};

