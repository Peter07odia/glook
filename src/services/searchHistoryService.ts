import AsyncStorage from '@react-native-async-storage/async-storage';

export interface SearchHistoryItem {
  id: string;
  query: string;
  timestamp: number;
  resultCount?: number;
}

class SearchHistoryService {
  private readonly STORAGE_KEY = 'searchHistory';
  private readonly MAX_HISTORY_SIZE = 50;

  async getSearchHistory(): Promise<SearchHistoryItem[]> {
    try {
      const stored = await AsyncStorage.getItem(this.STORAGE_KEY);
      if (!stored) return [];
      
      const history: SearchHistoryItem[] = JSON.parse(stored);
      // Sort by timestamp (most recent first)
      return history.sort((a, b) => b.timestamp - a.timestamp);
    } catch (error) {
      console.error('Error getting search history:', error);
      return [];
    }
  }

  async addSearchQuery(query: string, resultCount?: number): Promise<void> {
    try {
      const trimmedQuery = query.trim();
      if (!trimmedQuery) return;

      const history = await this.getSearchHistory();
      
      // Remove duplicate if exists
      const filteredHistory = history.filter(item => 
        item.query.toLowerCase() !== trimmedQuery.toLowerCase()
      );

      // Add new search at the beginning
      const newItem: SearchHistoryItem = {
        id: Date.now().toString(),
        query: trimmedQuery,
        timestamp: Date.now(),
        resultCount,
      };

      const updatedHistory = [newItem, ...filteredHistory];
      
      // Keep only the most recent items
      const limitedHistory = updatedHistory.slice(0, this.MAX_HISTORY_SIZE);

      await AsyncStorage.setItem(this.STORAGE_KEY, JSON.stringify(limitedHistory));
    } catch (error) {
      console.error('Error adding search query:', error);
    }
  }

  async removeSearchQuery(id: string): Promise<void> {
    try {
      const history = await this.getSearchHistory();
      const filteredHistory = history.filter(item => item.id !== id);
      await AsyncStorage.setItem(this.STORAGE_KEY, JSON.stringify(filteredHistory));
    } catch (error) {
      console.error('Error removing search query:', error);
    }
  }

  async clearAllHistory(): Promise<void> {
    try {
      await AsyncStorage.removeItem(this.STORAGE_KEY);
    } catch (error) {
      console.error('Error clearing search history:', error);
    }
  }

  async getRecentSearches(limit: number = 10): Promise<SearchHistoryItem[]> {
    try {
      const history = await this.getSearchHistory();
      return history.slice(0, limit);
    } catch (error) {
      console.error('Error getting recent searches:', error);
      return [];
    }
  }

  async searchInHistory(query: string): Promise<SearchHistoryItem[]> {
    try {
      const history = await this.getSearchHistory();
      const lowercaseQuery = query.toLowerCase();
      
      return history.filter(item =>
        item.query.toLowerCase().includes(lowercaseQuery)
      );
    } catch (error) {
      console.error('Error searching in history:', error);
      return [];
    }
  }
}

export const searchHistoryService = new SearchHistoryService();