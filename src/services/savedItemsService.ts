import { withProductPhotos } from '../lib/productImages';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../lib/logger';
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

const SAVED_ITEMS_KEY = 'colorsoflife_saved_items';
const MAX_SAVED_ITEMS = 1000; // Prevent unlimited storage growth

class SavedItemsService {
  private savedItemsCache: Set<string> = new Set();
  private isInitialized = false;

  /**
   * Initialize the service by loading saved items from storage
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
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

      const savedItems = await this.getSavedItems();
      
      // Check if item is already saved
      if (savedItems.some(saved => saved.id === item.id)) {
        logger.info('Item already saved', { itemId: item.id }, 'saved-items');
        return true;
      }

      // Add new item with timestamp
      const newItem: SavedItem = {
        ...item,
        savedAt: new Date().toISOString(),
      };

      savedItems.unshift(newItem); // Add to beginning

      // Limit saved items to prevent storage bloat
      if (savedItems.length > MAX_SAVED_ITEMS) {
        savedItems.splice(MAX_SAVED_ITEMS);
      }

      await AsyncStorage.setItem(SAVED_ITEMS_KEY, JSON.stringify(savedItems));
      this.savedItemsCache.add(item.id);

      logger.info('Item saved successfully', { itemId: item.id, totalSaved: savedItems.length }, 'saved-items');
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

      const savedItems = await this.getSavedItems();
      const filteredItems = savedItems.filter(item => item.id !== itemId);

      if (savedItems.length === filteredItems.length) {
        logger.info('Item was not saved', { itemId }, 'saved-items');
        return true;
      }

      await AsyncStorage.setItem(SAVED_ITEMS_KEY, JSON.stringify(filteredItems));
      this.savedItemsCache.delete(itemId);

      logger.info('Item unsaved successfully', { itemId, totalSaved: filteredItems.length }, 'saved-items');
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
   * Get all saved items
   */
  async getSavedItems(): Promise<SavedItem[]> {
    try {
      const stored = await AsyncStorage.getItem(SAVED_ITEMS_KEY);
      if (!stored) return [];

      const items = JSON.parse(stored);
      return Array.isArray(items) ? items.map(withProductPhotos) : [];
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
      await AsyncStorage.removeItem(SAVED_ITEMS_KEY);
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

      await AsyncStorage.setItem(SAVED_ITEMS_KEY, JSON.stringify(validItems));

      // Rebuild cache
      this.savedItemsCache = new Set(validItems.map(item => item.id));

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
