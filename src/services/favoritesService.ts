import { supabase } from '../lib/supabase';
import { Database } from '../types/database.types';

type UserFavorite = Database['public']['Tables']['user_favorites']['Row'];
type UserFavoriteInsert = Database['public']['Tables']['user_favorites']['Insert'];

/**
 * Service for managing user favorites (liked items)
 * Handles CRUD operations for the user_favorites table
 */
export const favoritesService = {
  /**
   * Add an item to user's favorites
   */
  async addFavorite(
    userId: string,
    itemId: string,
    collectionName: string = 'discovery',
    notes?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      console.log('💖 Adding favorite:', { userId, itemId, collectionName });

      // Check if already favorited
      const { data: existing } = await supabase
        .from('user_favorites')
        .select('id')
        .eq('user_id', userId)
        .eq('item_id', itemId)
        .single();

      if (existing) {
        console.log('ℹ️ Item already favorited');
        return { success: true };
      }

      const favoriteData: UserFavoriteInsert = {
        user_id: userId,
        item_id: itemId,
        collection_name: collectionName,
        notes: notes || null,
      };

      const { error } = await supabase
        .from('user_favorites')
        .insert(favoriteData);

      if (error) {
        console.error('❌ Error adding favorite:', error);
        return { success: false, error: error.message };
      }

      console.log('✅ Favorite added successfully');
      return { success: true };
    } catch (error: any) {
      console.error('❌ Exception in addFavorite:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Remove an item from user's favorites
   */
  async removeFavorite(
    userId: string,
    itemId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      console.log('💔 Removing favorite:', { userId, itemId });

      const { error } = await supabase
        .from('user_favorites')
        .delete()
        .eq('user_id', userId)
        .eq('item_id', itemId);

      if (error) {
        console.error('❌ Error removing favorite:', error);
        return { success: false, error: error.message };
      }

      console.log('✅ Favorite removed successfully');
      return { success: true };
    } catch (error: any) {
      console.error('❌ Exception in removeFavorite:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Check if an item is favorited by user
   */
  async isFavorited(userId: string, itemId: string): Promise<boolean> {
    try {
      const { data, error } = await supabase
        .from('user_favorites')
        .select('id')
        .eq('user_id', userId)
        .eq('item_id', itemId)
        .single();

      if (error && error.code !== 'PGRST116') {
        // PGRST116 = no rows returned (not an error)
        console.error('❌ Error checking favorite status:', error);
        return false;
      }

      return !!data;
    } catch (error) {
      console.error('❌ Exception in isFavorited:', error);
      return false;
    }
  },

  /**
   * Get all favorited items for a user
   * Returns items with full fashion_items data joined
   */
  async getUserFavorites(
    userId: string,
    collectionName?: string
  ): Promise<{
    success: boolean;
    favorites: Array<UserFavorite & { fashion_item: any }>;
    error?: string;
  }> {
    try {
      console.log('📋 Loading favorites for user:', userId);

      let query = supabase
        .from('user_favorites')
        .select(`
          *,
          fashion_items (
            id,
            name,
            description,
            price,
            original_price,
            currency,
            discount_percentage,
            images,
            video_url,
            tags,
            popularity_score,
            brand_id,
            category_id,
            brands (
              id,
              name,
              logo_url,
              is_verified
            ),
            categories (
              id,
              name
            )
          )
        `)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (collectionName) {
        query = query.eq('collection_name', collectionName);
      }

      const { data, error } = await query;

      if (error) {
        console.error('❌ Error loading favorites:', error);
        return { success: false, favorites: [], error: error.message };
      }

      console.log(`✅ Loaded ${data?.length || 0} favorites`);
      return {
        success: true,
        favorites: (data as any) || [],
      };
    } catch (error: any) {
      console.error('❌ Exception in getUserFavorites:', error);
      return { success: false, favorites: [], error: error.message };
    }
  },

  /**
   * Get favorite count for a user
   */
  async getFavoriteCount(userId: string): Promise<number> {
    try {
      const { count, error } = await supabase
        .from('user_favorites')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId);

      if (error) {
        console.error('❌ Error getting favorite count:', error);
        return 0;
      }

      return count || 0;
    } catch (error) {
      console.error('❌ Exception in getFavoriteCount:', error);
      return 0;
    }
  },

  /**
   * Get collections (unique collection names) for a user
   */
  async getUserCollections(userId: string): Promise<string[]> {
    try {
      const { data, error } = await supabase
        .from('user_favorites')
        .select('collection_name')
        .eq('user_id', userId);

      if (error) {
        console.error('❌ Error getting collections:', error);
        return [];
      }

      // Get unique collection names
      const collections = [...new Set(data.map(item => item.collection_name))];
      return collections;
    } catch (error) {
      console.error('❌ Exception in getUserCollections:', error);
      return [];
    }
  },
};
