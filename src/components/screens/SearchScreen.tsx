// src/components/screens/SearchScreen.tsx
import React, { useState, useEffect } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  RefreshControl,
  Alert,
  Image,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search as SearchIcon, Camera, X, ArrowLeft, TrendingUp } from 'lucide-react-native';

// UI Components
import { Heading, AppText } from '../ui/Typography';
import VisualResultCard from '../ui/VisualResultCard';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { shouldEnableHotspotInspection } from '../ui/inspectorState';
import { SearchEmptyState, NoResultsEmptyState } from '../ui/EmptyStates';
import { AppSpinner, LoadingStateBlock, ProductGridSkeleton } from '../ui/FashionLoader';
import Toast from '../ui/Toast';
// Search provider toggle removed — SerpAPI is the sole provider

// Services and State
import { colors } from '../../constants/colors';
import { googleCustomSearchService, SearchResult } from '../../services/search';
import { savedItemsService } from '../../services/savedItemsService';
import { searchHistoryService } from '../../services/searchHistoryService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { buildFullImagePreparationRequest } from '../../services/garmentPreparationModel';
import { trendingItemsService } from '../../services/trendingItemsService';
import { reverseImageSearchService } from '../../services/reverseImageSearchService';
import { useAuth } from '../../contexts/AuthContext';
import { useUserStore } from '../../lib/store/userStore';
import { buildPersonalizationProfile } from '../../lib/personalization';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../../types/navigation';
import FeatureTip from '../tutorial/FeatureTip';
import {
  getNextVisibleTrendingCount,
  getVisibleTrendingResults,
  toggleLikedId,
} from './searchScreenState';

interface SearchScreenProps {
  onClose?: () => void;
}

const TRENDING_PAGE_SIZE = 8;

// SerpAPI returns all results in a single call (hasMore is always false), so
// the initial request size is the ONLY lever on how many products the user
// sees. The fashion-search edge function clamps `num` to 60, so request the
// full ceiling rather than a small page.
const SEARCH_RESULT_LIMIT = 60;

