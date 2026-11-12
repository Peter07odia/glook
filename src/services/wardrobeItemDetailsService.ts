import { supabase } from '../lib/supabase';
import {
  mergeAttributeOverrides,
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

    // Read-merge-write so a tag edit keeps stylist overrides and vice versa.
    let attributeOverrides: Record<string, unknown> | undefined;
    if (normalized.attributes || normalized.stylist) {
      const { data: current, error: readError } = await wardrobeMemberships()
        .select('attribute_overrides')
        .eq('user_id', userId)
        .eq('collection_name', 'wardrobe')
        .eq('item_id', itemId)
        .maybeSingle();
      if (readError) throw new Error(readError.message);
      attributeOverrides = mergeAttributeOverrides(
        current?.attribute_overrides,
        normalized.attributes,
        normalized.stylist,
      );
    }

    const { data, error } = await wardrobeMemberships()
      .update({
        name_override: normalized.title,
        // Empty string is an intentional personal override meaning "Unknown Brand".
        // Null remains reserved for falling back to the catalog brand.
        brand_override: normalized.brand || '',
        // Same personal column the bulk "Move Category" action writes.
        ...(normalized.category ? { category_override: normalized.category } : {}),
        ...(attributeOverrides ? { attribute_overrides: attributeOverrides } : {}),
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

