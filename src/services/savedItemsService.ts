import { withProductPhotos } from '../lib/productImages';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../lib/logger';
import { supabase } from '../lib/supabase';
import type { ProductEnrichment, SearchResult } from './search/GoogleSearchService';

interface SavedItem {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  currency?: string;
  catalog?: SearchResult['catalog'];
  productSource?: string;
  description?: string;
  enriched?: boolean;
  enrichedData?: ProductEnrichment;
  finder?: SearchResult['finder'];
  finderMatchType?: SearchResult['finderMatchType'];
  originalPrice?: string;
  image?: string;
  source?: 'web' | 'database';
  url?: string;
  savedAt: string;
  rating?: number;
  reviewCount?: number;
}

/**
 * Likes live on the account (`liked_items`, RLS: own rows only) so every
 * device signed in to the same account shows the same list. The device keeps a
 * copy per account so the Liked tab opens instantly and works offline; writes
 * that fail are queued and sent on the next load. Signed out, likes stay on
 * the device under the legacy key, and the first account to sign in after the
 * update uploads them once.
 */
const LEGACY_KEY = 'colorsoflife_saved_items';
const cacheKey = (userId: string) => `colorsoflife_saved_items:${userId}`;
const pendingKey = (userId: string) => `colorsoflife_saved_items_pending:${userId}`;
const MAX_SAVED_ITEMS = 1000; // Prevent unlimited storage growth
const SNAPSHOT_DESCRIPTION_CHARS = 2000;
const SNAPSHOT_IMAGES = 8;

type PendingOp = { op: 'save'; item: SavedItem } | { op: 'remove'; id: string };

interface LikedRow {
  item_id: string;
  item: Partial<SavedItem> | null;
  liked_at: string;
}

const likedTable = () => (supabase as any).from('liked_items');

/** What the Liked tab needs, without large enrichment payloads (the row is capped at 32 KB). */
function toSnapshot(item: SavedItem): Omit<SavedItem, 'savedAt'> {
  const { savedAt: _savedAt, enrichedData, description, ...rest } = item;
  const images = Array.isArray(enrichedData?.images)
    ? enrichedData!.images.filter((u): u is string => typeof u === 'string').slice(0, SNAPSHOT_IMAGES)
    : [];
  return {
    ...rest,
    ...(description ? { description: description.slice(0, SNAPSHOT_DESCRIPTION_CHARS) } : {}),
    ...(images.length ? { enrichedData: { images } as ProductEnrichment } : {}),
  };
}

const fromRow = (row: LikedRow): SavedItem => ({
  ...(row.item ?? {}),
  id: row.item_id,
  title: row.item?.title ?? 'Liked item',
  savedAt: row.liked_at,
} as SavedItem);

/** Constraint and data errors will fail the same way again; only connection errors are retried. */
const isPermanent = (error: { code?: string } | null | undefined) =>
  typeof error?.code === 'string' && /^(22|23|42)/.test(error.code);