export default function SearchScreen({ onClose }: SearchScreenProps = {}) {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'SearchScreen'>>();
  const mode = route.params?.mode ?? 'search';
  const initialQuery = route.params?.initialQuery;
  const isTrending = mode === 'trending';
  const { isAuthenticated, user } = useAuth();
  const onboardingProfile = useUserStore(state => state.user);
  const personalization = buildPersonalizationProfile(onboardingProfile);
  
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [queryImageUri, setQueryImageUri] = useState<string | null>(null);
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
  const [isTrendingLoading, setIsTrendingLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [trendingVisibleCount, setTrendingVisibleCount] = useState(TRENDING_PAGE_SIZE);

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
      } catch (error) {
        console.error('⚠️ Failed to initialize saved items service:', error);
      }

      try {
        const recent = await searchHistoryService.getRecentSearches(8);
        setRecentSearches(recent.map(item => item.query));
      } catch (error) {
        console.error('⚠️ Failed to load recent searches:', error);
      }
    };
    initializeServices();
  }, []);

  useEffect(() => {
    if (!isTrending) return;
    let cancelled = false;

    const loadTrending = async () => {
      setIsTrendingLoading(true);
      try {
        const items = await trendingItemsService.getTrendingItems();
        if (!cancelled) {
          setSearchResults(items);
          setHasSearched(true);
          setHasMoreResults(false);
          setNextStartIndex(undefined);
          setTrendingVisibleCount(TRENDING_PAGE_SIZE);
        }
      } catch (error) {
        console.error('Failed to load trending items:', error);
      } finally {
        if (!cancelled) setIsTrendingLoading(false);
      }
    };

    loadTrending();
    return () => { cancelled = true; };
  }, [isTrending]);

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
    setQueryImageUri(null);

    try {
      console.log(`🔍 Starting Google Custom Search for: "${query}"`);
      const response = await googleCustomSearchService.search(query, 1, SEARCH_RESULT_LIMIT, {
        cacheEnabled: true,
        personalization,
        surface: 'search',
      });
      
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


  const runImageSearch = async (source: 'camera' | 'library') => {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Permission needed', 'We need camera access to search by photo.');
          return;
        }
      }
      const picker = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.7 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.7 });
      if (picker.canceled || !picker.assets?.[0]?.uri) return;

      const imageUri = picker.assets[0].uri;
      setIsSearching(true);
      setHasSearched(true);
      setSearchResults([]);
      setSearchQuery('');
      setHasMoreResults(false);
      setNextStartIndex(undefined);
      setQueryImageUri(imageUri);

      const { results } = await reverseImageSearchService.searchByImageUri(imageUri, user?.id ?? null);
      setSearchResults(results);
    } catch (error) {
      console.error('❌ Reverse image search error:', error);
      setQueryImageUri(null);
      Alert.alert('Image search', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleImageSearchPress = () => {
    Alert.alert('Search by photo', 'Find products that match a photo.', [
      { text: 'Take Photo', onPress: () => runImageSearch('camera') },
      { text: 'Choose from Library', onPress: () => runImageSearch('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const clearImageSearch = () => {
    setQueryImageUri(null);
    setSearchResults([]);
    setHasSearched(false);
    setHasMoreResults(false);
    setNextStartIndex(undefined);
  };

  // Auto-search when navigated with an initialQuery (e.g. from "Find pieces" in chat)
  useEffect(() => {
    if (initialQuery && !isTrending) {
      setSearchQuery(initialQuery);
      handleSearch(initialQuery);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const handleLoadMore = async () => {
    if (isTrending) {
      setTrendingVisibleCount(prev =>
        getNextVisibleTrendingCount(prev, searchResults.length, TRENDING_PAGE_SIZE)
      );
      return;
    }

    if (!nextStartIndex || isLoadingMore || !searchQuery.trim()) {
      return;
    }

    setIsLoadingMore(true);

    try {
      console.log(`🔍 Loading more results for: "${searchQuery}" (start: ${nextStartIndex})`);
      const response = await googleCustomSearchService.loadMoreResults(searchQuery, nextStartIndex, SEARCH_RESULT_LIMIT, {
        cacheEnabled: true,
        personalization,
        surface: 'search',
      });
      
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
      hotspotImage: item.hotspotImage,
      hotspotSource: item.hotspotSource,
      originalImageUrl: item.originalImageUrl,
      description: item.description,
      url: item.url,
      source: item.source || 'web',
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
        setSavedItemIds(prev => toggleLikedId(prev, item.id));
        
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
        // Save in place — stay on the trending/search results so the user
        // keeps their scroll position. The toast confirms the save.
        showToast(`✨ "${item.title}" added to wardrobe!`, 'success');
      } else {
        if (result.message.includes('already in wardrobe')) {
          console.log('ℹ️ Item already in wardrobe:', item.title);
          showToast(`"${item.title}" is already in your wardrobe`, 'info');
        } else {
          console.error('❌ Failed to add item to wardrobe:', result.message);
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
        id: mappedProduct.id,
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
        setSavedItemIds(prev => toggleLikedId(prev, mappedProduct.id));
        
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
        // Save in place — close the product modal back to the trending/search
        // results instead of switching to the Wardrobe tab. The toast confirms.
        showToast(`✨ "${mappedProduct.title}" added to wardrobe!`, 'success');
        setShowProductModal(false);
      } else {
        if (result.message.includes('already in wardrobe')) {
          console.log('ℹ️ Item already in wardrobe:', mappedProduct.title);
          showToast(`"${mappedProduct.title}" is already in your wardrobe`, 'info');
        } else {
          console.error('❌ Failed to add item to wardrobe:', result.message);
          showToast('Failed to add item to wardrobe', 'error');
        }
      }
    } catch (error) {
      console.error('❌ Failed to add item to wardrobe:', error);
      showToast('Something went wrong. Please try again.', 'error');
    }
  };

  const navigateToTryOnWithProduct = (item: SearchResult) => {
    if (!item.image) return;
    (navigation as any).navigate('Main', {
      screen: 'TryOn',
      params: {
        preparation: buildFullImagePreparationRequest({
          sourceImageUrl: item.image,
          sourceTitle: item.title,
          sourceType: 'search',
          label: item.title,
        }),
      },
    });
  };

  const renderResultItem = ({ item }: { item: SearchResult }) => {
    const usesHotspotInspection = shouldEnableHotspotInspection(item);
    return (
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
        // Trending cards show only the Like button — Try-On (and the
        // fallback Wardrobe primary action) live in the product modal that
        // opens on tap. Regular search keeps the inline Try-On affordance.
        onTryOn={isTrending || usesHotspotInspection ? undefined : () => navigateToTryOnWithProduct(item)}
        onWardrobe={isTrending || usesHotspotInspection ? undefined : () => handleAddToWardrobe(item)}
        onLike={() => handleItemSave(item)}
      />
    );
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      if (isTrending) {
        const items = await trendingItemsService.refreshTrendingItems();
        setSearchResults(items);
        setTrendingVisibleCount(TRENDING_PAGE_SIZE);
      } else {
        if (!hasSearched || !searchQuery.trim()) {
          setRefreshing(false);
          return;
        }
        await handleSearch(searchQuery);
      }
    } catch (error) {
      console.error('Error refreshing:', error);
    } finally {
      setRefreshing(false);
    }
  };

  // ... [Rest of the UI rendering logic]
  const displayedResults = isTrending
    ? getVisibleTrendingResults(searchResults, trendingVisibleCount)
    : searchResults;
  const canShowMoreTrending = isTrending && trendingVisibleCount < searchResults.length;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => onClose ? onClose() : navigation.goBack()}>
          <ArrowLeft size={24} color={colors.primary} />
        </TouchableOpacity>
        {isTrending ? (
          <View style={styles.trendingHeaderContent}>
            <TrendingUp size={20} color={colors.primary} />
            <Heading style={styles.trendingTitle}>Trending This Week</Heading>
          </View>
        ) : (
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
              <TouchableOpacity
                style={styles.searchActionButton}
                onPress={handleImageSearchPress}
                accessibilityRole="button"
                accessibilityLabel="Search by photo"
              >
                <Camera size={20} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* Reverse-image-search query chip */}
      {queryImageUri && (
        <View style={styles.queryImageChip}>
          <Image source={{ uri: queryImageUri }} style={styles.queryImageThumb} />
          <AppText style={styles.queryImageLabel}>Matches for your photo</AppText>
          <TouchableOpacity
            style={styles.queryImageClose}
            onPress={clearImageSearch}
            accessibilityRole="button"
            accessibilityLabel="Clear photo search"
          >
            <X size={18} color={colors.text.secondary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Conditional Rendering */}
      {(isSearching || isTrendingLoading) ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }}>
          <LoadingStateBlock message={isTrending ? 'Loading trending items...' : 'Finding the best items for you...'}>
            <ProductGridSkeleton />
          </LoadingStateBlock>
        </ScrollView>
      ) : hasSearched && searchResults.length === 0 ? (
        isTrending ? (
          <View style={styles.searchLoadingContainer}>
            <AppText style={styles.searchLoadingText}>
              No trending items available right now. Pull down to refresh.
            </AppText>
          </View>
        ) : (
          <NoResultsEmptyState query={searchQuery} onRetry={() => handleSearch(searchQuery)} />
        )
      ) : hasSearched && searchResults.length > 0 ? (
        <FlatList
          data={displayedResults}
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
              {((isTrending && canShowMoreTrending) || (!isTrending && hasMoreResults)) && !isLoadingMore && (
                <TouchableOpacity
                  style={styles.loadMoreButton}
                  onPress={handleLoadMore}
                  activeOpacity={0.8}
                >
                  <AppText style={styles.loadMoreText}>
                    {isTrending ? 'Show more' : 'Load More Results'}
                  </AppText>
                </TouchableOpacity>
              )}
              {isLoadingMore && (
                <View style={styles.loadingMoreContainer}>
                  <AppSpinner size={32} />
                  <AppText style={styles.loadingMoreText}>Loading more...</AppText>
                </View>
              )}
              {!isTrending && !hasMoreResults && searchResults.length > 8 && (
                <AppText style={styles.endOfResultsText}>
                  That's all the results we found!
                </AppText>
              )}
            </View>
          )}
        />
      ) : (
        <SearchEmptyState
          recentSearches={recentSearches}
          onTrendingSearch={(query) => {
            setSearchQuery(query);
            handleSearch(query);
          }}
        />
      )}
      
      {/* Modals */}
      {selectedProduct && (
        <ProductPreviewModal
          visible={showProductModal}
          onClose={() => setShowProductModal(false)}
          product={selectedProduct}
          enableHotspotInspection={shouldEnableHotspotInspection(selectedProduct)}
          isSaved={selectedProduct?.id ? savedItemIds.has(selectedProduct.id) : false}
          onSave={() => selectedProduct && handleMappedItemSave(selectedProduct)}
          onTryOn={shouldEnableHotspotInspection(selectedProduct) ? undefined : () => {
            if (!selectedProduct?.image) return;
            setShowProductModal(false);
            (navigation as any).navigate('Main', {
              screen: 'TryOn',
              params: {
                preparation: buildFullImagePreparationRequest({
                  sourceImageUrl: selectedProduct.image,
                  sourceTitle: selectedProduct.title,
                  sourceType: 'search',
                  label: selectedProduct.title,
                }),
              },
            });
          }}
          onAddToWardrobe={
            shouldEnableHotspotInspection(selectedProduct)
              ? undefined
              : () => selectedProduct && handleMappedAddToWardrobe(selectedProduct)
          }
        />
      )}

      {/* Toast Notification */}
      <Toast
        visible={toastVisible}
        message={toastMessage}
        type={toastType}
        onHide={() => setToastVisible(false)}
      />
      <FeatureTip id="tip_search_trending" />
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
  trendingHeaderContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 4,
  },
  trendingTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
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
  queryImageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.background.off,
  },
  queryImageThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: colors.background.main,
  },
  queryImageLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
  },
  queryImageClose: {
    padding: 4,
  },
  searchLoadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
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
