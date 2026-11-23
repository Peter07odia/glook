// src/components/screens/SearchScreen.tsx
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { wardrobeSaveItemFrom } from '../../services/wardrobeSavePayload';
import { usePhotoSearchEntry } from './usePhotoSearchEntry';
import { haptics } from '../../lib/haptics';
import {
  View,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  RefreshControl,
  Alert,
  Dimensions,
  Image,
  Keyboard,
  Pressable,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search as SearchIcon, X, ArrowLeft, TrendingUp, Heart } from 'lucide-react-native';

// UI Components
import { Heading, AppText } from '../ui/Typography';
import VisualResultCard from '../ui/VisualResultCard';
import HotspotImageView from '../ui/HotspotImageView';
import { withProductPhotos } from '../../lib/productImages';
import { finderProductDetailsService } from '../../services/finderProductDetailsService';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import PhotoSearchSheet, { type PhotoSearchSource } from '../ui/PhotoSearchSheet';
import PulsingCameraButton from '../ui/PulsingCameraButton';
import { catalogBrowseService } from '../../services/catalogBrowseService';
import { formatProductPrice } from '../ui/productPresentation';
import { mergeSearchSources } from '../../lib/catalogSearch';
import { useCatalogTextSearch } from './useCatalogTextSearch';
import { applyShoppingDetails, canLookUpShoppingDetails, shoppingProductDetailsService } from '../../services/shoppingProductDetailsService';
import {
  buildSearchLandingChips,
  uniqueRecentSearches,
  type SearchLandingChip,
} from './searchLandingChips';
import { shouldEnableHotspotInspection } from '../ui/inspectorState';
import {
  SearchEmptyState,
  SearchHistoryDropdown,
  NoResultsEmptyState,
} from '../ui/EmptyStates';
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
import { useFinderPhotoSearch } from './useFinderPhotoSearch';
import { finderSelectionLabel } from './finderSelection';
import FinderSearchFeedback from './FinderSearchFeedback';
import FinderLoadingState from './FinderLoadingState';
import TryOnLookSheet from './TryOnLookSheet';
import { planLookPieces } from './lookTryOn';
import { CURRENT_DETECTOR_VERSION } from '../../services/hotspotModel';
import type { TryOnOutfitPieceLink } from '../../types/navigation';
import { PhotoCropScreen } from '../tryOn/PhotoCropScreen';
import { useAuth } from '../../contexts/AuthContext';
import { useUserStore } from '../../lib/store/userStore';
import { buildPersonalizationProfile } from '../../lib/personalization';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../../types/navigation';
import FeatureTip from '../tutorial/FeatureTip';
import {
  getNextVisibleTrendingCount,
  getVisibleTrendingResults,
  resolveFinderImageSize,
  shouldShowRecentSearches,
  toggleLikedId,
} from './searchScreenState';
import {
  DEFAULT_MASONRY_ASPECT_RATIO,
  resolveMasonryAspectRatio,
  splitMasonryColumns,
} from './discoverMasonryLayout';

interface SearchScreenProps {
  onClose?: () => void;
}

const TRENDING_PAGE_SIZE = 8;
const SEARCH_HEADER_HEIGHT = 64;

// SerpAPI returns all results in a single call (hasMore is always false), so
// the initial request size is the ONLY lever on how many products the user
// sees. The fashion-search edge function clamps `num` to 60, so request the
// full ceiling rather than a small page.
const SEARCH_RESULT_LIMIT = 60;

// Catalog prices are bare numbers ("115.00"). Match the web cards' "$152.00"
// for US dollars; other currencies keep their code (CA$, £, €).
function catalogCardPrice(item: SearchResult): string | undefined {
  const currency = (item.catalog?.currency || item.currency || '').toUpperCase();
  const amount = String(item.price ?? '').trim().replace(/^\$\s*/, '');
  if (!amount) return undefined;
  return currency === 'USD' ? `$${amount}` : formatProductPrice(amount, currency);
}

