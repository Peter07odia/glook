// Search Store - Manages progressive loading and AI-powered search state
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { UnifiedSearchResult, UnifiedSearchResponse } from '../../services/unifiedGoogleFirecrawlService';

export interface SearchState {
  // Current search
  currentQuery: string;
  setCurrentQuery: (query: string) => void;

  // All results
  allResults: UnifiedSearchResult[];
  setAllResults: (results: UnifiedSearchResult[]) => void;

  // Progressive loading state
  displayedResults: UnifiedSearchResult[];
  currentBatch: number;
  batchSize: number;
  hasMore: boolean;
  isLoadingMore: boolean;

  // Progressive loading actions
  loadNextBatch: () => void;
  setLoadingMore: (loading: boolean) => void;
  resetBatches: () => void;

  // Search metadata
  totalResults: number;
  searchStats: {
    searched: number;
    productsDetected: number;
    scraped: number;
    cached: number;
    failed: number;
    aiRequired: number;
  } | null;
  aiInterventionRequired: boolean;

  // Update search results
  updateSearchResults: (response: UnifiedSearchResponse) => void;

  // Search history
  searchHistory: string[];
  addToHistory: (query: string) => void;
  clearHistory: () => void;

  // Search filters and sorting
  filters: {
    productsOnly: boolean;
    minConfidence: number;
    scrapedOnly: boolean;
    hasPricing: boolean;
  };
  sortBy: 'relevance' | 'price' | 'rating' | 'availability';
  setFilters: (filters: Partial<SearchState['filters']>) => void;
  setSortBy: (sortBy: SearchState['sortBy']) => void;

  // Loading states
  isSearching: boolean;
  setIsSearching: (searching: boolean) => void;
  
  // Error handling
  searchError: string | null;
  setSearchError: (error: string | null) => void;

  // Clear all search data
  clearSearch: () => void;
}

export const useSearchStore = create<SearchState>()(
  persist(
    (set, get) => ({
      // Current search
      currentQuery: '',
      setCurrentQuery: (query) => set({ currentQuery: query }),

      // All results
      allResults: [],
      setAllResults: (results) => set({ allResults: results }),

      // Progressive loading state  
      displayedResults: [],
      currentBatch: 0,
      batchSize: 4,
      hasMore: false,
      isLoadingMore: false,

      // Progressive loading actions
      loadNextBatch: () => {
        const state = get();
        if (!state.hasMore || state.isLoadingMore) return;

        set({ isLoadingMore: true });

        // Calculate next batch
        const startIndex = state.currentBatch * state.batchSize;
        const endIndex = startIndex + state.batchSize;
        const nextBatch = state.allResults.slice(startIndex, endIndex);
        
        // Add to displayed results
        const newDisplayedResults = [...state.displayedResults, ...nextBatch];
        const newCurrentBatch = state.currentBatch + 1;
        const newHasMore = endIndex < state.allResults.length;

        console.log(`📦 Loading batch ${newCurrentBatch}: ${nextBatch.length} new results`);
        console.log(`📊 Total displayed: ${newDisplayedResults.length}/${state.allResults.length}`);

        set({
          displayedResults: newDisplayedResults,
          currentBatch: newCurrentBatch,
          hasMore: newHasMore,
          isLoadingMore: false
        });
      },

      setLoadingMore: (loading) => set({ isLoadingMore: loading }),

      resetBatches: () => {
        const state = get();
        const initialBatch = state.allResults.slice(0, state.batchSize);
        
        set({
          displayedResults: initialBatch,
          currentBatch: 1,
          hasMore: state.allResults.length > state.batchSize,
          isLoadingMore: false
        });

        console.log(`🔄 Reset batches: showing ${initialBatch.length}/${state.allResults.length} results`);
      },

      // Search metadata
      totalResults: 0,
      searchStats: null,
      aiInterventionRequired: false,

      // Update search results
      updateSearchResults: (response) => {
        const initialBatch = response.results.slice(0, response.batchSize);
        
        set({
          allResults: response.results,
          displayedResults: initialBatch,
          currentBatch: 1,
          batchSize: response.batchSize,
          hasMore: response.hasMore,
          totalResults: response.totalResults,
          searchStats: response.stats,
          aiInterventionRequired: response.aiInterventionRequired,
          searchError: null,
          isLoadingMore: false
        });

        console.log('🔍 Search results updated:', {
          total: response.totalResults,
          showing: initialBatch.length,
          hasMore: response.hasMore,
          stats: response.stats
        });
      },

      // Search history
      searchHistory: [],
      addToHistory: (query) => {
        const trimmedQuery = query.trim();
        if (!trimmedQuery) return;

        set((state) => {
          const existingIndex = state.searchHistory.indexOf(trimmedQuery);
          let newHistory = [...state.searchHistory];
          
          // Remove if exists (to move to front)
          if (existingIndex !== -1) {
            newHistory.splice(existingIndex, 1);
          }
          
          // Add to front
          newHistory.unshift(trimmedQuery);
          
          // Keep only last 10 searches
          newHistory = newHistory.slice(0, 10);
          
          return { searchHistory: newHistory };
        });
      },

      clearHistory: () => set({ searchHistory: [] }),

      // Search filters and sorting
      filters: {
        productsOnly: false,
        minConfidence: 0.4,
        scrapedOnly: false,
        hasPricing: false
      },
      sortBy: 'relevance',
      
      setFilters: (newFilters) => {
        set((state) => ({
          filters: { ...state.filters, ...newFilters }
        }));
      },

      setSortBy: (sortBy) => set({ sortBy }),

      // Loading states
      isSearching: false,
      setIsSearching: (searching) => set({ isSearching: searching }),

      // Error handling
      searchError: null,
      setSearchError: (error) => set({ searchError: error }),

      // Clear all search data
      clearSearch: () => set({
        currentQuery: '',
        allResults: [],
        displayedResults: [],
        currentBatch: 0,
        hasMore: false,
        totalResults: 0,
        searchStats: null,
        aiInterventionRequired: false,
        isSearching: false,
        isLoadingMore: false,
        searchError: null
      })
    }),
    {
      name: 'search-store',
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist search history and preferences, not search results
      partialize: (state) => ({
        searchHistory: state.searchHistory,
        filters: state.filters,
        sortBy: state.sortBy,
        batchSize: state.batchSize
      })
    }
  )
);