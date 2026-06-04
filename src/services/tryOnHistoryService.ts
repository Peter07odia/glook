import { supabase, getCurrentUser } from '../lib/supabase';

class TryOnHistoryService {
  async getUserAvatars(): Promise<any[]> {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      const { data: avatars, error } = await (supabase as any)
        .from('user_avatars')
        .select('*')
        .eq('user_id', user.id)
        .eq('processing_status', 'completed')
        .or('is_default_model.eq.false,is_default_model.is.null')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return avatars || [];
    } catch (error) {
      console.error('Failed to get user avatars:', error);
      return [];
    }
  }

  async getTryOnHistory(limit: number = 20): Promise<any[]> {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      const { data: history, error } = await (supabase as any)
        .from('virtual_tryon_results')
        .select(`
          *,
          user_avatars (
            avatar_url,
            avatar_type
          )
        `)
        .eq('user_id', user.id)
        .eq('processing_status', 'completed')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      return history || [];
    } catch (error) {
      console.error('Failed to get try-on history:', error);
      return [];
    }
  }

  async saveToFavorites(tryonResultId: string): Promise<boolean> {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      const { error } = await (supabase as any)
        .from('virtual_tryon_results')
        .update({ is_saved: true })
        .eq('id', tryonResultId)
        .eq('user_id', user.id);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Failed to save to favorites:', error);
      return false;
    }
  }

  async rateTryOnResult(tryonResultId: string, rating: number): Promise<boolean> {
    try {
      const user = await getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      if (rating < 1 || rating > 5) {
        throw new Error('Rating must be between 1 and 5');
      }

      const { error } = await (supabase as any)
        .from('virtual_tryon_results')
        .update({ user_rating: rating })
        .eq('id', tryonResultId)
        .eq('user_id', user.id);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Failed to rate try-on result:', error);
      return false;
    }
  }
}

export const tryOnHistoryService = new TryOnHistoryService();
