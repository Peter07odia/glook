import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  ScrollView, 
  StyleSheet, 
  TextInput,
  Dimensions,
  TouchableOpacity,
  FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search as SearchIcon, Image as ImageIcon, Filter, ArrowLeft } from 'lucide-react-native';

import { Heading, AppText } from '../ui/Typography';
import { ImageSearchModal } from '../ui/ImageSearchModal';
import { VisualResultCard } from '../ui/VisualResultCard';
import { SearchFilters } from '../ui/SearchFilters';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { SkeletonGrid, SkeletonSearchSuggestions } from '../ui/SkeletonLoader';
import { SearchEmptyState, NoResultsEmptyState } from '../ui/EmptyStates';
import { GroupedSearchResults } from '../ui/SearchResultGroup';
import SearchLoadingScreen from '../ui/SearchLoadingScreen';
import ProgressiveSkeletonGrid from '../ui/ProgressiveSkeletonGrid';
import { LoadingMessages } from '../ui/LoadingMessages';
import { LoadingOverlay, FashionLoader } from '../ui/FashionLoader';
import { colors } from '../../constants/colors';
import { basicFashionSearch, fashionSearch, FashionSearchResult } from '../../services/basicFashionSearch';
import { SearchProviderType } from '../../services/searchProviders';
import { savedItemsService } from '../../services/savedItemsService';
import { virtualTryOnService } from '../../services/virtualTryOnService';
import { fashionItemService } from '../../services/fashionItemService';
import { wardrobeService } from '../../services/wardrobeService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { productEnrichmentService } from '../../services/productEnrichmentService';
import { useUserStore } from '../../lib/store/userStore';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';


// Use the FashionSearchResult interface from the service
type SearchResult = FashionSearchResult;