// Glook Finder (photo search) layout, mirroring Google Lens: the query
// photo sits full-bleed on a dark backdrop under a centered title bar (no
// search bar), and results live in a white rounded-top sheet that slides
// below the photo. Both share a scroll container so no transparent layer
// can swallow touches intended for the item dots. Results reuse the Discover
// two-column masonry geometry.
const SCREEN_WIDTH = Dimensions.get('window').width;
const SCREEN_HEIGHT = Dimensions.get('window').height;
const MASONRY_GAP = 10;
const MASONRY_SIDE_PADDING = 16;
const MASONRY_CARD_WIDTH = (SCREEN_WIDTH - MASONRY_SIDE_PADDING * 2 - MASONRY_GAP) / 2;
// Where the results sheet rests initially — the photo owns the area above.
const FINDER_SHEET_TOP = Math.round(SCREEN_HEIGHT * 0.42);
const FINDER_MAX_IMAGE_WIDTH = SCREEN_WIDTH - 48;
const FINDER_MAX_IMAGE_HEIGHT = FINDER_SHEET_TOP - 24;
const FINDER_BACKDROP = '#0B0F1A';

export default function SearchScreen({ onClose }: SearchScreenProps = {}) {
  const safeAreaInsets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'SearchScreen'>>();
  const mode = route.params?.mode ?? 'search';
  const initialQuery = route.params?.initialQuery;
  const isTrending = mode === 'trending';
  const { isAuthenticated, user } = useAuth();
  const onboardingProfile = useUserStore(state => state.user);
  const personalization = buildPersonalizationProfile(onboardingProfile);
  
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  // Text searches query the scraped catalog and SerpAPI together; results show as one list.
  const catalogSearch = useCatalogTextSearch(personalization.queryGenderToken);
  const finder = useFinderPhotoSearch(user?.id ?? null);
  const [showLookSheet, setShowLookSheet] = useState(false);
  // A "look" needs at least two pieces the canvas can wear together.
  const canTryOnLook = useMemo(() => planLookPieces(finder.hotspots).length >= 2, [finder.hotspots]);
  useEffect(() => { setShowLookSheet(false); }, [finder.imageUri]);
  const queryImageUri = finder.imageUri;
  const finderScroll = useRef<ScrollView>(null);
  const finderScrollOffset = useRef(0);
  const finderSheetTop = useRef(0);
  useEffect(() => { finderScrollOffset.current = 0; finderSheetTop.current = 0; }, [queryImageUri]);
  useEffect(() => {
    // A new request must not start halfway down the previous results, with
    // the loading status already hidden behind the fixed Finder header.
    if (finder.searching && finderScrollOffset.current > finderSheetTop.current) {
      finderScroll.current?.scrollTo({ y: finderSheetTop.current, animated: false });
    }
  }, [finder.searching, finder.selected]);
  const [finderImageSize, setFinderImageSize] = useState<{ width: number; height: number } | null>(null);
  const [showFinderCrop, setShowFinderCrop] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreResults, setHasMoreResults] = useState(false);
  const [nextStartIndex, setNextStartIndex] = useState<number | undefined>();
  
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [openingFinderId, setOpeningFinderId] = useState<string | null>(null);
  const finderOpenRequest = useRef(0);
  useEffect(() => { finderOpenRequest.current++; setOpeningFinderId(null); }, [queryImageUri, finder.selected]);
  useEffect(() => () => { finderOpenRequest.current++; }, []);
  const [showProductModal, setShowProductModal] = useState(false);
  const [photoSheetVisible, setPhotoSheetVisible] = useState(false);
  const [landingChips, setLandingChips] = useState<SearchLandingChip[] | undefined>(undefined);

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

  // Landing chip photos come from the curated catalog index (already cached
  // on device for Discover) — no paid search calls. Chips render text-only
  // until it resolves or if it fails.
  const shopperGender = onboardingProfile?.gender ?? null;
  useEffect(() => {
    if (isTrending) return;
    let cancelled = false;
    catalogBrowseService
      .loadIndex()
      .then(items => {
        if (!cancelled) setLandingChips(buildSearchLandingChips(items, shopperGender));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isTrending, shopperGender]);

  const handleClearRecents = useCallback(() => {
    haptics.tap();
    setRecentSearches([]);
    void searchHistoryService.clearAllHistory();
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
      catalogSearch.reset();
      return;
    }

    if (isSearching) {
      console.log('🚫 Search already in progress, skipping duplicate');
      return;
    }

    setIsSearching(true);
    setHasSearched(true);
    setSearchResults([]);
    resetPhotoSearch();
    void catalogSearch.run(query);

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


  const resetPhotoSearch = () => {
    finder.reset();
    setFinderImageSize(null);
    setShowFinderCrop(false);
  };

  /** Opens the camera/library; resolves to the picked URI or null if cancelled/denied. */
  const pickSearchImage = async (source: PhotoSearchSource): Promise<string | null> => {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Permission needed', 'We need camera access to search by photo.');
          return null;
        }
      }
      const picker = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.7 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.7 });
      if (picker.canceled || !picker.assets?.[0]?.uri) return null;
      return picker.assets[0].uri;
    } catch {
      Alert.alert('Image search', 'The photo could not be opened. Please try again.');
      return null;
    }
  };

  const searchByImage = (imageUri: string) => {
    setHasSearched(true);
    setSearchResults([]);
    catalogSearch.reset();
    setSearchQuery('');
    setHasMoreResults(false);
    setNextStartIndex(undefined);
    setFinderImageSize(null);
    finder.start(imageUri);
  };

  const handleImageSearchPress = () => {
    Keyboard.dismiss();
    setIsSearchInputFocused(false);
    haptics.tap();
    setPhotoSheetVisible(true);
  };

  // Like the wardrobe add flow, the picker opens while the sheet is still
  // up; the sheet closes after selection so iOS never presents the picker
  // mid-dismissal.
  const handlePhotoSourceSelect = async (source: PhotoSearchSource) => {
    const imageUri = await pickSearchImage(source);
    setPhotoSheetVisible(false);
    if (imageUri) void searchByImage(imageUri);
  };

  usePhotoSearchEntry(route.params?.photoSearchRequestId, handleImageSearchPress, () => {
    navigation.setParams({ photoSearchRequestId: undefined } as never);
  });

  const clearImageSearch = () => {
    resetPhotoSearch();
    setSearchResults([]);
    catalogSearch.reset();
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

  const handleItemPress = async (candidate: SearchResult) => {
    let item = candidate;
    if (candidate.source === 'google_lens') {
      const request = ++finderOpenRequest.current;
      setOpeningFinderId(candidate.id);
      try {
        item = await finderProductDetailsService.enrich(candidate);
        if (request !== finderOpenRequest.current) return;
      } catch (error) {
        if (request === finderOpenRequest.current) Alert.alert('Shopping details unavailable', error instanceof Error ? error.message : 'Please try another match.');
        return;
      } finally { if (request === finderOpenRequest.current) setOpeningFinderId(null); }
    }
    setSelectedProduct(toPreviewProduct(item));
    setShowProductModal(true);
    // Web cards carry one photo and a Google link; look up the stores selling
    // it so Shop opens a real retailer page. The preview opens first and fills in.
    if (canLookUpShoppingDetails(item)) {
      void shoppingProductDetailsService.fetch(item).then(outcome => {
        if (outcome.status === 'limit') showToast('Store links are paused for today. Try again tomorrow.', 'info');
        if (outcome.status !== 'ok') return;
        const enriched = applyShoppingDetails(item, outcome.details);
        setSelectedProduct((current: any) => current?.id === item.id ? toPreviewProduct(enriched) : current);
        // Keep the card enriched so a second open, a like or a wardrobe save uses the store link.
        setSearchResults(prev => prev.map(result => result.id === item.id ? enriched : result));
      });
    }
    // Catalog cards carry one photo; load the full gallery like Discover does.
    if (item.catalog?.detailPage) {
      void catalogBrowseService.getFullProduct(item)
        .then(full => setSelectedProduct((current: any) => current?.id === item.id ? toPreviewProduct({ ...full, id: item.id }) : current))
        .catch(() => showToast('Additional photos could not load. Please try again.', 'warning'));
    }
  };

  // Map FashionSearchResult to ProductPreviewModal format
  const toPreviewProduct = (item: SearchResult) => {
    const mappedProduct = {
      id: item.id,
      title: item.title,
      brand: item.brand,
      price: item.price,
      currency: item.catalog?.currency || item.currency,
      catalog: item.catalog,
      enriched: item.enriched,
      enrichedData: item.enrichedData,
      finder: item.finder,
      finderMatchType: item.finderMatchType,
      image: item.image,
      hotspotImage: item.hotspotImage,
      hotspotSource: item.hotspotSource,
      originalImageUrl: item.originalImageUrl,
      description: item.description,
      url: item.url,
      source: item.source || 'web',
    };
    return withProductPhotos(mappedProduct);
  };

  const handleItemSave = async (candidate: SearchResult) => {
    if (!isAuthenticated) {
      return;
    }

    try {
      const item = candidate.source === 'google_lens' && !savedItemIds.has(candidate.id) ? await finderProductDetailsService.enrich(candidate) : candidate;
      const savedItem = {
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        currency: item.catalog?.currency || item.currency,
        catalog: item.catalog,
        productSource: item.source,
        finder: item.finder,
        finderMatchType: item.finderMatchType,
        description: item.description,
        enriched: item.enriched,
        enrichedData: item.enrichedData,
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
      if (candidate.source === 'google_lens') showToast(error instanceof Error ? error.message : 'Shopping details could not load.', 'error');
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
      const searchResultItem = wardrobeSaveItemFrom(item);

      const result = await searchItemToWardrobeService.saveToWardrobe(searchResultItem);
      
      if (result.success) {
        console.log('✅ Item added to wardrobe successfully:', result.message);
        // Save in place — stay on the trending/search results so the user
        // keeps their scroll position. The toast confirms the save.
        showToast('✓ added to wardrobe.', 'success');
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
        currency: mappedProduct.currency,
        catalog: mappedProduct.catalog,
        productSource: mappedProduct.source,
        finder: mappedProduct.finder,
        finderMatchType: mappedProduct.finderMatchType,
        description: mappedProduct.description,
        enriched: mappedProduct.enriched,
        enrichedData: mappedProduct.enrichedData,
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
        ...wardrobeSaveItemFrom(mappedProduct as SearchResult),
        source: mappedProduct.source || 'web' as 'web' | 'database',
      };

      const result = await searchItemToWardrobeService.saveToWardrobe(searchResultItem);
      
      if (result.success) {
        console.log('✅ Item added to wardrobe successfully:', result.message);
        // Save in place — close the product modal back to the trending/search
        // results instead of switching to the Wardrobe tab. The toast confirms.
        showToast('✓ added to wardrobe.', 'success');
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

  // Stable across renders so the look sheet doesn't restart its searches.
  const personalizationRef = useRef(personalization); personalizationRef.current = personalization;
  const lookTextSearch = useCallback(async (query: string) =>
    (await googleCustomSearchService.search(query, 1, 8, { cacheEnabled: true, personalization: personalizationRef.current })).results, []);

  const navigateToTryOnWithLook = (pieces: TryOnOutfitPieceLink[], poseDirective: string | null) => {
    setShowLookSheet(false);
    (navigation as any).navigate('Main', {
      screen: 'TryOn',
      params: { outfit: { pieces, nonce: Date.now(), ...(poseDirective ? { poseDirective } : {}) } },
    });
  };

  const navigateToTryOnWithProduct = (item: SearchResult) => {
    if (!item.image) return;
    haptics.tap();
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
        price={item.catalog ? catalogCardPrice(item) : item.price}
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
  const catalogResults = catalogSearch.results;
  const displayedResults = useMemo(() => isTrending
    ? getVisibleTrendingResults(searchResults, trendingVisibleCount)
    : mergeSearchSources(catalogResults, searchResults),
  [isTrending, searchResults, trendingVisibleCount, catalogResults]);
  // Wait for both sources so cards don't reshuffle when the second one lands.
  const resultsLoading = isSearching || catalogSearch.searching;
  const canShowMoreTrending = isTrending && trendingVisibleCount < searchResults.length;

  // Photo-search (Glook Finder) mode: staggered image-only masonry instead
  // of the uniform grid. Lens results arrive as a single page, so load-more
  // and pull-to-refresh (which would spend 2 more SerpAPI credits) are off.
  const isPhotoSearch = queryImageUri != null;
  const masonryColumns = useMemo(
    () => splitMasonryColumns(isPhotoSearch ? finder.results : []),
    [isPhotoSearch, finder.results],
  );
  const finderSize =
    finderImageSize ??
    resolveFinderImageSize(3, 4, FINDER_MAX_IMAGE_WIDTH, FINDER_MAX_IMAGE_HEIGHT);
  const handleFinderNaturalSize = useCallback((width: number, height: number) => {
    setFinderImageSize(
      resolveFinderImageSize(width, height, FINDER_MAX_IMAGE_WIDTH, FINDER_MAX_IMAGE_HEIGHT),
    );
  }, []);
  const searchHistoryTop = safeAreaInsets.top + SEARCH_HEADER_HEIGHT;
  const showRecentSearches = shouldShowRecentSearches(
    isSearchInputFocused,
    searchQuery,
    recentSearches.length,
  );

  return (
    <SafeAreaView style={[styles.container, isPhotoSearch && styles.containerDark]}
      // Finder: let the white results sheet run under the home indicator instead of a dark strip.
      edges={isPhotoSearch ? ['top', 'left', 'right'] : undefined}>
      {isPhotoSearch && <StatusBar barStyle="light-content" />}
      {/* Header — photo mode mirrors Google Lens: centered title, no search bar */}
      {isPhotoSearch ? (
        <View style={styles.finderHeaderBar}>
          <View style={styles.finderHeaderSide} />
          <AppText style={styles.finderHeaderTitle}>Glook Finder</AppText>
          <TouchableOpacity
            style={styles.finderHeaderSide}
            onPress={clearImageSearch}
            accessibilityRole="button"
            accessibilityLabel="Close photo search"
          >
            <X size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      ) : (
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => onClose ? onClose() : navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back">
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
              placeholder="Search pieces or brands"
              placeholderTextColor={colors.text.secondary}
              accessibilityLabel="Search pieces or brands"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={() => {
                Keyboard.dismiss();
                setIsSearchInputFocused(false);
                handleSearch(searchQuery);
              }}
              onFocus={() => setIsSearchInputFocused(true)}
              onBlur={() => setIsSearchInputFocused(false)}
              returnKeyType="search"
            />
            <View style={styles.searchActionsContainer}>
              <PulsingCameraButton
                onPress={handleImageSearchPress}
                color={colors.primary}
                pulsing={!searchQuery && !isSearchInputFocused}
                accessibilityLabel="Find it by photo"
                accessibilityHint="Choose a social media screenshot from your library or take a photo to find similar pieces"
              />
            </View>
          </View>
        )}
      </View>
      )}

      {!isPhotoSearch && !isTrending && hasSearched && showRecentSearches && (
        <>
          <Pressable
            style={[styles.searchHistoryDismissLayer, { top: searchHistoryTop }]}
            onPress={() => {
              Keyboard.dismiss();
              setIsSearchInputFocused(false);
            }}
            accessibilityRole="button"
            accessibilityLabel="Close recent searches"
          />
          <SearchHistoryDropdown
            top={searchHistoryTop}
            recentSearches={recentSearches}
            onSearchSelect={(query) => {
              Keyboard.dismiss();
              setIsSearchInputFocused(false);
              setSearchQuery(query);
              handleSearch(query);
            }}
          />
        </>
      )}

      {/* Finder photo and results share scrolling; item dots remain interactive. */}
      {isPhotoSearch ? (
        <View style={styles.finderBody}>
          <ScrollView key={queryImageUri} ref={finderScroll} style={styles.finderScroll} contentContainerStyle={styles.finderScrollContent}
            onScroll={event => { finderScrollOffset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={32}
            showsVerticalScrollIndicator={false}>
            <View style={styles.finderPhotoArea}>
              <HotspotImageView imageUrl={queryImageUri ?? undefined} hotspots={finder.hotspots}
                selectedHotspot={finder.selected} selectOnImageTap aspectRatio={finderSize.width / finderSize.height}
                onNaturalSizeResolved={handleFinderNaturalSize} style={{ width: finderSize.width }}
                onHotspotPress={hotspot => { haptics.tap(); finder.select(hotspot); }} />
              <View style={styles.finderPhotoTools} accessibilityLiveRegion="polite">
                {finder.detecting ? <AppText style={styles.finderHint}>Finding the pieces…</AppText> : null}
                {canTryOnLook ? (
                  <TouchableOpacity onPress={() => { haptics.tap(); setShowLookSheet(true); }} accessibilityRole="button"
                    accessibilityLabel="Try on this whole look" style={[styles.finderTextAction, styles.finderLookAction]}>
                    <AppText style={styles.finderLookLabel}>Try on look</AppText>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity onPress={() => setShowFinderCrop(true)} accessibilityRole="button" accessibilityLabel="Select or adjust an area of the photo" style={[styles.finderTextAction, styles.finderCropAction]}>
                  <AppText style={styles.finderCropLabel}>{finder.selected ? 'Adjust area' : 'Select area'}</AppText>
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.finderSheet} onLayout={event => { finderSheetTop.current = event.nativeEvent.layout.y; }}>
              <View style={styles.finderSheetHandle} />
              <FinderSearchFeedback results={finder.results} thumbnail={finder.thumbnail}
                selectionLabel={finderSelectionLabel(finder.selected)} selected={Boolean(finder.selected)}
                searching={finder.searching} hasHotspots={finder.hotspots.length > 0} error={Boolean(finder.error)}
                onWholeLook={() => { haptics.tap(); finder.select(null); }} onOpen={handleItemPress} />
              {finder.error ? <View style={styles.searchLoadingContainer} accessibilityLiveRegion="polite">
                <AppText style={styles.searchLoadingText}>{finder.error}</AppText>
                <TouchableOpacity accessibilityRole="button" onPress={finder.retry} style={styles.finderTextAction}><AppText>Try again</AppText></TouchableOpacity>
              </View> : finder.searching ? (
                <FinderLoadingState message={finder.selected ? 'Finding matches for your selection…' : 'Finding matches for your photo…'} />
              ) : finder.results.length > 0 ? (
                <View style={styles.finderMasonryRow}>
                  {masonryColumns.map((column, columnIndex) => (
                    <View key={`finder-column-${columnIndex}`} style={styles.finderMasonryColumn}>
                      {column.map((item) => (
                        <PhotoMatchCard
                          key={item.id}
                          item={item}
                          onPress={handleItemPress}
                          onLike={handleItemSave}
                          isLiked={savedItemIds.has(item.id)}
                          opening={openingFinderId === item.id}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </ScrollView>
        </View>
      ) : (isTrending ? isTrendingLoading : resultsLoading) ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }}>
          <LoadingStateBlock message={isTrending ? 'Loading trending items...' : 'Finding the best items for you...'}>
            <ProductGridSkeleton />
          </LoadingStateBlock>
        </ScrollView>
      ) : hasSearched && displayedResults.length === 0 ? (
        isTrending ? (
          <View style={styles.searchLoadingContainer}>
            <AppText style={styles.searchLoadingText}>
              No trending items available right now. Pull down to refresh.
            </AppText>
          </View>
        ) : (
          <NoResultsEmptyState query={searchQuery} onRetry={() => handleSearch(searchQuery)} />
        )
      ) : hasSearched && displayedResults.length > 0 ? (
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
              {!isTrending && !hasMoreResults && displayedResults.length > 8 && (
                <AppText style={styles.endOfResultsText}>
                  That's all the results we found!
                </AppText>
              )}
            </View>
          )}
        />
      ) : (
        <SearchEmptyState
          recentSearches={uniqueRecentSearches(recentSearches)}
          chips={landingChips}
          onClearRecents={handleClearRecents}
          onTrendingSearch={(query) => {
            Keyboard.dismiss();
            setIsSearchInputFocused(false);
            setSearchQuery(query);
            handleSearch(query);
          }}
        />
      )}
      
      {/* Modals */}
      <TryOnLookSheet visible={showLookSheet} hotspots={finder.hotspots} matchFor={finder.matchFor} poseFor={finder.poseFor} textSearch={lookTextSearch}
        onClose={() => setShowLookSheet(false)} onTryOn={navigateToTryOnWithLook} />
      {showFinderCrop && queryImageUri && <PhotoCropScreen visible imageUri={queryImageUri}
        initialSelection={finder.selected?.bbox} title="Select an item" confirmLabel="Find similar" requireCrop
        onCancel={() => setShowFinderCrop(false)}
        onConfirm={(uri, bbox) => {
          setShowFinderCrop(false);
          if (bbox) finder.select({ label: 'item', description: 'Selected area', bbox, confidence: 1, kind: 'piece', detectionVersion: CURRENT_DETECTOR_VERSION }, uri);
        }} />}
      <PhotoSearchSheet
        visible={photoSheetVisible}
        onClose={() => setPhotoSheetVisible(false)}
        onSelect={(source) => void handlePhotoSourceSelect(source)}
      />
      {selectedProduct && (
        <ProductPreviewModal
          onSelectSimilar={selectedProduct?.source === 'google_lens' ? undefined : handleItemPress}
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

/**
 * Image-only staggered card for Glook Finder results. Details (title,
 * price, buy link, try-on) live in the ProductPreviewModal that opens on
 * tap — the card itself stays purely visual, Discover-style.
 */
function PhotoMatchCard({
  item,
  onPress,
  onLike,
  isLiked,
  opening,
}: {
  item: SearchResult;
  onPress: (item: SearchResult) => void;
  onLike: (item: SearchResult) => void;
  isLiked: boolean;
  opening?: boolean;
}) {
  const [aspectRatio, setAspectRatio] = useState(DEFAULT_MASONRY_ASPECT_RATIO);
  const handleNaturalSizeResolved = useCallback((width: number, height: number) => {
    setAspectRatio(resolveMasonryAspectRatio(width, height));
  }, []);

  return (
    <View style={styles.matchCardWrap}>
      <HotspotImageView
        imageUrl={item.image}
        hotspots={[]}
        onImagePress={() => onPress(item)}
        onNaturalSizeResolved={handleNaturalSizeResolved}
        aspectRatio={aspectRatio}
        style={{ width: MASONRY_CARD_WIDTH }}
      />
      {opening ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.78)', borderRadius: 16 }]}>
        <ActivityIndicator color="#111827" />
        <AppText style={{ fontSize: 12, marginTop: 8, color: '#111827' }}>Checking store details…</AppText>
      </View> : null}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${isLiked ? 'Unlike' : 'Like'} ${item.title}`}
        accessibilityState={{ selected: isLiked }}
        activeOpacity={0.82}
        onPress={() => {
          haptics.tap();
          onLike(item);
        }}
        style={styles.matchLikeBadge}
      >
        <Heart
          size={17}
          color={isLiked ? colors.error : colors.text.primary}
          fill={isLiked ? colors.error : 'transparent'}
        />
      </TouchableOpacity>
    </View>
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
  },
  backButton: {
    width: 44,
    minHeight: 48,
    justifyContent: 'center',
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
    backgroundColor: colors.background.main,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border.light,
    paddingLeft: 14,
    paddingRight: 2,
    height: 50,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    color: colors.text.primary,
  },
  searchActionsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchHistoryDismissLayer: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
  },
  containerDark: {
    backgroundColor: FINDER_BACKDROP,
  },
  finderHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: FINDER_BACKDROP,
  },
  finderHeaderSide: {
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finderHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  finderBody: {
    flex: 1,
    backgroundColor: FINDER_BACKDROP,
  },
  finderPhotoArea: {
    minHeight: FINDER_SHEET_TOP + 32,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 4,
  },
  finderScroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  finderScrollContent: {
  },
  finderSheet: {
    minHeight: SCREEN_HEIGHT,
    backgroundColor: colors.background.main,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: MASONRY_SIDE_PADDING,
    paddingBottom: 40,
  },
  finderSheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    marginTop: 10,
    marginBottom: 10,
    backgroundColor: 'rgba(17,24,39,0.18)',
  },
  // Centered pair under the photo: solid primary + quiet outline secondary, same height.
  finderPhotoTools: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 14, marginBottom: 18, minHeight: 44, gap: 10 },
  finderHint: { color: 'rgba(255,255,255,.7)', fontSize: 12, textAlign: 'center' },
  finderTextAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  finderCropAction: { height: 40, minHeight: 40, paddingHorizontal: 18, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: 'rgba(255,255,255,0.35)' },
  finderCropLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', letterSpacing: 0.2 },
  finderLookAction: { height: 40, minHeight: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: '#FFFFFF' },
  finderLookLabel: { color: '#111827', fontSize: 13, fontWeight: '600', letterSpacing: 0.2 },
  finderMasonryRow: {
    flexDirection: 'row',
    gap: MASONRY_GAP,
    alignItems: 'flex-start',
  },
  finderMasonryColumn: {
    width: MASONRY_CARD_WIDTH,
  },
  matchCardWrap: {
    width: MASONRY_CARD_WIDTH,
    marginBottom: MASONRY_GAP,
    position: 'relative',
  },
  matchLikeBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(17,24,39,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 3,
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
