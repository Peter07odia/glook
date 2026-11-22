import { supabase } from '../../lib/supabase';
import type { Database } from '../../types/database.types';

export type FashionArticle = Database['public']['Tables']['fashion_articles']['Row'];

/** Editor-only review of automatically drafted fashion stories (security-definer RPCs). */
export const fashionDraftsService = {
  async isEditor(): Promise<boolean> {
    try {
      const { data, error } = await supabase.rpc('is_fashion_editor');
      return !error && data === true;
    } catch {
      return false;
    }
  },

  async listDrafts(): Promise<FashionArticle[]> {
    const { data, error } = await supabase.rpc('list_fashion_drafts');
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async publish(slug: string): Promise<void> {
    const { error } = await supabase.rpc('publish_fashion_article', { p_slug: slug });
    if (error) throw new Error(error.message);
  },

  async discard(slug: string): Promise<void> {
    const { error } = await supabase.rpc('discard_fashion_article', { p_slug: slug });
    if (error) throw new Error(error.message);
  },
};