export default function SearchScreen() {
  const navigation = useNavigation();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchMetadata, setSearchMetadata] = useState<any>(null);
  const [showImageModal, setShowImageModal] = useState(false);
  const [searchMode, setSearchMode] = useState<'text' | 'image'>('text');
  const [braveSearchType] = useState<'web'>('web');
  const [searchSuggestions, setSearchSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [searchFilters, setSearchFilters] = useState({
    priceRange: { min: 0, max: 500 },
    selectedBrands: [] as string[],
    selectedCategories: [] as string[],
    sortBy: 'relevance' as 'relevance' | 'price_low' | 'price_high' | 'newest' | 'popularity' | 'rating',
    availability: 'all' as 'all' | 'in_stock' | 'on_sale',
    rating: 0,
  });
  const [groupBy, setGroupBy] = useState<'brand' | 'price' | 'category' | 'none'>('none');
  const [searchType] = useState<'intelligent'>('intelligent');
  const [lastSearchType, setLastSearchType] = useState<'smart' | 'internet'>('smart');
  const [selectedProvider, setSelectedProvider] = useState<SearchProviderType>('brave');
  const [showProviderSelector, setShowProviderSelector] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<SearchResult | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [loadingModal, setLoadingModal] = useState(false);
  const [wardrobeItemIds, setWardrobeItemIds] = useState<Set<string>>(new Set());
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [autoEnrichmentQueue, setAutoEnrichmentQueue] = useState<Set<string>>(new Set());
  const [isAutoEnriching, setIsAutoEnriching] = useState(false);
  
  // Enhanced loading states
  const [showLoadingScreen, setShowLoadingScreen] = useState(false);
  const [loadingStartTime, setLoadingStartTime] = useState<number | null>(null);
  const [showProgressiveSkeleton, setShowProgressiveSkeleton] = useState(false);
  
  // Debouncing for input
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // Get user from store and auth context
  const { user: userStoreUser } = useUserStore();
  const { user: authUser, isAuthenticated } = useAuth();

  // Search session persistence
  const SEARCH_SESSION_KEY = 'search_session_state';
  
  const saveSearchSession = async () => {
    // Don't save if we're currently restoring to prevent loops
    if (isRestoringRef.current) {
      console.log('⏭️ Skipping save during restoration');
      return;
    }
    
    try {
      const sessionData = {
        searchQuery,
        searchResults,
        searchMetadata,
        hasSearched,
        searchMode,
        selectedProvider,
        timestamp: Date.now()
      };
      await AsyncStorage.setItem(SEARCH_SESSION_KEY, JSON.stringify(sessionData));
      console.log('💾 Search session saved');
    } catch (error) {
      console.error('❌ Failed to save search session:', error);
    }
  };

  const restoreSearchSession = async () => {
    // Prevent multiple restoration attempts
    if (isRestoringRef.current) {
      console.log('⏭️ Already restoring, skipping...');
      return;
    }
    
    try {
      const sessionData = await AsyncStorage.getItem(SEARCH_SESSION_KEY);
      if (sessionData) {
        const parsed = JSON.parse(sessionData);
        
        // Only restore if session is less than 1 hour old
        const oneHour = 60 * 60 * 1000;
        if (Date.now() - parsed.timestamp < oneHour) {
          console.log('🔄 Restoring search session');
          setSearchQuery(parsed.searchQuery || '');
          setSearchResults(parsed.searchResults || []);
          setSearchMetadata(parsed.searchMetadata || null);
          setHasSearched(parsed.hasSearched || false);
          setSearchMode(parsed.searchMode || 'text');
          setSelectedProvider(parsed.selectedProvider || 'brave');
          
          console.log('✅ Search session restored:', {
            query: parsed.searchQuery,
            resultsCount: parsed.searchResults?.length || 0,
            provider: parsed.selectedProvider
          });
        } else {
          console.log('⏰ Search session expired, clearing...');
          await AsyncStorage.removeItem(SEARCH_SESSION_KEY);
        }
      }
    } catch (error) {
      console.error('❌ Failed to restore search session:', error);
    }
  };

  const clearSearchSession = async () => {
    try {
      await AsyncStorage.removeItem(SEARCH_SESSION_KEY);
      console.log('🗑️ Search session cleared');
    } catch (error) {
      console.error('❌ Failed to clear search session:', error);
    }
  };

  // Initialize saved items and wardrobe services
  React.useEffect(() => {
    const initializeServices = async () => {
      try {
        // Initialize saved items service
        await savedItemsService.initialize();
        const savedItems = await savedItemsService.getSavedItems();
        setSavedItemIds(new Set(savedItems.map(item => item.id)));
        console.log('✅ Saved items initialized successfully');

        // Initialize wardrobe service
        await wardrobeService.initialize();
        const wardrobeItems = await wardrobeService.getWardrobeItems();
        setWardrobeItemIds(new Set(wardrobeItems.map(item => item.id)));
        console.log('✅ Wardrobe items initialized successfully');
      } catch (error) {
        console.error('⚠️ Failed to initialize services:', error);
        // Don't show error to user for non-critical functionality
        setSavedItemIds(new Set()); // Initialize empty set
        setWardrobeItemIds(new Set());
      }
    };
    
    initializeServices();
  }, []);

  // Add refs to prevent infinite loops
  const isRestoringRef = useRef(false);
  const hasRestoredRef = useRef(false);

  // Handle search session persistence
  useFocusEffect(
    React.useCallback(() => {
      // Only restore once per focus and prevent loops
      if (!hasRestoredRef.current && !isRestoringRef.current) {
        hasRestoredRef.current = true;
        isRestoringRef.current = true;
        restoreSearchSession().finally(() => {
          isRestoringRef.current = false;
        });
      }
      
      // When screen loses focus, save session
      return () => {
        hasRestoredRef.current = false; // Reset for next focus
        // Only save if we have meaningful data and not currently restoring
        if (!isRestoringRef.current && hasSearched && searchResults.length > 0) {
          saveSearchSession();
        }
      };
    }, []) // Empty dependency array to prevent re-triggering
  );

  // Ensure minimum loading time for better UX
  const ensureMinimumLoadingTime = async () => {
    if (!loadingStartTime) return;
    
    const minLoadingTime = 1500; // 1.5 seconds minimum for better responsiveness
    const elapsedTime = Date.now() - loadingStartTime;
    const remainingTime = minLoadingTime - elapsedTime;
    
    if (remainingTime > 0) {
      await new Promise(resolve => setTimeout(resolve, remainingTime));
    }
  };

  const handleSearch = async (query: string, isManualSearch = true) => {
    if (!query.trim()) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }

    // Only show loading for manual searches
    if (isManualSearch) {
      setIsSearching(true);
    }
    setSearchMode('text');
    setSearchResults([]);
    setHasSearched(true); // Mark that a search has been performed
    
    try {
      console.log('🔍 Starting search for:', query, '- Type:', braveSearchType, '- Manual:', isManualSearch);
      
      // Add strategic delay for better UX (2-3 seconds)
      console.log('⏳ Adding search delay for better user experience...');
      await new Promise(resolve => setTimeout(resolve, 2500));
      
      let response;
      
      // Use appropriate search method based on search type  
      if (braveSearchType === 'image') {
        response = await fashionSearch.searchFashionImages(query, selectedProvider);
      } else {
        response = await fashionSearch.searchFashion(query, selectedProvider);
      }
      
      console.log('🔍 Search method used:', braveSearchType === 'image' ? 'searchFashionImages' : 'searchFashion');
      
      console.log('📊 Search response received:', {
        success: response.success,
        resultsCount: response.results.length,
        message: response.message,
        provider: selectedProvider,
        searchType: braveSearchType
      });
      
      console.log('🔍 First few results preview:', response.results.slice(0, 2).map(item => ({
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        image: item.image,
        hasEnriched: item.enriched
      })));
      
      if (response.success && response.results.length > 0) {
        // Apply sorting if needed
        let sortedResults = [...response.results];
        
        switch (searchFilters.sortBy) {
          case 'price_low':
            sortedResults.sort((a, b) => {
              const priceA = parseFloat(a.price?.replace('$', '') || '0');
              const priceB = parseFloat(b.price?.replace('$', '') || '0');
              return priceA - priceB;
            });
            break;
          case 'price_high':
            sortedResults.sort((a, b) => {
              const priceA = parseFloat(a.price?.replace('$', '') || '0');
              const priceB = parseFloat(b.price?.replace('$', '') || '0');
              return priceB - priceA;
            });
            break;
          case 'relevance':
            sortedResults.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));
            break;
        }
        
        setSearchResults(sortedResults);
        setSearchMetadata({ 
          totalResults: response.total,
          searchTime: response.metadata?.searchTime || 150,
          sources: response.metadata?.sources || ['brave'],
          message: response.message,
          searchType: response.searchType 
        });

        // Trigger automatic enrichment after a short delay
        setTimeout(() => {
          triggerAutoEnrichment(sortedResults);
        }, 1000);
      } else {
        setSearchResults([]);
        setSearchMetadata({ 
          totalResults: 0,
          searchTime: 150,
          sources: ['brave'],
          message: response.message || 'No results found',
          searchType: response.searchType 
        });
      }
      
    } catch (error) {
      console.error('❌ Search error:', error);
      setSearchResults([]);
      setSearchMetadata(null);
    } finally {
      setIsSearching(false);
    }
  };

  const handleImageSearch = async (imageUri: string) => {
    setIsSearching(true);
    setSearchMode('image');
    setSearchQuery('Visual search results');
    setSearchResults([]);
    setShowImageModal(false); // Close the image modal
    
    try {
      console.log('📸 Brave image search triggered via photo upload');
      
      // For now, trigger a fashion image search as a placeholder
      // In the future, you could analyze the uploaded image and extract keywords
      const response = await fashionSearch.searchFashionImages('fashion style clothing', selectedProvider);
      
      if (response.success && response.results.length > 0) {
        setSearchResults(response.results);
        setSearchMetadata({ 
          totalResults: response.total,
          searchTime: response.metadata?.searchTime || 200,
          sources: response.metadata?.sources || ['brave_images'],
          message: response.message || 'Visual search results',
          searchType: 'image'
        });
      } else {
        setSearchResults([]);
        setSearchMetadata({ 
          totalResults: 0,
          searchTime: 200,
          sources: ['brave_images'],
          message: 'No similar fashion items found',
          searchType: 'image'
        });
      }
      
    } catch (error) {
      console.error('❌ Image search error:', error);
      setSearchResults([]);
      setSearchMetadata(null);
    } finally {
      setIsSearching(false);
    }
  };

  // Auto-enrichment function
  const triggerAutoEnrichment = async (results: SearchResult[]) => {
    if (isAutoEnriching) return;
    
    console.log('🔧 Starting auto-enrichment for', results.length, 'products');
    setIsAutoEnriching(true);
    
    try {
      // Filter out already enriched products and those without URLs
      const productsToEnrich = results.filter(product => 
        !product.enriched && 
        product.url && 
        product.source === 'web' &&
        !autoEnrichmentQueue.has(product.id)
      );

      if (productsToEnrich.length === 0) {
        console.log('ℹ️ No products need enrichment');
        return;
      }

      console.log(`🚀 Auto-enriching ${productsToEnrich.length} products...`);
      
      // Add to queue to prevent duplicate processing
      const newQueue = new Set(autoEnrichmentQueue);
      productsToEnrich.forEach(product => newQueue.add(product.id));
      setAutoEnrichmentQueue(newQueue);

      // Process enrichment in batches to avoid overwhelming the service
      const batchSize = 3;
      for (let i = 0; i < productsToEnrich.length; i += batchSize) {
        const batch = productsToEnrich.slice(i, i + batchSize);
        
        await Promise.all(batch.map(async (product) => {
          try {
            console.log(`🔧 Auto-enriching: ${product.title}`);
            
            const enrichedResult = await productEnrichmentService.enrichSingleProduct({
              id: product.id,
              title: product.title,
              brand: product.brand,
              price: product.price,
              originalPrice: product.originalPrice,
              image: product.image,
              url: product.url,
              description: product.description,
              source: product.source || 'web',
              discount: product.discount,
              isVideo: false,
              relevanceScore: product.relevanceScore || 0.8
            });

            if (enrichedResult.enriched) {
              console.log(`✅ Auto-enriched: ${product.title}`);
              
              // Update the search results with enriched data
              setSearchResults(prevResults => 
                prevResults.map(item => 
                  item.id === product.id 
                    ? { ...item, ...enrichedResult }
                    : item
                )
              );
            }
          } catch (error) {
            console.error(`❌ Auto-enrichment failed for ${product.title}:`, error);
          }
        }));

        // Small delay between batches
        if (i + batchSize < productsToEnrich.length) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }

      console.log(`🎉 Auto-enrichment completed for ${productsToEnrich.length} products`);
      
    } catch (error) {
      console.error('❌ Auto-enrichment process failed:', error);
    } finally {
      setIsAutoEnriching(false);
    }
  };

  const handleSearchInputChange = async (text: string) => {
    setSearchQuery(text);
    
    // Clear previous timeout
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    
    // Don't fetch suggestions for very short queries
    if (text.trim().length < 2) {
      setShowSuggestions(false);
      setSearchSuggestions([]);
      return;
    }
    
    // Enhanced fashion suggestions with trending items
    const fashionSuggestions = [
      // Dresses
      'black dress', 'white dress', 'red dress', 'blue dress', 'green dress',
      'summer dress', 'winter dress', 'party dress', 'prom dress', 'wedding dress',
      'maxi dress', 'mini dress', 'midi dress', 'cocktail dress', 'floral dress',
      
      // Tops
      'black top', 'white shirt', 'blouse', 'crop top', 'tank top',
      'sweater', 'hoodie', 'cardigan', 'blazer', 'jacket',
      
      // Bottoms  
      'jeans', 'black pants', 'skirt', 'shorts', 'leggings',
      'wide leg pants', 'skinny jeans', 'high waist jeans',
      
      // Footwear
      'sneakers', 'heels', 'boots', 'sandals', 'flats',
      'nike shoes', 'adidas shoes', 'running shoes',
      
      // Accessories
      'handbag', 'purse', 'backpack', 'sunglasses', 'jewelry',
      'necklace', 'earrings', 'watch', 'belt', 'scarf',
      
      // Seasonal/Occasion
      'winter coat', 'bikini', 'swimsuit', 'formal wear',
      'casual wear', 'workout clothes', 'yoga pants'
    ].filter(suggestion => 
      suggestion.toLowerCase().includes(text.toLowerCase()) ||
      text.toLowerCase().includes(suggestion.toLowerCase())
    ).slice(0, 8); // Show more suggestions
    
    setSearchSuggestions(fashionSuggestions);
    setShowSuggestions(fashionSuggestions.length > 0);
  };

  const handleSuggestionSelect = (suggestion: string) => {
    setSearchQuery(suggestion);
    setShowSuggestions(false);
    handleSearch(suggestion);
  };


  const getSearchPlaceholder = () => {
    if (searchMode === 'image') return 'Image search results';
    return 'Search fashion items...';
  };


  const handleItemSave = async (item: SearchResult) => {
    try {
      console.log('❤️ Like button pressed for item:', item.id, item.title);
      const savedItem = {
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        originalPrice: item.originalPrice,
        image: item.image,
        source: item.source === 'scraped' ? 'web' : (item.source === 'image' ? 'web' : item.source) as 'web' | 'database',
        url: item.url,
        savedAt: new Date().toISOString(),
      };
      
      const success = await savedItemsService.toggleItemSaved(savedItem);
      if (success) {
        // Update local state
        const newSavedIds = new Set(savedItemIds);
        if (savedItemIds.has(item.id)) {
          newSavedIds.delete(item.id);
        } else {
          newSavedIds.add(item.id);
        }
        setSavedItemIds(newSavedIds);
        console.log('✅ Item save state updated successfully');
      }
    } catch (error) {
      console.error('Failed to toggle save item:', error);
    }
  };

  const handleItemTryOn = async (item: SearchResult) => {
    try {
      const userId = authUser?.id;
      if (!userId || !isAuthenticated) {
        console.log('User not authenticated for try-on');
        // Could show login modal here
        return;
      }

      // Get user's primary avatar
      const avatars = await virtualTryOnService.getUserAvatars(userId);
      const primaryAvatar = avatars.find(avatar => avatar.is_primary) || avatars[0];
      
      if (!primaryAvatar) {
        console.log('No avatar found for try-on');
        // Could navigate to avatar creation screen
        return;
      }

      // Prepare clothing item for try-on
      const clothingItem = {
        id: item.id,
        image: item.image || '',
        name: item.title,
        category: 'general', // Could be improved with better categorization
      };

      console.log('Starting virtual try-on:', {
        avatarId: primaryAvatar.id,
        clothingItem: clothingItem.name
      });

      // Start virtual try-on
      const tryOnResult = await virtualTryOnService.startVirtualTryOn({
        avatarId: primaryAvatar.id,
        clothingItems: [clothingItem],
      });

      if (tryOnResult.success) {
        console.log('Try-on started successfully:', tryOnResult.tryonResultId);
        // Could navigate to try-on results screen or show modal
      } else {
        console.log('Try-on failed:', tryOnResult.message);
      }
    } catch (error) {
      console.error('Failed to start try-on:', error);
    }
  };

  const handleItemPress = async (item: SearchResult) => {
    setLoadingModal(true);
    setSelectedProduct(item);
    
    // Add a small delay for better UX - simulating data preparation
    await new Promise(resolve => setTimeout(resolve, 800));
    
    setLoadingModal(false);
    setShowProductModal(true);
  };

  const handleAddToWardrobe = async (item: SearchResult) => {
    try {
      console.log('🛍️ SearchScreen: handleAddToWardrobe called for item:', item.id, item.title);
      
      const userId = authUser?.id;
      console.log('🔐 User authentication check:', { 
        authUser: !!authUser, 
        isAuthenticated, 
        userId: userId,
        userStoreUser: !!userStoreUser 
      });
      if (!userId || !isAuthenticated) {
        console.log('❌ User not authenticated for wardrobe');
        setFeedbackMessage('Please sign in to add items to wardrobe');
        setTimeout(() => setFeedbackMessage(null), 3000);
        return;
      }

      // Check if item is already in wardrobe using Supabase
      const alreadyInWardrobe = await searchItemToWardrobeService.isItemInWardrobe(userId, item.id);
      if (alreadyInWardrobe) {
        console.log('Item already in wardrobe');
        setFeedbackMessage('Item already in your wardrobe!');
        setTimeout(() => setFeedbackMessage(null), 3000);
        return;
      }

      // Show loading message with more detail
      setFeedbackMessage('📸 Uploading image to wardrobe...');

      // Save to Supabase with image upload
      const result = await searchItemToWardrobeService.saveToWardrobe({
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        originalPrice: item.originalPrice,
        image: item.image, // Single image as requested
        source: item.source === 'scraped' ? 'web' : (item.source === 'image' ? 'web' : item.source) as 'web' | 'database',
        url: item.url,
        savedAt: new Date().toISOString(),
      });
      
      if (result.success) {
        // Update local state to show item is in wardrobe
        setWardrobeItemIds(prev => new Set([...prev, item.id]));
        console.log('✅ Item added to wardrobe successfully with Supabase storage');
        
        setFeedbackMessage('✅ Added to your wardrobe!');
        setTimeout(() => setFeedbackMessage(null), 3000);
      } else {
        console.log('❌ Failed to add item to wardrobe:', result.message);
        setFeedbackMessage(result.message || 'Failed to add item to wardrobe');
        setTimeout(() => setFeedbackMessage(null), 3000);
      }
      
    } catch (error) {
      console.error('Failed to add to wardrobe:', error);
      setFeedbackMessage('Failed to add item to wardrobe');
      setTimeout(() => setFeedbackMessage(null), 3000);
    }
  };

  const handleItemAddToChat = async (item: SearchResult) => {
    try {
      // TODO: Add item to chat context for AI stylist conversation
      console.log('Adding to chat:', item.id, item.title);
      // This could add the item to a chat context store
      // or navigate to chat with this item as context
    } catch (error) {
      console.error('Failed to add to chat:', error);
    }
  };

  const renderResultItem = ({ item }: { item: SearchResult }) => {
    console.log('Rendering item:', item.id, 'Brand:', item.brand, 'Price:', item.price);
    return (
      <VisualResultCard
        key={item.id}
        id={item.id}
        title={item.title}
        brand={item.brand}
        price={item.price}
        originalPrice={item.originalPrice}
        image={item.image}
        source={item.source}
        discount={item.discount}
        isVideo={item.isVideo}
        isLiked={savedItemIds.has(item.id)}
        url={item.url}
        onPress={() => handleItemPress(item)}
        onWardrobe={() => handleAddToWardrobe(item)}
        onLike={() => handleItemSave(item)}
        onChat={() => handleItemAddToChat(item)}
      />
    );
  };

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header with Back Button and Search Bar */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <ArrowLeft size={24} color="#7928CA" />
        </TouchableOpacity>
        
        <View style={styles.searchInputContainer}>
          <SearchIcon 
            color={colors.text.secondary} 
            size={20} 
            style={styles.searchIcon}
          />
          <TextInput
            style={styles.searchInput}
            placeholder={getSearchPlaceholder()}
            placeholderTextColor={colors.text.secondary}
            value={searchQuery}
            onChangeText={handleSearchInputChange}
            onSubmitEditing={() => handleSearch(searchQuery)}
            onFocus={() => setShowSuggestions(searchSuggestions.length > 0)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
            returnKeyType="search"
            editable={searchMode === 'text'}
          />
          <View style={styles.searchActions}>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => setShowProviderSelector(!showProviderSelector)}
              activeOpacity={0.7}
            >
              <SearchIcon size={20} color="#7928CA" />
              {selectedProvider === 'google_shopping' && (
                <View style={styles.providerBadge}>
                  <AppText variant="small" style={styles.providerBadgeText}>G</AppText>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => setShowFilters(true)}
              activeOpacity={0.7}
            >
              <Filter size={20} color="#7928CA" />
              {(searchFilters.selectedBrands.length > 0 || 
                searchFilters.selectedCategories.length > 0 || 
                searchFilters.sortBy !== 'relevance') && (
                <View style={styles.filterBadge}>
                  <AppText variant="small" style={styles.filterBadgeText}>!</AppText>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => setShowImageModal(true)}
              activeOpacity={0.7}
            >
              <ImageIcon size={20} color="#7928CA" />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>

        {/* Provider Selector */}
        {showProviderSelector && (
          <View style={styles.providerSelectorContainer}>
            <AppText variant="body" style={styles.providerSelectorTitle}>Search Provider</AppText>
            <View style={styles.providerButtons}>
              {fashionSearch.getAvailableProviders().map((provider) => {
                const info = fashionSearch.getProviderInfo(provider);
                return (
                  <TouchableOpacity
                    key={provider}
                    style={[
                      styles.providerButton,
                      selectedProvider === provider && styles.providerButtonSelected,
                    ]}
                    onPress={() => {
                      setSelectedProvider(provider);
                      setShowProviderSelector(false);
                      if (searchQuery) {
                        handleSearch(searchQuery);
                      }
                    }}
                    activeOpacity={0.7}
                  >
                    <AppText
                      variant="body"
                      style={[
                        styles.providerButtonText,
                        selectedProvider === provider && styles.providerButtonTextSelected,
                      ]}
                    >
                      {info.name}
                    </AppText>
                    <AppText variant="small" style={styles.providerDescription}>
                      {info.description}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Search Suggestions */}
        {showSuggestions && (
          <>
            {searchSuggestions.length > 0 ? (
              <View style={styles.suggestionsContainer}>
                {searchSuggestions.map((suggestion, index) => (
                  <TouchableOpacity
                    key={index}
                    style={styles.suggestionItem}
                    onPress={() => handleSuggestionSelect(suggestion)}
                  >
                    <SearchIcon size={14} color={colors.text.secondary} />
                    <AppText variant="body" style={styles.suggestionText}>
                      {suggestion}
                    </AppText>
                  </TouchableOpacity>
                ))}
              </View>
            ) : searchQuery.length > 2 && (
              <View style={styles.suggestionsLoadingContainer}>
                <FashionLoader size={24} />
                <AppText variant="small" style={styles.suggestionsLoadingText}>
                  Finding suggestions...
                </AppText>
              </View>
            )}
          </>
        )}

        {/* Search Results */}
        {searchQuery.length > 0 && (
          <View style={styles.resultsSection}>
            
            {showProgressiveSkeleton ? (
              <ProgressiveSkeletonGrid count={6} staggerDelay={100} />
            ) : isSearching ? (
              <View style={styles.searchLoadingContainer}>
                <FashionLoader size={48} />
                <AppText variant="body" style={styles.searchLoadingText}>
                  Searching fashion items...
                </AppText>
              </View>
            ) : searchResults.length > 0 ? (
              groupBy === 'none' ? (
                <View style={styles.resultsGrid}>
                  {searchResults.map((item, index) => (
                    <View 
                      key={item.id} 
                      style={[
                        styles.resultItem,
                        index % 2 === 0 ? styles.resultItemLeft : styles.resultItemRight
                      ]}
                    >
                      {renderResultItem({ item })}
                    </View>
                  ))}
                </View>
              ) : (
                <GroupedSearchResults
                  results={searchResults}
                  groupBy={groupBy}
                  onItemPress={(item) => console.log('Item pressed:', item.id)}
                  onItemSave={handleItemSave}
                  onItemShare={(item) => console.log('Share:', item.id)}
                  onItemTryOn={handleItemTryOn}
                  savedItemIds={savedItemIds}
                />
              )
            ) : hasSearched ? (
              <NoResultsEmptyState
                query={searchQuery}
                onRetry={() => handleSearch(searchQuery)}
                onClearFilters={() => {
                  setSearchFilters({
                    priceRange: { min: 0, max: 500 },
                    selectedBrands: [],
                    selectedCategories: [],
                    sortBy: 'relevance',
                    availability: 'all',
                    rating: 0,
                  });
                  handleSearch(searchQuery);
                }}
                hasFilters={
                  searchFilters.selectedBrands.length > 0 ||
                  searchFilters.selectedCategories.length > 0 ||
                  searchFilters.sortBy !== 'relevance'
                }
              />
            ) : null}
          </View>
        )}

        {/* Welcome State */}
        {searchQuery.length === 0 && (
          <SearchEmptyState
            onTrendingSearch={(query) => {
              setSearchQuery(query);
              handleSearch(query);
            }}
          />
        )}

        {/* Image Search Modal */}
        <ImageSearchModal
          visible={showImageModal}
          onClose={() => setShowImageModal(false)}
          onImageSelect={handleImageSearch}
        />
        
        <SearchFilters
          visible={showFilters}
          onClose={() => setShowFilters(false)}
          onApplyFilters={(filters) => {
            setSearchFilters(filters);
            if (searchQuery) {
              handleSearch(searchQuery); // Re-run search with new filters
            }
          }}
          currentFilters={searchFilters}
          resultCount={searchResults.length}
        />

        {/* Bottom padding */}
        <View style={styles.bottomPadding} />
      </ScrollView>

      {/* Product Preview Modal */}
      {selectedProduct && (
        <ProductPreviewModal
          visible={showProductModal}
          onClose={() => {
            setShowProductModal(false);
            setSelectedProduct(null);
          }}
          product={{
            id: selectedProduct.id,
            title: selectedProduct.title,
            brand: selectedProduct.brand,
            price: selectedProduct.price,
            originalPrice: selectedProduct.originalPrice,
            image: selectedProduct.image,
            description: selectedProduct.description,
            url: selectedProduct.url,
            source: selectedProduct.source,
            discount: selectedProduct.discount,
            // Add AI-specific fields if available
            fashionRelevance: (selectedProduct as any).fashionRelevance,
            qualityScore: (selectedProduct as any).qualityScore,
            aiFiltered: (selectedProduct as any).aiFiltered,
          }}
          isSaved={savedItemIds.has(selectedProduct.id)}
          onSave={() => handleItemSave(selectedProduct)}
          onTryOn={() => handleItemTryOn(selectedProduct)}
          onAddToWardrobe={() => handleAddToWardrobe(selectedProduct)}
          onShare={() => console.log('Share:', selectedProduct.id)}
        />
      )}

      {/* Enhanced Search Loading Screen */}
      <SearchLoadingScreen
        visible={showLoadingScreen}
        searchQuery={searchQuery}
        searchType={searchMode === 'image' ? 'image' : lastSearchType}
        onLoadingComplete={() => setShowLoadingScreen(false)}
      />

      {/* Fashion Loading Overlay */}
      <LoadingOverlay 
        visible={loadingModal} 
        message="Preparing details..." 
        size={48}
      />

      {/* Feedback Message */}
      {feedbackMessage && (
        <View style={styles.feedbackContainer}>
          <View style={styles.feedbackMessage}>
            <AppText variant="body" style={styles.feedbackText}>
              {feedbackMessage}
            </AppText>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  scrollView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.main,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 12,
  },
  backButton: {
    padding: 4,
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
  searchActions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    position: 'relative',
  },
  filterBadge: {
    position: 'absolute',
    top: 0,
    right: 4,
    backgroundColor: '#FF0080',
    borderRadius: 6,
    width: 12,
    height: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadgeText: {
    color: colors.background.main,
    fontSize: 8,
    fontWeight: 'bold',
  },
  providerBadge: {
    position: 'absolute',
    top: 0,
    right: 4,
    backgroundColor: '#4285F4',
    borderRadius: 6,
    width: 12,
    height: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  providerBadgeText: {
    color: colors.background.main,
    fontSize: 8,
    fontWeight: 'bold',
  },
  providerSelectorContainer: {
    backgroundColor: colors.background.main,
    borderRadius: 12,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  providerSelectorTitle: {
    marginBottom: 12,
    fontWeight: '600',
    color: colors.text.primary,
  },
  providerButtons: {
    gap: 8,
  },
  providerButton: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.background.off,
    backgroundColor: colors.background.off,
  },
  providerButtonSelected: {
    borderColor: '#7928CA',
    backgroundColor: '#F3F0FF',
  },
  providerButtonText: {
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 2,
  },
  providerButtonTextSelected: {
    color: '#7928CA',
  },
  providerDescription: {
    color: colors.text.secondary,
  },
  suggestionsContainer: {
    backgroundColor: colors.background.main,
    borderRadius: 8,
    marginHorizontal: 16,
    marginTop: -8,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  suggestionText: {
    marginLeft: 8,
    flex: 1,
  },
  resultsHeader: {
    marginBottom: 16,
  },
  resultsHeaderTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  resultsActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.background.off,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  groupButtonText: {
    color: colors.text.secondary,
    fontSize: 10,
    fontWeight: '500',
  },
  activeFilters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterChip: {
    backgroundColor: colors.background.off,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  filterChipText: {
    color: colors.text.secondary,
    fontSize: 10,
  },
  sectionTitle: {
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  resultsSection: {
    paddingTop: 16,
    backgroundColor: colors.background.main,
  },
  resultsGrid: {
    paddingBottom: 20,
    paddingHorizontal: 6,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  resultRow: {
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  resultItem: {
    width: '48%',
    marginBottom: 12,
  },
  resultItemLeft: {
    marginRight: 3,
  },
  resultItemRight: {
    marginLeft: 3,
  },
  bottomPadding: {
    height: 20,
  },
  searchTypeContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: colors.background.off,
    borderRadius: 8,
    padding: 4,
    gap: 4,
  },
  searchTypeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    gap: 6,
  },
  searchTypeButtonActive: {
    backgroundColor: '#7928CA',
  },
  searchTypeText: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '500',
  },
  searchTypeTextActive: {
    color: colors.background.main,
    fontWeight: '600',
  },
  resultsHeaderLeft: {
    flex: 1,
  },
  searchTypeIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  searchTypeIndicatorText: {
    fontSize: 10,
  },
  resultMetadata: {
    color: colors.text.secondary,
    marginTop: 4,
  },
  sourcesText: {
    color: colors.text.secondary,
    fontStyle: 'italic',
  },
  searchLoadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  searchLoadingText: {
    marginTop: 16,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  suggestionsLoadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background.main,
    borderRadius: 8,
    marginHorizontal: 16,
    marginTop: -8,
    marginBottom: 8,
    paddingVertical: 16,
    paddingHorizontal: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  suggestionsLoadingText: {
    marginLeft: 12,
    color: colors.text.secondary,
  },
  feedbackContainer: {
    position: 'absolute',
    top: 100,
    left: 16,
    right: 16,
    zIndex: 1000,
    alignItems: 'center',
  },
  feedbackMessage: {
    backgroundColor: colors.background.main,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  feedbackText: {
    color: colors.text.primary,
    textAlign: 'center',
    fontWeight: '500',
  },
}); 