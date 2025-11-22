// src/components/screens/SearchScreen.tsx
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TextInput,
  Dimensions,
  TouchableOpacity,
  FlatList,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search as SearchIcon, Image as ImageIcon, Filter, ArrowLeft } from 'lucide-react-native';

// UI Components
import { Heading, AppText } from '../ui/Typography';
import VisualResultCard from '../ui/VisualResultCard';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { SearchEmptyState, NoResultsEmptyState } from '../ui/EmptyStates';
import { FashionLoader, LoadingOverlay } from '../ui/FashionLoader';
import Toast from '../ui/Toast';
import { SearchProviderSettings } from '../settings/SearchProviderSettings';

// Services and State
import { colors } from '../../constants/colors';
import { googleCustomSearchService, SearchResult } from '../../services/search';
import { savedItemsService } from '../../services/savedItemsService';
import { searchHistoryService } from '../../services/searchHistoryService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigation } from '@react-navigation/native';

interface SearchScreenProps {
  onClose?: () => void;
}

export default function SearchScreen({ onClose }: SearchScreenProps = {}) {
  const navigation = useNavigation();
  const { user, isAuthenticated } = useAuth();
  
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreResults, setHasMoreResults] = useState(false);
  const [nextStartIndex, setNextStartIndex] = useState<number | undefined>();
  
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(new Set());
  const [isSearchInputFocused, setIsSearchInputFocused] = useState(false);
  const [refreshing, setRefreshing] = useState(false);


  // Toast state
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<'success' | 'error' | 'warning' | 'info'>('success');

  const showToast = (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  };
  
  useEffect(() => {
    const initializeServices = async () => {
      try {
        await savedItemsService.initialize();
        const savedItems = await savedItemsService.getSavedItems();
        setSavedItemIds(new Set(savedItems.map(item => item.id)));
        console.log('✅ Saved items initialized successfully');
      } catch (error) {
        console.error('⚠️ Failed to initialize saved items service:', error);
      }
    };
    initializeServices();
  }, []);

  const handleSearch = async (query: string) => {
    if (!query.trim()) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }

    if (isSearching) {
      console.log('🚫 Search already in progress, skipping duplicate');
      return;
    }

    setIsSearching(true);
    setHasSearched(true);
    setSearchResults([]);

    try {
      console.log(`🔍 Starting Google Custom Search for: "${query}"`);
      const response = await googleCustomSearchService.search(query, 1, 8); // Start with 8 results
      
      if (response.results.length > 0) {
        console.log(`✅ Google Custom Search successful: Found ${response.results.length} items`);
        setSearchResults(response.results);
        setHasMoreResults(response.hasMore);
        setNextStartIndex(response.nextStartIndex);
        searchHistoryService.addSearchQuery(query.trim(), response.results.length);
      } else {
        console.log('❌ Search returned no results.');
        setSearchResults([]);
        setHasMoreResults(false);
        setNextStartIndex(undefined);
      }
    } catch (error) {
      console.error('❌ Google Custom Search error:', error);
      setSearchResults([]);
      setHasMoreResults(false);
      setNextStartIndex(undefined);
    } finally {
      setIsSearching(false);
    }
  };


  const handleLoadMore = async () => {
    if (!nextStartIndex || isLoadingMore || !searchQuery.trim()) {
      return;
    }

    setIsLoadingMore(true);

    try {
      console.log(`🔍 Loading more results for: "${searchQuery}" (start: ${nextStartIndex})`);
      const response = await googleCustomSearchService.loadMoreResults(searchQuery, nextStartIndex, 8);
      
      if (response.results.length > 0) {
        console.log(`✅ Loaded ${response.results.length} more results`);
        setSearchResults(prev => [...prev, ...response.results]);
        setHasMoreResults(response.hasMore);
        setNextStartIndex(response.nextStartIndex);
      } else {
        console.log('❌ No more results available');
        setHasMoreResults(false);
        setNextStartIndex(undefined);
      }
    } catch (error) {
      console.error('❌ Load more error:', error);
      setHasMoreResults(false);
      setNextStartIndex(undefined);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleItemPress = (item: SearchResult) => {
    // Map FashionSearchResult to ProductPreviewModal format
    const mappedProduct = {
      id: item.id,
      title: item.title,
      brand: item.brand,
      price: item.price,
      image: item.image,
      description: item.description,
      url: item.url,
      source: 'web' as const
    };
    setSelectedProduct(mappedProduct);
    setShowProductModal(true);
  };

  const handleItemSave = async (item: SearchResult) => {
    if (!isAuthenticated) {
      return;
    }

    try {
      const savedItem = {
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        image: item.image,
        source: 'web' as 'web' | 'database',
        url: item.url,
        savedAt: new Date().toISOString(),
      };

      const success = await savedItemsService.toggleItemSaved(savedItem);
      
      if (success) {
        setSavedItemIds(prev => {
          const newSet = new Set(prev);
          if (newSet.has(item.id)) {
            newSet.delete(item.id);
          } else {
            newSet.add(item.id);
          }
          return newSet;
        });
        
        console.log('✅ Item save toggled:', item.title);
      }
    } catch (error) {
      console.error('❌ Failed to save item:', error);
    }
  };

  const handleAddToWardrobe = async (item: SearchResult) => {
    if (!isAuthenticated) {
      showToast('Please sign in to add items to your wardrobe', 'warning');
      return;
    }

    try {
      console.log('👗 Adding item to wardrobe:', item.title);
      
      // Convert SearchResult to SearchResultItem format expected by the service
      const searchResultItem = {
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        image: item.image,
        source: 'web' as 'web' | 'database',
        url: item.url,
      };

      const result = await searchItemToWardrobeService.saveToWardrobe(searchResultItem);
      
      if (result.success) {
        console.log('✅ Item added to wardrobe successfully:', result.message);
        showToast(`✨ "${item.title}" added to wardrobe!`, 'success');
      } else {
        console.error('❌ Failed to add item to wardrobe:', result.message);
        if (result.message.includes('already in wardrobe')) {
          showToast(`"${item.title}" is already in your wardrobe`, 'info');
        } else {
          showToast('Failed to add item to wardrobe', 'error');
        }
      }
    } catch (error) {
      console.error('❌ Failed to add item to wardrobe:', error);
      showToast('Something went wrong. Please try again.', 'error');
    }
  };

  const handleMappedItemSave = async (mappedProduct: any) => {
    if (!isAuthenticated) {
      return;
    }

    try {
      const savedItem = {
        id: mappedProduct.url,
        title: mappedProduct.title,
        brand: mappedProduct.brand,
        price: mappedProduct.price,
        image: mappedProduct.image,
        source: 'web' as 'web' | 'database',
        url: mappedProduct.url,
        savedAt: new Date().toISOString(),
      };

      const success = await savedItemsService.toggleItemSaved(savedItem);
      
      if (success) {
        setSavedItemIds(prev => {
          const newSet = new Set(prev);
          if (newSet.has(mappedProduct.url)) {
            newSet.delete(mappedProduct.url);
          } else {
            newSet.add(mappedProduct.url);
          }
          return newSet;
        });
        
        console.log('✅ Item save toggled:', mappedProduct.title);
      }
    } catch (error) {
      console.error('❌ Failed to save item:', error);
    }
  };

  const handleMappedAddToWardrobe = async (mappedProduct: any) => {
    if (!isAuthenticated) {
      showToast('Please sign in to add items to your wardrobe', 'warning');
      return;
    }

    try {
      console.log('👗 Adding mapped item to wardrobe:', mappedProduct.title);
      
      // Convert mapped product to SearchResultItem format expected by the service
      const searchResultItem = {
        id: mappedProduct.id,
        title: mappedProduct.title,
        brand: mappedProduct.brand,
        price: mappedProduct.price,
        image: mappedProduct.image,
        source: mappedProduct.source || 'web' as 'web' | 'database',
        url: mappedProduct.url,
      };

      const result = await searchItemToWardrobeService.saveToWardrobe(searchResultItem);
      
      if (result.success) {
        console.log('✅ Item added to wardrobe successfully:', result.message);
        showToast(`✨ "${mappedProduct.title}" added to wardrobe!`, 'success');
      } else {
        console.error('❌ Failed to add item to wardrobe:', result.message);
        if (result.message.includes('already in wardrobe')) {
          showToast(`"${mappedProduct.title}" is already in your wardrobe`, 'info');
        } else {
          showToast('Failed to add item to wardrobe', 'error');
        }
      }
    } catch (error) {
      console.error('❌ Failed to add item to wardrobe:', error);
      showToast('Something went wrong. Please try again.', 'error');
    }
  };

  const renderResultItem = ({ item }: { item: SearchResult }) => (
    <VisualResultCard
      key={item.id}
      id={item.id}
      title={item.title}
      brand={item.brand}
      price={item.price}
      image={item.image}
      source="web"
      isLiked={savedItemIds.has(item.id)}
      url={item.url}
      onPress={() => handleItemPress(item)}
      onWardrobe={() => handleAddToWardrobe(item)}
      onLike={() => handleItemSave(item)}
    />
  );

  // Pull-to-refresh handler
  const onRefresh = async () => {
    if (!hasSearched || !searchQuery.trim()) {
      // If no search has been performed, just reset state
      setRefreshing(false);
      return;
    }

    setRefreshing(true);
    try {
      await handleSearch(searchQuery);
      console.log('✅ Search results refreshed via pull-to-refresh');
    } catch (error) {
      console.error('❌ Error refreshing search:', error);
    } finally {
      setRefreshing(false);
    }
  };

  // ... [Rest of the UI rendering logic]

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => onClose ? onClose() : navigation.goBack()}>
          <ArrowLeft size={24} color={colors.primary} />
        </TouchableOpacity>
        <View style={styles.searchInputContainer}>
          <SearchIcon color={colors.text.secondary} size={20} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search for fashion..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={() => handleSearch(searchQuery)}
            onFocus={() => setIsSearchInputFocused(true)}
            onBlur={() => setIsSearchInputFocused(false)}
            returnKeyType="search"
          />
          <View style={styles.searchActionsContainer}>
            <SearchProviderSettings />
          </View>
        </View>
      </View>

      {/* Conditional Rendering */}
      {isSearching ? (
              <View style={styles.searchLoadingContainer}>
                <FashionLoader size={48} />
          <AppText style={styles.searchLoadingText}>
            Finding the best items for you...
          </AppText>
              </View>
      ) : hasSearched && searchResults.length === 0 ? (
        <NoResultsEmptyState query={searchQuery} onRetry={() => handleSearch(searchQuery)} />
      ) : hasSearched && searchResults.length > 0 ? (
        <FlatList
          data={searchResults}
          renderItem={renderResultItem}
          keyExtractor={(item) => item.id}
          numColumns={2}
          style={styles.resultsGrid}
          contentContainerStyle={styles.resultsGridContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          ListFooterComponent={() => (
            <View style={styles.loadMoreContainer}>
              {hasMoreResults && !isLoadingMore && (
                <TouchableOpacity
                  style={styles.loadMoreButton}
                  onPress={handleLoadMore}
                  activeOpacity={0.8}
                >
                  <AppText style={styles.loadMoreText}>Load More Results</AppText>
                </TouchableOpacity>
              )}
              {isLoadingMore && (
                <View style={styles.loadingMoreContainer}>
                  <FashionLoader size={32} />
                  <AppText style={styles.loadingMoreText}>Loading more...</AppText>
                </View>
              )}
              {!hasMoreResults && searchResults.length > 8 && (
                <AppText style={styles.endOfResultsText}>
                  That's all the results we found!
                </AppText>
              )}
            </View>
          )}
        />
      ) : (
        <SearchEmptyState />
      )}
      
      {/* Modals */}
      {selectedProduct && (
        <ProductPreviewModal
          visible={showProductModal}
          onClose={() => setShowProductModal(false)}
          product={selectedProduct}
          isSaved={selectedProduct?.url ? savedItemIds.has(selectedProduct.url) : false}
          onSave={() => selectedProduct && handleMappedItemSave(selectedProduct)}
          onTryOn={() => { /* Navigate to Try On */ }}
          onAddToWardrobe={() => selectedProduct && handleMappedAddToWardrobe(selectedProduct)}
        />
      )}

      {/* Toast Notification */}
      <Toast
        visible={toastVisible}
        message={toastMessage}
        type={toastType}
        onHide={() => setToastVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.light,
  },
  backButton: {
    padding: 8,
  },
  searchInputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.off,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: colors.text.primary,
  },
  searchActionsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchActionButton: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: colors.background.main,
  },
  searchLoadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  searchLoadingText: {
    marginTop: 16,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  resultsGrid: {
    flex: 1,
  },
  resultsGridContent: {
    padding: 8,
  },
  loadMoreContainer: {
    alignItems: 'center',
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  loadMoreButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  loadMoreText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  loadingMoreContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  loadingMoreText: {
    color: colors.text.secondary,
    fontSize: 14,
  },
  endOfResultsText: {
    color: colors.text.secondary,
    fontSize: 14,
    textAlign: 'center',
    fontStyle: 'italic',
  },
}); 