async function readList(key: string): Promise<SavedItem[]> {
  try {
    const stored = await AsyncStorage.getItem(key);
    const items = stored ? JSON.parse(stored) : [];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

async function readPending(userId: string): Promise<PendingOp[]> {
  try {
    const stored = await AsyncStorage.getItem(pendingKey(userId));
    const ops = stored ? JSON.parse(stored) : [];
    return Array.isArray(ops) ? ops : [];
  } catch {
    return [];
  }
}

const writePending = (userId: string, ops: PendingOp[]) =>
  ops.length ? AsyncStorage.setItem(pendingKey(userId), JSON.stringify(ops)) : AsyncStorage.removeItem(pendingKey(userId));

/** Applies queued changes on top of a list, so a not-yet-sent unlike is not undone. */
function applyPending(items: SavedItem[], ops: PendingOp[]): SavedItem[] {
  let next = items;
  for (const op of ops) {
    next = next.filter(i => i.id !== (op.op === 'save' ? op.item.id : op.id));
    if (op.op === 'save') next = [op.item, ...next];
  }
  return next;
}

class SavedItemsService {
  private savedItemsCache: Set<string> = new Set();
  private isInitialized = false;
  /** Whose likes the in-memory cache holds (null = signed out). */
  private cacheOwner: string | null = null;
  private syncing = new Map<string, Promise<SavedItem[]>>();

  private async currentUserId(): Promise<string | null> {
    try {
      const { data } = await supabase.auth.getSession();
      return data?.session?.user?.id ?? null;
    } catch {
      return null;
    }
  }

  private async readLocal(userId: string | null): Promise<SavedItem[]> {
    return readList(userId ? cacheKey(userId) : LEGACY_KEY);
  }

  private async writeLocal(userId: string | null, items: SavedItem[]): Promise<void> {
    await AsyncStorage.setItem(userId ? cacheKey(userId) : LEGACY_KEY, JSON.stringify(items.slice(0, MAX_SAVED_ITEMS)));
    if (this.cacheOwner === userId) this.savedItemsCache = new Set(items.map(i => i.id));
  }

  /** Sends one change to the account. Returns false when it should be retried later. */
  private async sendOp(userId: string, op: PendingOp): Promise<boolean> {
    try {
      const { error } = op.op === 'save'
        ? await likedTable().upsert(
          [{ user_id: userId, item_id: op.item.id, item: toSnapshot(op.item), liked_at: op.item.savedAt }],
          { onConflict: 'user_id,item_id' },
        )
        : await likedTable().delete().eq('user_id', userId).eq('item_id', op.id);
      if (!error) return true;
      if (isPermanent(error)) {
        logger.warn('Dropping a like change the server rejected', { error }, 'saved-items');
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /** Queues a change after trying it; a newer change to the same item replaces an older queued one. */
  private async pushOp(userId: string, op: PendingOp): Promise<void> {
    const id = op.op === 'save' ? op.item.id : op.id;
    const queued = (await readPending(userId)).filter(o => (o.op === 'save' ? o.item.id : o.id) !== id);
    if (!queued.length && (await this.sendOp(userId, op))) return;
    await writePending(userId, [...queued, op]);
  }

  /** Likes saved on this device before they were stored on the account: uploaded once. */
  private async uploadLegacyLikes(userId: string): Promise<void> {
    const legacy = await readList(LEGACY_KEY);
    if (!legacy.length) return;
    const rows = legacy.slice(0, MAX_SAVED_ITEMS).map(item => ({
      user_id: userId,
      item_id: item.id,
      item: toSnapshot(item),
      liked_at: item.savedAt || new Date().toISOString(),
    }));
    const { error } = await likedTable().upsert(rows, { onConflict: 'user_id,item_id', ignoreDuplicates: true });
    if (error && !isPermanent(error)) throw error;
    await AsyncStorage.removeItem(LEGACY_KEY);
    logger.info('Uploaded device likes to the account', { count: rows.length }, 'saved-items');
  }

  private async syncAccount(userId: string): Promise<SavedItem[]> {
    try {
      await this.uploadLegacyLikes(userId);
    } catch (error) {
      logger.warn('Device likes not uploaded yet; will retry', { error }, 'saved-items');
    }

    let pending = await readPending(userId);
    const remaining: PendingOp[] = [];
    for (const op of pending) {
      if (remaining.length || !(await this.sendOp(userId, op))) remaining.push(op);
    }
    if (remaining.length !== pending.length) await writePending(userId, remaining);
    pending = remaining;

    try {
      const { data, error } = await likedTable()
        .select('item_id, item, liked_at')
        .order('liked_at', { ascending: false })
        .limit(MAX_SAVED_ITEMS);
      if (error) throw error;
      // Legacy likes that could not be uploaded yet still show on this device.
      const notUploaded = await readList(LEGACY_KEY);
      const server = (data as LikedRow[] ?? []).map(fromRow);
      const merged = applyPending([...server, ...notUploaded.filter(l => !server.some(s => s.id === l.id))], pending);
      await this.writeLocal(userId, merged);
      return merged;
    } catch (error) {
      logger.warn('Using the device copy of likes', { error }, 'saved-items');
      const local = await this.readLocal(userId);
      const notUploaded = (await readList(LEGACY_KEY)).filter(l => !local.some(i => i.id === l.id));
      return applyPending([...local, ...notUploaded], pending);
    }
  }

  /**
   * Initialize the service by loading saved items for whoever is signed in
   */
  async initialize(): Promise<void> {
    const userId = await this.currentUserId();
    if (this.isInitialized && this.cacheOwner === userId) return;

    try {
      this.cacheOwner = userId;
      const savedItems = await this.getSavedItems();
      this.savedItemsCache = new Set(savedItems.map(item => item.id));
      this.isInitialized = true;
      logger.info('SavedItemsService initialized', { count: this.savedItemsCache.size }, 'saved-items');
    } catch (error) {
      logger.error('Failed to initialize SavedItemsService', error, 'saved-items');
      this.isInitialized = true; // Don't block the app
    }
  }

  /**
   * Save an item to favorites
   */
  async saveItem(item: SavedItem): Promise<boolean> {
    try {
      await this.initialize();
      const userId = this.cacheOwner;
      const savedItems = await this.readLocal(userId);
      if (savedItems.some(saved => saved.id === item.id)) {
        logger.info('Item already saved', { itemId: item.id }, 'saved-items');
        return true;
      }

      const newItem: SavedItem = { ...item, savedAt: new Date().toISOString() };
      await this.writeLocal(userId, [newItem, ...savedItems]);
      this.savedItemsCache.add(item.id);
      if (userId) await this.pushOp(userId, { op: 'save', item: newItem });

      logger.info('Item saved successfully', { itemId: item.id, totalSaved: savedItems.length + 1 }, 'saved-items');
      return true;
    } catch (error) {
      logger.error('Failed to save item', error, 'saved-items');
      return false;
    }
  }

  /**
   * Remove an item from favorites
   */
  async unsaveItem(itemId: string): Promise<boolean> {
    try {
      await this.initialize();
      const userId = this.cacheOwner;
      const savedItems = await this.readLocal(userId);
      await this.writeLocal(userId, savedItems.filter(item => item.id !== itemId));
      this.savedItemsCache.delete(itemId);
      if (userId) await this.pushOp(userId, { op: 'remove', id: itemId });

      logger.info('Item unsaved successfully', { itemId }, 'saved-items');
      return true;
    } catch (error) {
      logger.error('Failed to unsave item', error, 'saved-items');
      return false;
    }
  }

  /**
   * Check if an item is saved (fast cache lookup)
   */
  async isItemSaved(itemId: string): Promise<boolean> {
    await this.initialize();
    return this.savedItemsCache.has(itemId);
  }

  /**
   * Get all saved items: the account's likes when signed in, the device's otherwise
   */
  async getSavedItems(): Promise<SavedItem[]> {
    try {
      const userId = await this.currentUserId();
      if (!userId) return (await this.readLocal(null)).map(withProductPhotos);
      // Screens load likes at the same time; share one sync per account.
      let run = this.syncing.get(userId);
      if (!run) {
        run = this.syncAccount(userId).finally(() => this.syncing.delete(userId));
        this.syncing.set(userId, run);
      }
      return (await run).map(withProductPhotos);
    } catch (error) {
      logger.error('Failed to get saved items', error, 'saved-items');
      return [];
    }
  }

  /**
   * Get saved items count
   */
  async getSavedItemsCount(): Promise<number> {
    await this.initialize();
    return this.savedItemsCache.size;
  }

  /**
   * Clear all saved items
   */
  async clearAllSavedItems(): Promise<boolean> {
    try {
      const userId = await this.currentUserId();
      if (userId) {
        const { error } = await likedTable().delete().eq('user_id', userId);
        if (error) throw error;
        await AsyncStorage.multiRemove([cacheKey(userId), pendingKey(userId)]);
      } else {
        await AsyncStorage.removeItem(LEGACY_KEY);
      }
      this.savedItemsCache.clear();
      logger.info('All saved items cleared', {}, 'saved-items');
      return true;
    } catch (error) {
      logger.error('Failed to clear saved items', error, 'saved-items');
      return false;
    }
  }

  /**
   * Get recently saved items
   */
  async getRecentlySavedItems(limit: number = 10): Promise<SavedItem[]> {
    const allItems = await this.getSavedItems();
    return allItems
      .sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime())
      .slice(0, limit);
  }

  /**
   * Search saved items
   */
  async searchSavedItems(query: string): Promise<SavedItem[]> {
    const allItems = await this.getSavedItems();
    const searchTerm = query.toLowerCase().trim();
    
    if (!searchTerm) return allItems;

    return allItems.filter(item => 
      item.title.toLowerCase().includes(searchTerm) ||
      item.brand?.toLowerCase().includes(searchTerm)
    );
  }

  /**
   * Toggle item saved state
   */
  async toggleItemSaved(item: SavedItem): Promise<boolean> {
    const isSaved = await this.isItemSaved(item.id);
    
    if (isSaved) {
      return await this.unsaveItem(item.id);
    } else {
      return await this.saveItem(item);
    }
  }

  /**
   * Export saved items for backup
   */
  async exportSavedItems(): Promise<string | null> {
    try {
      const items = await this.getSavedItems();
      return JSON.stringify(items, null, 2);
    } catch (error) {
      logger.error('Failed to export saved items', error, 'saved-items');
      return null;
    }
  }

  /**
   * Import saved items from backup
   */
  async importSavedItems(importData: string): Promise<boolean> {
    try {
      const items = JSON.parse(importData);
      if (!Array.isArray(items)) {
        throw new Error('Invalid import data format');
      }

      // Validate item structure
      const validItems = items.filter(item =>
        item && typeof item === 'object' && item.id && item.title
      );

      const userId = await this.currentUserId();
      this.cacheOwner = userId;
      await this.writeLocal(userId, validItems);
      if (userId) {
        for (const item of validItems) await this.pushOp(userId, { op: 'save', item });
      }

      logger.info('Saved items imported successfully', { count: validItems.length }, 'saved-items');
      return true;
    } catch (error) {
      logger.error('Failed to import saved items', error, 'saved-items');
      return false;
    }
  }

  /**
   * Update liked items metadata for user profile and conversation context
   * This helps Emma understand user preferences over time
   */
  async updateLikedItemsMetadata(params: {
    userId: string;
    likedItem: {
      title: string;
      brand?: string;
      category?: string;
      timestamp: string;
    };
    conversationId?: string;
  }): Promise<boolean> {
    try {
      // Store liked items metadata in AsyncStorage for quick access
      const LIKED_ITEMS_METADATA_KEY = `liked_items_metadata_${params.userId}`;

      // Get existing metadata
      const existingMetadata = await AsyncStorage.getItem(LIKED_ITEMS_METADATA_KEY);
      let metadata = existingMetadata ? JSON.parse(existingMetadata) : { items: [], lastUpdated: null };

      // Add new liked item to metadata
      metadata.items.push(params.likedItem);
      metadata.lastUpdated = new Date().toISOString();

      // Keep only last 50 liked items to prevent storage bloat
      if (metadata.items.length > 50) {
        metadata.items = metadata.items.slice(-50);
      }

      // Store updated metadata
      await AsyncStorage.setItem(LIKED_ITEMS_METADATA_KEY, JSON.stringify(metadata));

      logger.info('Liked items metadata updated', {
        userId: params.userId,
        totalLiked: metadata.items.length
      }, 'saved-items');

      return true;
    } catch (error) {
      logger.error('Failed to update liked items metadata', error, 'saved-items');
      return false;
    }
  }

  /**
   * Get liked items metadata for conversation context
   * Returns recent liked items to help Emma make better recommendations
   */
  async getLikedItemsMetadata(userId: string, limit: number = 10): Promise<{
    title: string;
    brand?: string;
    category?: string;
    timestamp: string;
  }[]> {
    try {
      const LIKED_ITEMS_METADATA_KEY = `liked_items_metadata_${userId}`;
      const existingMetadata = await AsyncStorage.getItem(LIKED_ITEMS_METADATA_KEY);

      if (!existingMetadata) {
        return [];
      }

      const metadata = JSON.parse(existingMetadata);
      // Return most recent liked items
      return (metadata.items || []).slice(-limit).reverse();
    } catch (error) {
      logger.error('Failed to get liked items metadata', error, 'saved-items');
      return [];
    }
  }
}

export const savedItemsService = new SavedItemsService();
export { SavedItemsService, type SavedItem };
