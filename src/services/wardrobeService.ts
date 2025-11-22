import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../lib/logger';

interface WardrobeItem {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  image?: string;
  flatLayImage?: string; // URL to flat lay converted image for virtual try-on
  source?: 'web' | 'database';
  url?: string;
  savedAt: string;
  rating?: number;
  reviewCount?: number;
  flatLayProcessingStatus?: 'pending' | 'processing' | 'completed' | 'failed'; // Processing status for flat lay conversion
}

const WARDROBE_ITEMS_KEY = 'colorsoflife_wardrobe_items';
const MAX_WARDROBE_ITEMS = 500; // Reasonable limit for wardrobe

class WardrobeService {
  private wardrobeItemsCache: Set<string> = new Set();
  private isInitialized = false;

  /**
   * Initialize the service by loading wardrobe items from storage
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      const wardrobeItems = await this.getWardrobeItems();
      this.wardrobeItemsCache = new Set(wardrobeItems.map(item => item.id));
      this.isInitialized = true;
      logger.info('WardrobeService initialized', { count: this.wardrobeItemsCache.size }, 'wardrobe');
    } catch (error) {
      logger.error('Failed to initialize WardrobeService', error, 'wardrobe');
      this.isInitialized = true; // Don't block the app
    }
  }

  /**
   * Add an item to wardrobe
   */
  async addItem(item: WardrobeItem): Promise<boolean> {
    try {
      await this.initialize();

      const wardrobeItems = await this.getWardrobeItems();
      
      // Check if item is already in wardrobe
      if (wardrobeItems.some(wardrobeItem => wardrobeItem.id === item.id)) {
        logger.info('Item already in wardrobe', { itemId: item.id }, 'wardrobe');
        return true;
      }

      // Add new item with timestamp
      const newItem: WardrobeItem = {
        ...item,
        savedAt: new Date().toISOString(),
      };

      wardrobeItems.unshift(newItem); // Add to beginning

      // Limit wardrobe items to prevent storage bloat
      if (wardrobeItems.length > MAX_WARDROBE_ITEMS) {
        wardrobeItems.splice(MAX_WARDROBE_ITEMS);
      }

      await AsyncStorage.setItem(WARDROBE_ITEMS_KEY, JSON.stringify(wardrobeItems));
      this.wardrobeItemsCache.add(item.id);

      logger.info('Item added to wardrobe successfully', { itemId: item.id, totalWardrobe: wardrobeItems.length }, 'wardrobe');
      return true;
    } catch (error) {
      logger.error('Failed to add item to wardrobe', error, 'wardrobe');
      return false;
    }
  }

  /**
   * Remove an item from wardrobe
   */
  async removeItem(itemId: string): Promise<boolean> {
    try {
      await this.initialize();

      const wardrobeItems = await this.getWardrobeItems();
      const filteredItems = wardrobeItems.filter(item => item.id !== itemId);

      if (wardrobeItems.length === filteredItems.length) {
        logger.info('Item was not in wardrobe', { itemId }, 'wardrobe');
        return true;
      }

      await AsyncStorage.setItem(WARDROBE_ITEMS_KEY, JSON.stringify(filteredItems));
      this.wardrobeItemsCache.delete(itemId);

      logger.info('Item removed from wardrobe successfully', { itemId, totalWardrobe: filteredItems.length }, 'wardrobe');
      return true;
    } catch (error) {
      logger.error('Failed to remove item from wardrobe', error, 'wardrobe');
      return false;
    }
  }

  /**
   * Check if an item is in wardrobe (fast cache lookup)
   */
  async isItemInWardrobe(itemId: string): Promise<boolean> {
    await this.initialize();
    return this.wardrobeItemsCache.has(itemId);
  }

  /**
   * Get all wardrobe items
   */
  async getWardrobeItems(): Promise<WardrobeItem[]> {
    try {
      const stored = await AsyncStorage.getItem(WARDROBE_ITEMS_KEY);
      if (!stored) return [];

      const items = JSON.parse(stored);
      return Array.isArray(items) ? items : [];
    } catch (error) {
      logger.error('Failed to get wardrobe items', error, 'wardrobe');
      return [];
    }
  }

  /**
   * Get wardrobe items count
   */
  async getWardrobeItemsCount(): Promise<number> {
    await this.initialize();
    return this.wardrobeItemsCache.size;
  }

  /**
   * Clear all wardrobe items
   */
  async clearAllWardrobeItems(): Promise<boolean> {
    try {
      await AsyncStorage.removeItem(WARDROBE_ITEMS_KEY);
      this.wardrobeItemsCache.clear();
      logger.info('All wardrobe items cleared', {}, 'wardrobe');
      return true;
    } catch (error) {
      logger.error('Failed to clear wardrobe items', error, 'wardrobe');
      return false;
    }
  }

  /**
   * Get recently added wardrobe items
   */
  async getRecentlyAddedItems(limit: number = 10): Promise<WardrobeItem[]> {
    const allItems = await this.getWardrobeItems();
    return allItems
      .sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime())
      .slice(0, limit);
  }

  /**
   * Search wardrobe items
   */
  async searchWardrobeItems(query: string): Promise<WardrobeItem[]> {
    const allItems = await this.getWardrobeItems();
    const searchTerm = query.toLowerCase().trim();
    
    if (!searchTerm) return allItems;

    return allItems.filter(item => 
      item.title.toLowerCase().includes(searchTerm) ||
      item.brand?.toLowerCase().includes(searchTerm)
    );
  }

  /**
   * Toggle item wardrobe state
   */
  async toggleItemWardrobe(item: WardrobeItem): Promise<boolean> {
    const isInWardrobe = await this.isItemInWardrobe(item.id);
    
    if (isInWardrobe) {
      return await this.removeItem(item.id);
    } else {
      return await this.addItem(item);
    }
  }
}

export const wardrobeService = new WardrobeService();
export { WardrobeService, type WardrobeItem };