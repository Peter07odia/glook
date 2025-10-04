import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  TouchableOpacity,
  Image,
  Animated,
  ScrollView,
  TextInput,
  Alert,
  Modal,
  ActivityIndicator,
  ImageStyle,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import {
  User,
  Shirt,
  Package,
  Heart,
  RefreshCw,
  X,
  Search,
  Settings,
  Palette,
  RotateCcw,
  Camera,
  ShoppingBag,
  Sparkles,
  PlayCircle,
  Save,
  Star,
  ChevronLeft,
  ChevronRight,
  Share,
  Bookmark,
  ZoomIn,
  ZoomOut,
  Upload,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera as ExpoCamera, useCameraPermissions } from 'expo-camera';
import * as MediaLibrary from 'expo-media-library';
import { Video } from 'expo-av';
import { useFocusEffect } from '@react-navigation/native';
import { fashionItemService } from '../../services/fashionItemService';
import SearchScreen from './SearchScreen';
import { wardrobeService } from '../../services/wardrobeService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { defaultModelService } from '../../services/defaultModelService';
import { useAuth } from '../../contexts/AuthContext';

import { Button } from '../ui/Button';
import { Heading, AppText } from '../ui/Typography';
import { AddItemCard } from '../ui/AddItemCard';
import { colors } from '../../constants/colors';
import { useTryOnContext } from '../../contexts/TryOnContext';
import { supabaseEdgeFunctionService } from '../../lib/services/supabaseEdgeFunctionService';
import { supabase } from '../../lib/supabase';
import { virtualTryOnService } from '../../services/virtualTryOnService';
import { BackgroundTryOnService } from '../../services/backgroundTryOnService';
import { PhotoUploadScreen } from '../tryOn/PhotoUploadScreen';
import LottieLoader from '../common/LottieLoader';
import TryOnResultModal from '../ui/TryOnResultModal';
// Removed DEFAULT_MODELS import to fix errors

const { width, height } = Dimensions.get('window');

// Sample avatar data - will be replaced with n8n workflow
const sampleAvatar = {
  id: 'user-avatar-1',
  name: 'Your Avatar',
  image: 'https://jiwiclemrwjojoewmcnc.supabase.co/storage/v1/object/public/fashion-items/demo/avatar-sample.png',
  customizations: {
    background: 'studio',
    pose: 'standing',
    zoom: 1,
  },
};

// Use fashionItemService to load real database items
// Note: wardrobeItems state moved inside component

// Sample current outfit state
const initialOutfitState = {
  tops: null,
  bottoms: null,
  dresses: null,
  outerwear: null,
  shoes: null,
  accessories: []
};

// Background options
const backgroundOptions = [
  { id: 'studio', name: 'Studio' },
  { id: 'outdoor', name: 'Outdoor' },
  { id: 'bedroom', name: 'Bedroom' },
  { id: 'street', name: 'Street' }
];

// Pose options
const poseOptions = [
  { id: 'standing', name: 'Standing', icon: '🧍' },
  { id: 'casual', name: 'Casual', icon: '🤷' },
  { id: 'confident', name: 'Confident', icon: '💪' },
  { id: 'elegant', name: 'Elegant', icon: '💃' }
];

// Model options with all 6 default models from defaultModels.ts
const modelOptions = [
  {
    id: 'default-petite',
    name: 'Petite Model',
    type: 'default' as const,
    description: 'Perfect for petite body types and smaller clothing sizes',
    image: require('../../../assets/default models/petite.png')
  },
  {
    id: 'default-average', 
    name: 'Average Model',
    type: 'default' as const,
    description: 'Ideal for standard body types and regular sizing',
    image: require('../../../assets/default models/average.png')
  },
  {
    id: 'default-athletic',
    name: 'Athletic Model',
    type: 'default' as const,
    description: 'Great for athletic builds and activewear',
    image: require('../../../assets/default models/athletic.png')
  },
  {
    id: 'default-curvy',
    name: 'Curvy Model',
    type: 'default' as const,
    description: 'Perfect for curvy body types and plus-size fashion',
    image: require('../../../assets/default models/curvy.png')
  },
  {
    id: 'default-medium-large',
    name: 'Medium-Large Model', 
    type: 'default' as const,
    description: 'Ideal for medium to large body types',
    image: require('../../../assets/default models/medium-large.png')
  },
  {
    id: 'default-xl',
    name: 'XL Model',
    type: 'default' as const,
    description: 'Perfect for extra-large sizes and extended fit clothing',
    image: require('../../../assets/default models/xl.png')
  }
];


interface VirtualChangingRoomScreenProps {
  userHasAvatar?: boolean;
}

export default function VirtualChangingRoomScreen({ userHasAvatar = false }: VirtualChangingRoomScreenProps) {
  const insets = useSafeAreaInsets();
  
  // Try-on context
  const {
    setSelectedClothesCount,
    isProcessing: contextIsProcessing,
    setIsProcessing: setContextIsProcessing,
    showProfileBadge,
    profileBadgeCount,
    setShowProfileBadge,
    setProfileBadgeCount,
    addPendingResult,
    getAndClearPendingResults,
    startBackgroundProcessing,
    completeBackgroundJob,
    failBackgroundJob,
    clearBackgroundJob
  } = useTryOnContext();
  const { user: authUser, isAuthenticated } = useAuth();
  
  // State management
  const [wardrobeItems, setWardrobeItems] = useState([]);
  const [isLeftSidebarCollapsed, setIsLeftSidebarCollapsed] = useState(true);
  const [isRightSidebarCollapsed, setIsRightSidebarCollapsed] = useState(true); // Closed by default to show try-on screen
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [currentOutfit, setCurrentOutfit] = useState(initialOutfitState);
  const [avatarSettings, setAvatarSettings] = useState({
    selectedId: 'default-average', // ID of selected model or avatar - default to average model
    selectedType: 'default' // 'default' for model options, 'user' for user avatars
  });
  const [defaultModelId, setDefaultModelId] = useState('default-average'); // Store user's preferred default model

  // Operation cancellation refs to prevent race conditions
  const initialTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isOperationCancelledRef = useRef(false);
  const processedResultsRef = useRef<Set<string>>(new Set());
  const [defaultAvatarType, setDefaultAvatarType] = useState<'default' | 'user'>('default'); // Track whether default is a model or user avatar
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [showAvatarPrompt, setShowAvatarPrompt] = useState(false);
  const [showPhotoUpload, setShowPhotoUpload] = useState(false);
  const [showOutfitFloatingCard, setShowOutfitFloatingCard] = useState(false);
  const [avatarCreationStep, setAvatarCreationStep] = useState<'prompt' | 'capture' | 'processing' | 'complete'>('prompt');

  // Helper function to infer category from item name (try-on focused)
  const inferCategoryFromName = (itemName: string): string => {
    const name = itemName.toLowerCase();
    
    if (name.includes('shirt') || name.includes('t-shirt') || name.includes('blouse') || 
        name.includes('top') || name.includes('sweater') || name.includes('hoodie') ||
        name.includes('tank') || name.includes('polo')) {
      return 'tops';
    }
    if (name.includes('jeans') || name.includes('pants') || name.includes('trousers') || 
        name.includes('shorts') || name.includes('skirt') || name.includes('leggings')) {
      return 'bottoms';
    }
    if (name.includes('dress') || name.includes('gown')) {
      return 'dresses';
    }
    if (name.includes('jacket') || name.includes('coat') || name.includes('blazer') || 
        name.includes('cardigan') || name.includes('vest') || name.includes('hoodie')) {
      return 'outerwear';
    }
    if (name.includes('shoes') || name.includes('sneakers') || name.includes('boots') || 
        name.includes('sandals') || name.includes('heels') || name.includes('flats') ||
        name.includes('loafers') || name.includes('oxfords')) {
      return 'shoes';
    }
    if (name.includes('bag') || name.includes('purse') || name.includes('backpack') ||
        name.includes('necklace') || name.includes('earring') || name.includes('bracelet') ||
        name.includes('ring') || name.includes('watch') || name.includes('sunglasses') ||
        name.includes('glasses') || name.includes('hat') || name.includes('cap') ||
        name.includes('scarf') || name.includes('belt') || name.includes('glove')) {
      return 'accessories';
    }
    
    // Default to tops for try-on compatibility
    return 'tops';
  };

  // Load wardrobe items for try-on from Supabase
  const loadWardrobeItems = async () => {
    try {
      if (!authUser?.id) {
        console.log('No authenticated user, loading empty wardrobe');
        setWardrobeItems([]);
        return;
      }

      const items = await searchItemToWardrobeService.getWardrobeItems(authUser.id);
      console.log('✅ Loaded wardrobe items from Supabase for try-on:', items.length);
      console.log('📦 Wardrobe items details:', items.map(item => ({
        id: item.id,
        name: item.name,
        image_url: item.image_url,
        price: item.price
      })));
      
      // Convert to format expected by the UI
      const formattedItems = items.map(item => ({
        id: item.id,
        title: item.name,
        name: item.name,
        image: item.image_url,
        price: item.price ? `$${item.price.toFixed(2)}` : '$0.00', // Ensure price format
        brand: item.brand || 'Unknown Brand',
        category: inferCategoryFromName(item.name) // Add category for try-on compatibility
      }));
      
      setWardrobeItems(formattedItems);
    } catch (error) {
      console.error('Failed to load wardrobe items from Supabase:', error);
      setWardrobeItems([]); // Fallback to empty array
    }
  };

  // Load on component mount
  useEffect(() => {
    loadWardrobeItems();
  }, []);

  // Reload when screen comes into focus (in case items were added from search)
  useFocusEffect(
    React.useCallback(() => {
      loadWardrobeItems();
      // Note: No longer need to check pending results since we display immediately
    }, [])
  );
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [mediaPermission, requestMediaPermission] = MediaLibrary.usePermissions();
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [avatarProcessingProgress, setAvatarProcessingProgress] = useState(0);
  const [userAvatars, setUserAvatars] = useState<any[]>([]); // Store user's created avatars
  const [imageLoadingStates, setImageLoadingStates] = useState<{[key: string]: boolean}>({}); // Track image loading states

  // Virtual try-on processing state (moved up to prevent hoisting issues)
  const [isProcessingTryOn, setIsProcessingTryOn] = useState(false);
  const [tryOnResults, setTryOnResults] = useState<any>(null);

  // Categories for filtering
  const categories = [
    { id: 'all', label: 'All Items', icon: Package },
    { id: 'tops', label: 'Tops', icon: Shirt },
    { id: 'bottoms', label: 'Bottoms', icon: Package },
    { id: 'dresses', label: 'Dresses', icon: Package },
    { id: 'outerwear', label: 'Outerwear', icon: Package },
    { id: 'shoes', label: 'Shoes', icon: Package },
    { id: 'accessories', label: 'Accessories', icon: Sparkles }
  ];

  // Filter items by category using intelligent inference
  const filteredItems = selectedCategory === 'all'
    ? wardrobeItems
    : wardrobeItems.filter(item => {
        // Use category inference to properly categorize items
        const itemName = item.title || item.name || '';
        const inferredCategory = inferCategoryFromName(itemName);
        // Handle legacy 'tops' -> 'top' and 'dresses' -> 'dress' mapping
        const normalizedCategory = selectedCategory === 'top' ? 'top' :
                                   selectedCategory === 'dress' ? 'dress' : selectedCategory;
        const normalizedInferred = inferredCategory === 'tops' ? 'top' :
                                   inferredCategory === 'dresses' ? 'dress' : inferredCategory;
        return normalizedInferred === normalizedCategory || item.category === selectedCategory;
      });

  // Handler for when a new item is added from photo library
  const handleItemAdded = async () => {
    await loadWardrobeItems(); // Refresh wardrobe items
  };

  // Calculate total outfit price
  const totalOutfitPrice = Object.values(currentOutfit)
    .flat()
    .filter(Boolean)
    .reduce((total: number, item: any) => total + (item?.price || 0), 0);

  // Helper function to count selected items consistently
  const countSelectedItems = (outfit: any): number => {
    return Object.values(outfit).reduce<number>((count: number, item: any): number => {
      if (Array.isArray(item)) {
        return count + item.length;
      }
      return count + (item !== null ? 1 : 0);
    }, 0);
  };

  // Calculate total selected items (max 3 for new workflow) - MUST be before useEffects!
  const totalSelectedItems = useMemo(() => countSelectedItems(currentOutfit), [currentOutfit]);

  // Check if any clothing items are selected for try-on
  const hasClothesForTryOn = useMemo(() =>
    Object.values(currentOutfit).some(item =>
      Array.isArray(item) ? item.length > 0 : item !== null
    ), [currentOutfit]
  );
  
  // Debug logging for button activation
  useEffect(() => {
    console.log('🔴 Try-on button state:', {
      hasClothesForTryOn,
      totalSelectedItems,
      isProcessingTryOn,
      isRightSidebarCollapsed,
      isLeftSidebarCollapsed,
      tryOnResults: !!tryOnResults,
      buttonShouldShow: hasClothesForTryOn && !isProcessingTryOn,
      modalVisible: !!tryOnResults
    });
  }, [hasClothesForTryOn, totalSelectedItems, isProcessingTryOn, isRightSidebarCollapsed, isLeftSidebarCollapsed, tryOnResults]);

  // Track previous count to prevent unnecessary updates
  const prevCountRef = useRef(0);

  // Update try-on context when outfit changes - PREVENT INFINITE LOOPS
  useEffect(() => {
    const newCount = Math.min(totalSelectedItems, 3);

    console.log('🔄 Outfit changed, updating try-on context:', {
      hasClothesForTryOn,
      totalSelectedItems,
      newCount,
      previousCount: prevCountRef.current,
      currentOutfitDetailed: Object.entries(currentOutfit).map(([category, item]) => ({
        category,
        hasItem: Array.isArray(item) ? item.length > 0 : item !== null,
        count: Array.isArray(item) ? item.length : (item !== null ? 1 : 0),
        itemNames: Array.isArray(item) ? item.map(i => i.name) : (item?.name || 'null')
      })),
      calculatedCount: countSelectedItems(currentOutfit)
    });

    // CRITICAL: Only update if the count actually changed to prevent infinite loops
    if (prevCountRef.current !== newCount) {
      console.log('📊 Updating clothes count:', prevCountRef.current, '→', newCount);
      prevCountRef.current = newCount;
      setSelectedClothesCount(newCount);
    }
  }, [totalSelectedItems]); // FIXED: Depend on totalSelectedItems, not currentOutfit

  // Note: Removed hasClothesForTryOn sync with context to prevent infinite loops
  // Each component calculates its own hasClothesForTryOn value as needed

  // Load user avatars on component mount
  useEffect(() => {
    loadUserAvatars();
  }, []);

  const loadUserAvatars = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;
      
      if (userId) {
        const avatars = await supabaseEdgeFunctionService.getUserAvatars(userId);
        setUserAvatars(avatars);
      }
    } catch (error) {
      console.error('Failed to load user avatars:', error);
    }
  };

  // Handle item try-on with support for single item only
  const handleTryOnItem = (item: any) => {
    console.log('🎯 Demo item selected for try-on:', {
      id: item.id,
      name: item.name,
      category: item.category,
      brand: item.brand,
      price: item.price
    });

    // Normalize category names for outfit storage (keep legacy structure for UI)
    const outfitCategory = item.category === 'top' ? 'tops' :
                           item.category === 'dress' ? 'dresses' : item.category;

    // For single item mode, always clear all other items first
    const currentCount = countSelectedItems(currentOutfit);
    const existingItemInCategory = currentOutfit[outfitCategory];
    const hasExistingItem = Array.isArray(existingItemInCategory) ?
      existingItemInCategory.length > 0 : existingItemInCategory !== null;

    console.log('📊 Single item selection:', {
      category: outfitCategory,
      currentCount,
      hasExistingItem,
      willReplace: hasExistingItem,
      currentOutfit: currentOutfit
    });

    // Check if selecting a new item when one already exists (not in same category)
    if (currentCount > 0 && !hasExistingItem) {
      Alert.alert(
        'Replace Current Item?',
        'You can only try on 1 item at a time. This will replace your currently selected item.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Replace',
            onPress: () => {
              // Clear all items and set the new one
              setCurrentOutfit({
                ...initialOutfitState,
                [outfitCategory]: item
              });
              setShowOutfitFloatingCard(true);
              console.log(`✅ Item replaced. New selection:`, outfitCategory);
              console.log('📊 Total items selected: 1 / 1 (after replacement)');
            }
          }
        ]
      );
      return;
    }

    // If no items selected or replacing item in same category, proceed directly
    if (hasExistingItem) {
      // Replacing item in same category
      setCurrentOutfit(prev => ({
        ...prev,
        [outfitCategory]: item
      }));
    } else {
      // No items selected, clear all and set new item
      setCurrentOutfit({
        ...initialOutfitState,
        [outfitCategory]: item
      });
    }

    setShowOutfitFloatingCard(true);
    console.log(`✅ Item ${hasExistingItem ? 'replaced' : 'selected'} in category:`, outfitCategory);
    console.log('📊 Total items selected: 1 / 1 (after selection)');
  };

  // Handle remove item from outfit
  const handleRemoveItem = (category: string) => {
    setCurrentOutfit(prev => ({
      ...prev,
      [category]: null // Always set to null when removing (consistent with initial state)
    }));
    
    // Hide floating card if no items left
    const remainingItems = Object.values({
      ...currentOutfit,
      [category]: null // Always set to null when removing
    }).filter(item => Array.isArray(item) ? item.length > 0 : item !== null);
    if (remainingItems.length === 0) {
      setShowOutfitFloatingCard(false);
    }
  };

  // Additional virtual try-on state (isProcessingTryOn and tryOnResults moved up earlier)
  const [showTryOnLoadingModal, setShowTryOnLoadingModal] = useState(false);
  const [isLoadingModalMinimized, setIsLoadingModalMinimized] = useState(false);
  const [tryOnStep, setTryOnStep] = useState<'idle' | 'validating_avatar' | 'processing_image' | 'generating_video' | 'finalizing' | 'complete'>('idle');

  // Add missing ref for try-on polling state
  const initialCheckCompleteRef = useRef(false);

  // Add result display validation
  useEffect(() => {
    if (tryOnResults) {
      console.log('🎯 RESULT VALIDATION - TryOnResults state updated:', {
        id: tryOnResults.id,
        hasImageUrl: !!tryOnResults.result_image_url,
        imageUrl: tryOnResults.result_image_url?.substring(0, 50) + '...',
        hasVideoUrl: !!tryOnResults.result_video_url,
        modalShouldShow: !!tryOnResults,
        timestamp: new Date().toISOString()
      });
    } else {
      console.log('🚨 RESULT DEBUG - TryOnResults is NULL/UNDEFINED at:', new Date().toISOString());
    }
  }, [tryOnResults]);
  const [tryOnCurrentStep, setTryOnCurrentStep] = useState('');
  
  // Handle closing the loading modal and activating profile badge
  const handleCloseLoadingModal = () => {
    // Don't allow closing the modal while processing - user must wait
    console.log('🚫 Cannot close loading modal while try-on is processing');
    return;

    // Old logic removed - modal stays until completion
    // setShowTryOnLoadingModal(false);
    setProfileBadgeCount(1);
    setShowProfileBadge(true);

    // Auto-hide badge after 2 seconds
    setTimeout(() => {
      setShowProfileBadge(false);
    }, 2000);
  };

  // Handle try-on result display
  const handleTryOnResult = (tryOnResult: any) => {
    console.log('🎯 Handling try-on result:', tryOnResult);

    // Clear all timeouts to prevent timeout alert after successful results
    if (initialTimeoutRef.current) {
      clearTimeout(initialTimeoutRef.current);
      initialTimeoutRef.current = null;
      console.log('🧹 Cleared initial timeout after successful result');
    }
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
      console.log('🧹 Cleared poll timeout after successful result');
    }

    // Update state with results
    setTryOnResults(tryOnResult);
    setTryOnStep('complete');
    setIsProcessingTryOn(false);
    setContextIsProcessing(false);
    setShowTryOnLoadingModal(false);
    setIsLoadingModalMinimized(false);

    // Add to context for profile badge
    if (tryOnResult && addPendingResult) {
      addPendingResult(tryOnResult);
    }

    console.log('✅ Try-on result handling completed with timeout cleanup');
  };

  // Helper function to categorize errors
  const categorizeError = (error: any): string => {
    if (!error) return 'unknown';

    const errorStr = error.toString().toLowerCase();
    const message = error?.message?.toLowerCase() || '';

    if (errorStr.includes('network') || errorStr.includes('fetch') || message.includes('network')) {
      return 'network';
    }
    if (errorStr.includes('timeout') || message.includes('timeout')) {
      return 'timeout';
    }
    if (errorStr.includes('avatar') || message.includes('avatar')) {
      return 'avatar';
    }
    if (errorStr.includes('auth') || message.includes('unauthorized')) {
      return 'auth';
    }
    if (errorStr.includes('validation') || message.includes('invalid')) {
      return 'validation';
    }
    if (errorStr.includes('storage') || errorStr.includes('upload')) {
      return 'storage';
    }

    return 'processing';
  };

  // Helper function to get user-friendly error messages
  const getUserFriendlyErrorMessage = (errorType: string, error: any): string => {
    const baseMessages = {
      network: 'Network connection error. Please check your internet and try again.',
      timeout: 'The request timed out. Please try again with a stable connection.',
      avatar: 'Avatar processing error. Please ensure you have created an avatar first.',
      auth: 'Authentication error. Please sign in again.',
      validation: 'Invalid input data. Please check your selections and try again.',
      storage: 'Image upload error. Please try selecting different items.',
      processing: 'AI processing error. Our servers may be busy, please try again.',
      unknown: 'An unexpected error occurred. Please try again.'
    };

    return baseMessages[errorType] || baseMessages.unknown;
  };

  // Handle virtual try-on process with background processing
  const handleVirtualTryOn = async () => {
    if (!hasClothesForTryOn) return;

    // Validate that all selected clothing items have an image
    const selectedItems = Object.values(currentOutfit)
      .flat()
      .filter(Boolean);
    const missingImageIndex = selectedItems.findIndex(item => !item.image && !item.imageUrl);
    if (missingImageIndex !== -1) {
      Alert.alert(
        'Missing Image',
        `Clothing item ${missingImageIndex + 1} has no image. Please select a valid item with an image before trying on.`
      );
      return;
    }

    console.log('🚀 Starting background virtual try-on process');

    // Show brief confirmation modal
    setShowTryOnLoadingModal(true);
    setTryOnStep('validating_avatar');
    setTryOnCurrentStep('Starting try-on process...');
    
    try {
      // Get current user ID and avatar ID
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id || 'anonymous-user';
       
       // Get currently selected avatar ID - properly handle default models
       let avatarId: string;
       if (avatarSettings.selectedType === 'user') {
         avatarId = avatarSettings.selectedId;
       } else {
         // For default models, we need to get the proper database UUID
         console.log('🎯 Getting default model UUID for:', avatarSettings.selectedId);
         const defaultModelAvatar = await defaultModelService.getDefaultModelById(userId, avatarSettings.selectedId);
         
         if (!defaultModelAvatar) {
           throw new Error(`Failed to create or get default model: ${avatarSettings.selectedId}`);
         }
         
         avatarId = defaultModelAvatar.id;
         console.log('✅ Got default model UUID:', avatarId);
       }
       
       // Get selected clothing item (single item only)
       const selectedItems = [];
       
       Object.entries(currentOutfit).forEach(([category, item]) => {
         if (item !== null && item.image) { // Only add items that have an image
           // Add single item (no accessories array support in single-item mode)
           selectedItems.push({
             category,
             imageUrl: item.image,
             name: item.name || item.title,
             itemId: item.id,
             price: item.price,
             brand: item.brand || 'Unknown Brand'
           });
         }
       });
       
       console.log('🎬 Selected item for try-on (single item):', selectedItems.length, selectedItems);

       // Validate that we have at least one item with an image
       if (selectedItems.length === 0) {
         Alert.alert(
           'No Valid Items',
           'Please select clothing items with images before trying on.'
         );
         return;
       }

        // Get avatar URL from selected avatar
        let avatarUrl = '';
        if (avatarSettings.selectedType === 'user') {
          const selectedAvatar = userAvatars.find(avatar => avatar.id === avatarSettings.selectedId);
          avatarUrl = selectedAvatar?.avatar_url || selectedAvatar?.original_image_url || '';
        } else {
          // For default models, we'll let the backend handle the URL
          avatarUrl = '';
        }

      // Start virtual try-on using the main service (with feature flag logic)
      const result = await virtualTryOnService.startVirtualTryOn({
        avatarId,
        clothingItems: selectedItems.map(item => ({
          id: item.itemId,
          image: item.imageUrl, // Required by ClothingItem type
          imageUrl: item.imageUrl,
          name: item.name,
          category: item.category,
          categoryType: item.category as any
        })),
        tryOnMode: 'single'
      });

      if (!result.success) {
        throw new Error(result.error || result.message || 'Failed to start virtual try-on');
      }

      console.log('🎯 Try-on request submitted successfully:', result.tryonResultId);

      // Show "Processing started" message for 3 seconds
      setTryOnCurrentStep('Processing started! Check your profile in 20 seconds for results.');

      setTimeout(() => {
        // Hide loading modal and reset UI to normal state
        setShowTryOnLoadingModal(false);
        setIsLoadingModalMinimized(false);

        console.log('✅ UI returned to normal - user can continue using app');
      }, 3000);

      // Start background processing with notification
      const jobId = startBackgroundProcessing({
        userId,
        resultId: result.tryonResultId
      });

      // Start background polling for the result
      BackgroundTryOnService.startPolling(
        {
          id: jobId,
          userId,
          resultId: result.tryonResultId,
          startTime: Date.now(),
          status: 'processing'
        },
        // On completion
        (tryOnResult) => {
          console.log('✅ Background try-on completed:', tryOnResult.id);
          completeBackgroundJob(jobId, tryOnResult);
        },
        // On failure
        (error) => {
          console.log('❌ Background try-on failed:', error);
          failBackgroundJob(jobId);
        }
      );

      console.log('🚀 Background processing started - user can continue using the app');

        
        // First timeout: Check for results after 20 seconds
        initialTimeoutRef.current = setTimeout(async () => {
          console.log('⏰ Initial 20-second check - looking for results...');

          // Check if operation was cancelled
          if (isOperationCancelledRef.current) {
            console.log('🚫 Initial timeout cancelled - operation aborted');
            return;
          }

          try {
            // Try to get the try-on result directly from the database
            const dbResult = await virtualTryOnService.getTryOnResult(result.tryonResultId);
            
            if (dbResult && (dbResult.result_image_url || dbResult.processing_status === 'completed')) {
              console.log('✅ Found result after 20 seconds:', dbResult);
              
              // Create the try-on result object
              const tryOnResult = {
                id: dbResult.id,
                user_id: dbResult.user_id,
                avatar_id: dbResult.avatar_id,
                result_image_url: dbResult.result_image_url,
                result_video_url: dbResult.result_video_url,
                processing_time_seconds: dbResult.processing_time_seconds,
                processing_status: 'completed' as const,
                created_at: dbResult.created_at,
                updated_at: dbResult.updated_at,
                clothing_item_data: dbResult.clothing_item_data || selectedItems
              };
              
              // Show the results using enhanced result handler
              handleTryOnResult(tryOnResult);
              console.log('🎯 Results handled after 20-second check');
              return; // Exit early, we found the results
            }
            
            // If no results yet, continue with extended polling
            initialCheckCompleteRef.current = true;
            console.log('⏳ No results after 20 seconds, continuing with extended polling...');
            
            // Extended timeout for remaining polling (9 minutes 40 seconds)
            pollTimeoutRef.current = setTimeout(() => {
              console.log('⏰ Try-on polling timeout after 10 minutes total');
              if (!isOperationCancelledRef.current) {
                setIsProcessingTryOn(false);
                setContextIsProcessing(false);
                setShowTryOnLoadingModal(false);
                setIsLoadingModalMinimized(false);
                setTryOnStep('idle');
                Alert.alert('Timeout', 'Try-on is taking longer than expected. Please try again.');
              }
            }, 9 * 60 * 1000 + 40 * 1000); // Remaining time: 9 minutes 40 seconds
            
          } catch (error) {
            console.error('❌ Error during 20-second result check:', error);
            // Continue with normal polling if direct check fails
            initialCheckCompleteRef.current = true;
          }
        }, 20 * 1000); // 20 seconds
        
        // Skip edge function polling when using local service
        if (process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON === 'true') {
          console.log('🎯 Using local service - skipping edge function polling');
        } else {
          supabaseEdgeFunctionService.pollProcessingStatus(
           'tryon',
           result.tryonResultId,
         (status) => {
           console.log('🎬 Try-on progress update:', status);
           
           // Progress percentage disabled - no numbers shown

           if (status?.currentStep) {
             setTryOnCurrentStep(status.currentStep);
             // Map detailed steps to UI steps
             switch (status.currentStep) {
               case 'validating_avatar':
                 setTryOnStep('validating_avatar');
                 break;
               case 'processing_image':
                 setTryOnStep('processing_image');
                 break;
               case 'generating_video':
                 setTryOnStep('generating_video');
                 break;
               case 'completed':
                 setTryOnStep('complete');
                 break;
               default:
                 setTryOnStep('processing_image');
             }
           }
           
           if (status?.status === 'completed') {
             if (initialTimeoutRef.current) {
               clearTimeout(initialTimeoutRef.current);
               initialTimeoutRef.current = null;
             }
             if (pollTimeoutRef.current) {
               clearTimeout(pollTimeoutRef.current);
               pollTimeoutRef.current = null;
             }
             setTryOnStep('complete');
             
             // 🔍 COMPREHENSIVE DEBUGGING - Check all status fields
             console.log('🔍 DEBUGGING: Raw status object:', JSON.stringify(status, null, 2));
             console.log('🔍 DEBUGGING: Image URL validation:', {
               hasImageUrl: !!status.resultImageUrl,
               imageUrlValue: status.resultImageUrl,
               isValidUrl: status.resultImageUrl && status.resultImageUrl.startsWith('http')
             });
             
             // ⚠️ VALIDATION - Don't proceed without valid image URL
             if (!status.resultImageUrl || !status.resultImageUrl.startsWith('http')) {
               console.error('❌ CRITICAL ERROR: Try-on completed but no valid result image URL');
               console.error('Status object:', status);
               
               // Reset states and show error
               setIsProcessingTryOn(false);
               setContextIsProcessing(false);
               setShowTryOnLoadingModal(false);
               setIsLoadingModalMinimized(false);
               
               Alert.alert(
                 'Try-On Error', 
                 'The virtual try-on completed processing but no result image was generated. This may be a temporary issue with our AI service. Please try again.',
                 [{ text: 'OK', onPress: () => console.log('User acknowledged missing image error') }]
               );
               return;
             }
             
             // Create proper TryOnResult object compatible with TryOnResultModal
             const tryOnResult = {
               id: status.tryOnId || `temp-${Date.now()}`,
               user_id: userId,
               avatar_id: avatarId,
               result_image_url: status.resultImageUrl,
               result_video_url: status.resultVideoUrl,
               processing_time_seconds: status.processingTime,
               processing_status: 'completed' as const,
               created_at: new Date().toISOString(),
               updated_at: new Date().toISOString(),
               clothing_item_data: selectedItems
             };
             
             // 🔍 DEBUGGING - Validate result object before setting state
             console.log('🔍 DEBUGGING: Final tryOnResult object:', JSON.stringify(tryOnResult, null, 2));
             console.log('🔍 DEBUGGING: Modal visibility check:', {
               hasResult: !!tryOnResult,
               hasImageUrl: !!tryOnResult.result_image_url,
               modalWillShow: !!tryOnResult
             });
             
             // Display results using enhanced result handler
             handleTryOnResult(tryOnResult);
             console.log('✅ Try-on completed successfully:', tryOnResult);
             console.log('🖼️ Result image URL:', tryOnResult.result_image_url);
             console.log('🎬 Result video URL:', tryOnResult.result_video_url);
             console.log('🎭 Modal should now be visible with result:', !!tryOnResult.result_image_url);
             console.log('🔄 Processing states reset - button should reappear after modal closes');
           } else if (status?.status === 'failed') {
             if (initialTimeoutRef.current) {
               clearTimeout(initialTimeoutRef.current);
               initialTimeoutRef.current = null;
             }
             if (pollTimeoutRef.current) {
               clearTimeout(pollTimeoutRef.current);
               pollTimeoutRef.current = null;
             }
             // Immediately reset all states
             setIsProcessingTryOn(false);
             setContextIsProcessing(false);
             setTryOnStep('idle');
             setShowTryOnLoadingModal(false);
             setIsLoadingModalMinimized(false);
             const errorMessage = status.errorMessage || 'Virtual try-on processing failed. Please try again.';
             Alert.alert('Try-On Failed', errorMessage);
             console.log('❌ Try-on failed:', status);
             console.log('🔄 States reset after failure - button should be visible again');
           } else if (!status) {
             console.log('⚠️ Received null status in try-on polling');
           }
         }
       );
        } // End of else block for local service check

     } catch (error) {
      console.error('Virtual try-on error:', error);

      // Enhanced error handling with categorization and cleanup
      const errorType = categorizeError(error);
      const userMessage = getUserFriendlyErrorMessage(errorType, error);

      // Clear all timeouts and reset all states immediately
      if (initialTimeoutRef.current) {
        clearTimeout(initialTimeoutRef.current);
        initialTimeoutRef.current = null;
      }
      if (pollTimeoutRef.current) {
        clearTimeout(pollTimeoutRef.current);
        pollTimeoutRef.current = null;
      }

      // Reset UI states
      setIsProcessingTryOn(false);
      setContextIsProcessing(false);
      setTryOnStep('idle');
      setShowTryOnLoadingModal(false);
      setIsLoadingModalMinimized(false);

      // Clean up any failed database records that might have been created
      try {
        const currentResults = await virtualTryOnService.getTryOnResults();
        const recentFailures = currentResults.filter(result => {
          const ageInMinutes = (Date.now() - new Date(result.created_at).getTime()) / (60 * 1000);
          return ageInMinutes < 5 &&
                 result.processing_status === 'failed' &&
                 !result.result_image_url &&
                 !result.result_video_url;
        });

        if (recentFailures.length > 0) {
          console.log('🧹 Cleaning up failed records after error:', recentFailures.length);
          // Note: Cleanup will happen automatically via the periodic cleanup
        }
      } catch (cleanupError) {
        console.error('Failed to check for cleanup after error:', cleanupError);
      }

      // Show categorized error message
      Alert.alert('Try-On Error', userMessage, [
        { text: 'Try Again', onPress: () => console.log('User chose to retry') },
        { text: 'Cancel', style: 'cancel' }
      ]);

      console.log('Enhanced error details:', {
        type: errorType,
        message: error?.message,
        error: error?.error,
        userMessage,
        full: error
      });

      console.log('🔄 States reset after error - button should be visible again');
    }
  };

  // Enhanced Avatar Creation Flow
  const AvatarCreationFlow = () => {
    const handleCameraCapture = async () => {
      try {
        if (!cameraPermission?.granted) {
          const permission = await requestCameraPermission();
          if (!permission.granted) {
            Alert.alert('Permission needed', 'Camera access is required to create your avatar');
            return;
          }
        }

        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: true,
          aspect: [3, 4],
          quality: 0.8,
        });

        if (!result.canceled && result.assets[0]) {
          setCapturedImage(result.assets[0].uri);
          setAvatarCreationStep('processing');
          await processAvatarCreation(result.assets[0].uri);
        }
      } catch (error) {
        console.error('Camera capture error:', error);
        Alert.alert('Error', 'Failed to capture image');
      }
    };

    const handlePhotoLibrary = async () => {
      try {
        if (!mediaPermission?.granted) {
          const permission = await requestMediaPermission();
          if (!permission.granted) {
            Alert.alert('Permission needed', 'Photo library access is required');
            return;
          }
        }

        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: true,
          aspect: [3, 4],
          quality: 0.8,
        });

        if (!result.canceled && result.assets[0]) {
          setCapturedImage(result.assets[0].uri);
          setAvatarCreationStep('processing');
          await processAvatarCreation(result.assets[0].uri);
        }
      } catch (error) {
        console.error('Photo library error:', error);
        Alert.alert('Error', 'Failed to select image');
      }
    };

         const processAvatarCreation = async (imageUri: string) => {
       setIsProcessingAvatar(true);
       setAvatarProcessingProgress(0);
 
       try {
         // Get current user ID - simplified without complex auth timeout handling
         const { data: { session } } = await supabase.auth.getSession();
         
         // For development/testing: Use a fallback user ID if no session
         const userId = session?.user?.id || 'anonymous-user-' + Date.now();
         
         console.log('Processing avatar for user:', userId);
         
         // Start avatar creation
          const result = await supabaseEdgeFunctionService.createAvatar({
            imageUri,
            userId: userId
          });
  
          // Poll for completion
          supabaseEdgeFunctionService.pollProcessingStatus(
           'avatar',
           result.avatarId,
           (status) => {
             // Update progress based on status
             console.log('📊 Avatar polling status update:', status);
             if (status?.status === 'processing') {
               setAvatarProcessingProgress(70);
             } else if (status?.status === 'completed') {
               setAvatarProcessingProgress(100);
               setAvatarCreationStep('complete');
               setIsProcessingAvatar(false);
               console.log('Avatar creation completed:', status);
               // Reload avatars to show the new one
               loadUserAvatars();
             } else if (status?.status === 'failed' || status?.status === 'timeout') {
               setIsProcessingAvatar(false);
               Alert.alert('Error', status?.message || 'Avatar processing failed. Please try again.');
               setAvatarCreationStep('prompt');
             } else if (!status) {
               console.log('⚠️ Received null status in polling callback');
             }
           }
         );
         
       } catch (error) {
         console.error('Avatar processing error:', error);
         setIsProcessingAvatar(false);
         Alert.alert('Error', 'Failed to process avatar. Please try again.');
         setAvatarCreationStep('prompt');
       }
     };

    return (
      <Modal visible={showAvatarPrompt} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.avatarPromptContainer, avatarCreationStep === 'processing' && styles.processingContainer]}>
            
            {avatarCreationStep === 'prompt' && (
              <>
                <TouchableOpacity 
                  style={styles.floatingCloseButton}
                  onPress={() => setShowAvatarPrompt(false)}
                >
                  <X size={18} color="#fff" />
                </TouchableOpacity>
                
                <Text style={styles.avatarPromptTitle}>Create Your Avatar</Text>
                <Text style={styles.avatarPromptText}>
                  Upload a photo to create your personalized avatar for virtual try-ons
                </Text>
                
                <View style={styles.photoOptionsContainer}>
                  <TouchableOpacity 
                    style={[styles.photoOptionCard, styles.cameraCard]}
                    onPress={handleCameraCapture}
                  >
                    <View style={styles.photoOptionIcon}>
                      <Camera size={24} color="#fff" />
                    </View>
                    <Text style={styles.photoOptionTitle}>Take Photo</Text>
                    <Text style={styles.photoOptionSubtitle}>Use camera</Text>
                  </TouchableOpacity>
                  
                  <TouchableOpacity 
                    style={[styles.photoOptionCard, styles.galleryCard]}
                    onPress={handlePhotoLibrary}
                  >
                    <View style={[styles.photoOptionIcon, styles.galleryIcon]}>
                      <Upload size={24} color={colors.primary} />
                    </View>
                    <Text style={[styles.photoOptionTitle, styles.galleryTitle]}>Choose from Gallery</Text>
                    <Text style={[styles.photoOptionSubtitle, styles.gallerySubtitle]}>Select existing photo</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {avatarCreationStep === 'processing' && (
              <>
                <LottieLoader 
                  size={80}
                  text="Creating Your Avatar..."
                  progress={avatarProcessingProgress / 100}
                />
                <Text style={styles.processingText}>
                  Processing your photo with AI magic...
                </Text>
                <View style={styles.progressContainer}>
                  <View style={styles.progressBarBackground}>
                    <View style={[styles.progressBarFill, { width: `${avatarProcessingProgress}%` }]} />
                  </View>
                  <Text style={styles.progressText}>{avatarProcessingProgress}%</Text>
                </View>
                {capturedImage ? (
                  <Image
                    source={{ uri: capturedImage }}
                    style={styles.processingPreview as ImageStyle}
                    resizeMode="contain"
                    onError={() => {
                      // fallback to placeholder if image fails to load
                      // (optional: you can define a placeholder image in your assets)
                    }}
                  />
                ) : (
                  <Image
                    source={{ uri: 'https://via.placeholder.com/150x200/f0f0f0/999999?text=No+Image' }}
                    style={styles.processingPreview as ImageStyle}
                    resizeMode="contain"
                  />
                )}
              </>
            )}

            {avatarCreationStep === 'complete' && (
              <>
                <View style={styles.successIcon}>
                  <Star size={40} color={colors.primary} fill={colors.primary} />
                </View>
                <Text style={styles.avatarPromptTitle}>Avatar Created!</Text>
                <Text style={styles.avatarPromptText}>
                  Your personalized avatar is ready for virtual try-ons
                </Text>
                <TouchableOpacity 
                  style={[styles.avatarPromptButton, styles.avatarPromptButtonPrimary]}
                  onPress={() => {
                    setShowAvatarPrompt(false);
                    setAvatarCreationStep('prompt');
                  }}
                >
                  <Text style={styles.avatarPromptButtonTextPrimary}>Start Trying On!</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    );
  };

  const handlePhotosUploaded = async (photos: { front?: string; side?: string; back?: string }, gender: 'male' | 'female') => {
    // Close photo upload screen
    setShowPhotoUpload(false);

    // Open the avatar settings drawer (right sidebar)
    setIsRightSidebarCollapsed(false);
    setIsLeftSidebarCollapsed(true); // Ensure left drawer is closed

    // Start avatar creation process
    setAvatarCreationStep('processing');
    setIsProcessingAvatar(true);
    setAvatarProcessingProgress(0);

    try {
      // Get current user ID - simplified approach
      const { data: { session } } = await supabase.auth.getSession();

      // For development/testing: Use a fallback user ID if no session
      const userId = session?.user?.id || 'anonymous-user-' + Date.now();

      // Use the front image for avatar creation
      const frontImage = photos.front;
      if (!frontImage) {
        throw new Error('Front view image is required');
      }

      console.log('Processing avatar with photos for user:', userId, 'Gender:', gender);

      // Start avatar creation with gender-specific prompt
      const result = await supabaseEdgeFunctionService.createAvatar({
        imageUri: frontImage,
        userId: userId,
        gender: gender
      });

      // Poll for completion with progress updates
      supabaseEdgeFunctionService.pollProcessingStatus(
        'avatar',
        result.avatarId,
        (status) => {
          // Update progress based on status
          if (status.status === 'processing') {
            if (status.step === 'background_removal') {
              setAvatarProcessingProgress(25);
            } else if (status.step === 'enhancement') {
              setAvatarProcessingProgress(50);
            } else if (status.step === 'generation') {
              setAvatarProcessingProgress(75);
            }
          } else if (status.status === 'completed') {
            setAvatarProcessingProgress(100);
            setAvatarCreationStep('complete');
            setIsProcessingAvatar(false);
            console.log('Avatar creation completed:', status);
            // Reload avatars to show the new one
            loadUserAvatars();
            
            // Optionally close the avatar drawer after a delay
            setTimeout(() => {
              setIsRightSidebarCollapsed(true);
            }, 2000);
          } else if (status.status === 'failed') {
            setIsProcessingAvatar(false);
            setAvatarCreationStep('prompt');
            Alert.alert('Error', 'Avatar processing failed. Please try again.');
          }
        }
      );
      
    } catch (error) {
      console.error('Avatar processing error:', error);
      setIsProcessingAvatar(false);
      setAvatarCreationStep('prompt');
      
      const errorMessage = error instanceof Error ? error.message : 'Failed to process avatar. Please try again.';
      Alert.alert('Avatar Creation Error', errorMessage);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { paddingTop: insets.top }]}>
      <AvatarCreationFlow />
      
      {/* Photo Upload Screen */}
      <PhotoUploadScreen
        visible={showPhotoUpload}
        onClose={() => setShowPhotoUpload(false)}
        onPhotosUploaded={handlePhotosUploaded}
      />

      <View style={styles.mainContainer}>
        {/* Left Sidebar - Wardrobe */}
        {!isLeftSidebarCollapsed && (
          <View style={styles.leftSidebar}>
            {/* Category Section - Horizontal Scrollable Pills with Back Button */}
            <View style={styles.categorySection}>
              <View style={styles.categoryHeaderRow}>
                <TouchableOpacity
                  style={styles.searchButton}
                  onPress={() => setShowSearchModal(true)}
                >
                  <Search size={20} color="#fff" />
                </TouchableOpacity>
                <ScrollView 
                  horizontal 
                  style={styles.categoryScrollViewCompact}
                  contentContainerStyle={styles.categoryScrollContentCompact}
                  showsHorizontalScrollIndicator={false}
                  pagingEnabled={false}
                >
                  {categories.map((category) => {
                    const IconComponent = category.icon;
                    return (
                      <TouchableOpacity
                        key={category.id}
                        style={[
                          styles.categoryPillCompact,
                          selectedCategory === category.id && styles.selectedCategoryPill,
                        ]}
                        onPress={() => setSelectedCategory(category.id)}
                      >
                        <IconComponent 
                          size={16} 
                          color={selectedCategory === category.id ? '#FFFFFF' : colors.text.secondary} 
                        />
                        <Text style={[
                          styles.categoryPillText,
                          selectedCategory === category.id && styles.selectedCategoryPillText,
                        ]}>
                          {category.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </View>

            {/* Wardrobe Items */}
            <ScrollView style={styles.wardrobeItemsContainer} showsVerticalScrollIndicator={false}>
              <View style={styles.wardrobeGrid}>
                {/* Add Item Card - Always shows as first item */}
                <AddItemCard
                  onItemAdded={handleItemAdded}
                  style={styles.wardrobeItem}
                />

                {filteredItems.length === 0 ? (
                  <View style={styles.emptyWardrobeMessage}>
                    <ShoppingBag size={32} color={colors.text.secondary} />
                    <Text style={styles.emptyWardrobeText}>
                      Add items from search or your photos to get started!
                    </Text>
                  </View>
                ) : (
                  filteredItems.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.wardrobeItem}
                    onPress={() => handleTryOnItem(item)}
                  >
                    <View style={styles.wardrobeItemImageContainer}>
                      {imageLoadingStates[`wardrobe-${item.id}`] && (
                        <View style={styles.imageLoadingOverlay}>
                          <ActivityIndicator size="small" color={colors.primary} />
                        </View>
                      )}
                      <Image
                        source={
                          // Prefer flat lay image if available and processing completed
                          item.flatLayImage && item.flatLayProcessingStatus === 'completed'
                            ? { uri: item.flatLayImage }
                            : item.image
                              ? (typeof item.image === 'string'
                                  ? { uri: item.image }
                                  : item.image)
                              : { uri: 'https://via.placeholder.com/150x200/f0f0f0/999999?text=No+Image' }
                        }
                        style={styles.wardrobeItemImage as ImageStyle}
                        onLoadStart={() => setImageLoadingStates(prev => ({ ...prev, [`wardrobe-${item.id}`]: true }))}
                        onLoad={() => setImageLoadingStates(prev => ({ ...prev, [`wardrobe-${item.id}`]: false }))}
                        onError={(error) => {
                          console.log('❌ Failed to load wardrobe item image:', item.id, error.nativeEvent.error);
                          setImageLoadingStates(prev => ({ ...prev, [`wardrobe-${item.id}`]: false }));
                        }}
                      />
                      {item.isFavorite && (
                        <Heart style={styles.favoriteIcon} size={16} color="#FF3040" fill="#FF3040" />
                      )}
                      {hoveredItem === item.id && (
                        <View style={styles.hoverOverlay}>
                          <Text style={styles.hoverText}>Try On</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.wardrobeItemInfo}>
                      <Text style={styles.wardrobeItemName} numberOfLines={1}>
                        {item.title || item.name}
                      </Text>
                      <Text style={styles.wardrobeItemPrice}>
                        {item.price || 'Price N/A'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  ))
                )}
              </View>
            </ScrollView>
          </View>
        )}

        {/* Main Canvas Area - Full Screen Avatar Display */}
        <View style={styles.mainCanvas}>
          {/* Avatar Canvas - Full Screen */}
          <View style={styles.avatarCanvas}>
            <TouchableOpacity 
              style={styles.avatarContainer}
              onPress={() => {
                setIsLeftSidebarCollapsed(true);
                setIsRightSidebarCollapsed(true);
              }}
              activeOpacity={0.9}
            >
              <Image
                source={
                  avatarSettings.selectedType === 'default'
                    ? (modelOptions.find(model => model.id === avatarSettings.selectedId)?.image || sampleAvatar.image)
                    : (
                        userAvatars.find(avatar => avatar.id === avatarSettings.selectedId)?.avatar_url ||
                        userAvatars.find(avatar => avatar.id === avatarSettings.selectedId)?.original_image_url
                      )
                      ? { uri: userAvatars.find(avatar => avatar.id === avatarSettings.selectedId)?.avatar_url || userAvatars.find(avatar => avatar.id === avatarSettings.selectedId)?.original_image_url }
                      : sampleAvatar.image
                }
                style={styles.avatarImage as ImageStyle}
                resizeMode="contain"
              />
            </TouchableOpacity>

            {/* Floating Control Icons - Top Left and Right - Only show when respective drawers are closed */}
            {isLeftSidebarCollapsed && isRightSidebarCollapsed && (
              <TouchableOpacity 
                style={[styles.floatingIcon, styles.floatingIconLeft]}
                onPress={() => {
                  setIsLeftSidebarCollapsed(false);
                  setIsRightSidebarCollapsed(true); // Close right drawer when opening left
                }}
              >
                <Shirt size={24} color={colors.text.primary} />
              </TouchableOpacity>
            )}

            {isRightSidebarCollapsed && isLeftSidebarCollapsed && (
              <TouchableOpacity 
                style={[styles.floatingIcon, styles.floatingIconRight]}
                onPress={() => {
                  setIsRightSidebarCollapsed(false);
                  setIsLeftSidebarCollapsed(true); // Close left drawer when opening right
                }}
              >
                                  <User size={24} color={colors.text.primary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Individual Square Floating Cards for Selected Items - Hide when avatar drawer is open */}
          {isRightSidebarCollapsed && (
            <View style={styles.selectedItemsContainer}>
              {Object.entries(currentOutfit).map(([category, item], index) => (
                (Array.isArray(item) ? item.length > 0 : item !== null) && (
                  <View 
                    key={category} 
                    style={[
                      styles.squareFloatingCard,
                      {
                        transform: [
                          { rotate: `${-3 + (index % 3) * 2}deg` },
                          { translateY: 5 + (index % 2) * 3 }
                        ]
                      }
                    ]}
                  >
                    <Image 
                      source={
                        Array.isArray(item)
                          ? (typeof item[0]?.image === 'string' ? { uri: item[0].image } : item[0]?.image)
                          : (typeof item.image === 'string' ? { uri: item.image } : item.image)
                      }
                      style={styles.squareItemImage as ImageStyle}
                    />
                    <TouchableOpacity 
                      style={styles.removeItemButtonSquare}
                      onPress={() => handleRemoveItem(category)}
                    >
                      <X size={14} color="#fff" />
                    </TouchableOpacity>
                    <View style={styles.categoryLabelContainer}>
                      <Text style={styles.categoryLabel}>{category}</Text>
                    </View>
                  </View>
                )
              ))}
            </View>
          )}

          {/* Floating Try-On Action Button with Item Count - Show when clothes selected and not processing */}
          {hasClothesForTryOn && !isProcessingTryOn && (
            <TouchableOpacity
              style={styles.floatingTryOnButton}
              onPress={handleVirtualTryOn}
              activeOpacity={0.8}
            >
              <View style={styles.tryOnButtonGlow} />
              <PlayCircle size={24} color="#fff" />
              <View style={styles.tryOnButtonContent}>
                <Text style={styles.floatingTryOnButtonText}>Try On</Text>
              </View>
            </TouchableOpacity>
          )}

          {/* Small Floating "View Progress" Button - Show when processing is minimized */}
          {isLoadingModalMinimized && contextIsProcessing && (
            <TouchableOpacity
              style={styles.viewProgressButton}
              onPress={() => {
                console.log('👁️ User wants to view progress again');
                setShowTryOnLoadingModal(true);
                setIsLoadingModalMinimized(false);
              }}
              activeOpacity={0.8}
            >
              <View style={styles.viewProgressButtonContent}>
                <Text style={styles.viewProgressButtonText}>View Progress</Text>
              </View>
            </TouchableOpacity>
          )}
        </View>

        {/* Right Sidebar - Avatar Settings */}
        {!isRightSidebarCollapsed && (
          <View style={styles.rightSidebar}>
            <View style={styles.sidebarHeader}>
              <Text style={styles.sidebarTitle}>Avatar Settings</Text>
              <TouchableOpacity 
                style={styles.collapseButton} 
                onPress={() => setIsRightSidebarCollapsed(true)}
              >
                <ChevronRight size={20} color={colors.text.secondary} />
              </TouchableOpacity>
            </View>

            {/* Avatar Controls */}
            <ScrollView style={styles.avatarControlsContainer} showsVerticalScrollIndicator={false}>
              
              {/* Avatar Selection */}
              <View style={styles.controlSection}>
                <Text style={styles.controlSectionTitle}>Personal Avatar</Text>
                <ScrollView 
                  horizontal 
                  showsHorizontalScrollIndicator={false}
                  style={styles.horizontalScrollContainer}
                  contentContainerStyle={styles.horizontalScrollContent}
                >
                  {/* Add/Create Avatar */}
                  <TouchableOpacity 
                    style={styles.avatarOptionContainer}
                    onPress={() => setShowPhotoUpload(true)}
                    disabled={isProcessingAvatar}
                  >
                    <View style={styles.addAvatarBox}>
                      <Camera size={24} color={colors.text.secondary} />
                      <Text style={styles.addAvatarText}>Add</Text>
                    </View>
                  </TouchableOpacity>
                  
                  {/* Processing Avatar - Show when creating new avatar */}
                  {isProcessingAvatar && (
                    <View style={[styles.avatarOptionContainer, styles.processingAvatarContainer]}>
                      <View style={styles.processingAvatarBox}>
                        <LottieLoader 
                          size={50}
                          text={`${avatarProcessingProgress}%`}
                          progress={avatarProcessingProgress / 100}
                        />
                      </View>
                    </View>
                  )}
                  
                  {/* User's Created Avatars */}
                  {userAvatars.map((avatar, index) => (
                    <TouchableOpacity 
                      key={avatar.id}
                      style={[
                        styles.avatarOptionContainer, 
                        avatarSettings.selectedType === 'user' && avatarSettings.selectedId === avatar.id && styles.selectedAvatarContainer
                      ]}
                      onPress={() => {
                        setAvatarSettings({ selectedId: avatar.id, selectedType: 'user' });
                        console.log('Selected user avatar:', avatar.id);
                      }}
                    >
                      <Image
                        source={{ uri: avatar.avatar_url || avatar.original_image_url }}
                        style={styles.avatarOptionImage as ImageStyle}
                        resizeMode="contain"
                      />
                      {avatarSettings.selectedType === 'user' && avatarSettings.selectedId === avatar.id && (
                        <View style={styles.primaryAvatarBadge}>
                          <Text style={styles.primaryAvatarBadgeText}>Selected</Text>
                        </View>
                      )}
                      {defaultAvatarType === 'user' && defaultModelId === avatar.id && (
                        <TouchableOpacity 
                          style={styles.defaultStarBadge}
                          onPress={() => {
                            console.log('Default personal avatar:', avatar.id);
                          }}
                        >
                          <Star size={12} color="#FFD700" fill="#FFD700" />
                        </TouchableOpacity>
                      )}
                      {!(defaultAvatarType === 'user' && defaultModelId === avatar.id) && (
                        <TouchableOpacity 
                          style={styles.setDefaultButton}
                          onPress={() => {
                            setDefaultModelId(avatar.id);
                            setDefaultAvatarType('user');
                            console.log('Set as default personal avatar:', avatar.id);
                          }}
                        >
                          <Star size={12} color="#ccc" />
                        </TouchableOpacity>
                      )}
                    </TouchableOpacity>
                  ))}
                  
                  {/* Show current sample avatar if no user avatars exist */}
                  {userAvatars.length === 0 && (
                    <TouchableOpacity style={[styles.avatarOptionContainer, styles.selectedAvatarContainer]}>
                      <Image
                        source={{ uri: sampleAvatar.image }}
                        style={styles.avatarOptionImage as ImageStyle}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  )}
                  
                  {/* Placeholder for additional avatars */}
                  <TouchableOpacity style={styles.avatarOptionContainer}>
                    <View style={styles.placeholderAvatarBox}>
                      <User size={20} color={colors.text.secondary} />
                    </View>
                  </TouchableOpacity>
                </ScrollView>
              </View>


              {/* Models Controls */}
              <View style={styles.controlSection}>
                <Text style={styles.controlSectionTitle}>Models</Text>
                <ScrollView 
                  horizontal 
                  showsHorizontalScrollIndicator={false}
                  style={styles.horizontalScrollContainer}
                  contentContainerStyle={styles.horizontalScrollContent}
                >
                  {modelOptions.map((model) => (
                    <TouchableOpacity
                      key={model.id}
                      style={[
                        styles.modelOptionContainer,
                        avatarSettings.selectedType === 'default' && avatarSettings.selectedId === model.id && styles.selectedModelContainer
                      ]}
                      onPress={() => setAvatarSettings({ selectedId: model.id, selectedType: 'default' })}
                    >
                      <View style={[
                        styles.modelImageContainer,
                        avatarSettings.selectedType === 'default' && avatarSettings.selectedId === model.id && styles.selectedModelImageContainer
                      ]}>
                        {imageLoadingStates[`model-${model.id}`] && (
                          <View style={styles.imageLoadingOverlay}>
                            <ActivityIndicator size="small" color={colors.primary} />
                          </View>
                        )}
                        <Image
                          source={model.image}
                          style={styles.modelImage as ImageStyle}
                          resizeMode="contain"
                          onLoadStart={() => setImageLoadingStates(prev => ({ ...prev, [`model-${model.id}`]: true }))}
                          onLoad={() => setImageLoadingStates(prev => ({ ...prev, [`model-${model.id}`]: false }))}
                          onError={() => setImageLoadingStates(prev => ({ ...prev, [`model-${model.id}`]: false }))}
                        />
                        {avatarSettings.selectedType === 'default' && avatarSettings.selectedId === model.id && (
                          <View style={styles.modelSelectionBadge}>
                            <Text style={styles.modelSelectionBadgeText}>Selected</Text>
                          </View>
                        )}
                        {defaultAvatarType === 'default' && defaultModelId === model.id && (
                          <TouchableOpacity 
                            style={styles.defaultStarBadge}
                            onPress={() => {
                              // Toggle default - if already default, don't remove (always have a default)
                              console.log('Default model:', model.name);
                            }}
                          >
                            <Star size={12} color="#FFD700" fill="#FFD700" />
                          </TouchableOpacity>
                        )}
                        {!(defaultAvatarType === 'default' && defaultModelId === model.id) && (
                          <TouchableOpacity 
                            style={styles.setDefaultButton}
                            onPress={() => {
                              setDefaultModelId(model.id);
                              setDefaultAvatarType('default');
                              console.log('Set as default:', model.name);
                            }}
                          >
                            <Star size={12} color="#ccc" />
                          </TouchableOpacity>
                        )}
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            </ScrollView>
          </View>
        )}
      </View>

      {/* Virtual Try-On Processing Overlay - Clean Centered Animation */}
      {showTryOnLoadingModal && (
        <Modal visible={showTryOnLoadingModal} transparent animationType="fade">
          <View style={styles.processingOverlayClean}>
            <LottieLoader
              size={120}
              text="Processing your virtual try-on..."
              showProgress={false}
            />
            {/* X Button at top right */}
            <TouchableOpacity
              style={styles.closeButton}
              onPress={() => {
                console.log('📱 User minimized loading modal - processing continues in background');
                setShowTryOnLoadingModal(false);
                setIsLoadingModalMinimized(true);
                // Keep isProcessingTryOn true so try-on button stays hidden
                // Keep contextIsProcessing true so polling continues
                console.log('🔄 Background processing continues. Small button will show to restore modal.');
              }}
            >
              <Text style={styles.closeButtonText}>×</Text>
            </TouchableOpacity>
          </View>
        </Modal>
      )}

      {/* Try-On Results Modal - Using dedicated component */}
      <TryOnResultModal
        visible={!!tryOnResults}
        onClose={(action = 'dismiss') => {
          console.log('🚪 Closing try-on result modal with action:', action);

          // Cancel any pending operations to prevent race conditions
          isOperationCancelledRef.current = true;

          // Clear all timeouts
          if (initialTimeoutRef.current) {
            clearTimeout(initialTimeoutRef.current);
            initialTimeoutRef.current = null;
          }
          if (pollTimeoutRef.current) {
            clearTimeout(pollTimeoutRef.current);
            pollTimeoutRef.current = null;
          }

          // Handle different close actions
          if (action === 'dismiss' && tryOnResults) {
            console.log('📝 User dismissed result:', tryOnResults.id);
            // Note: Dismiss action is handled in UI only - no database tracking needed
          }

          // Reset UI states
          setTryOnResults(null);
          setTryOnStep('idle');
          setIsProcessingTryOn(false);
          setContextIsProcessing(false);
          setShowTryOnLoadingModal(false);
          setIsLoadingModalMinimized(false);

          console.log('🔄 Post-modal state:', {
            isProcessingTryOn: false,
            contextIsProcessing: false,
            hasClothesForTryOn,
            tryOnResults: null,
            operationCancelled: isOperationCancelledRef.current
          });

          // Reset cancellation flag for next operation
          setTimeout(() => {
            isOperationCancelledRef.current = false;
            processedResultsRef.current.clear();
            console.log('🎯 Ready for next try-on operation');
          }, 100);
        }}
        tryOnResult={tryOnResults}
        onSave={() => {
          // Handle saving the result
          console.log('💾 Save try-on result:', tryOnResults?.id);
          Alert.alert('Saved!', 'Your try-on result has been saved to your wardrobe.');
        }}
        onShopLook={() => {
          // Handle shopping this look
          console.log('🛍️ Shop this look:', tryOnResults?.clothing_item_data);
          Alert.alert('Shop Look', 'Redirecting to shopping options...');
        }}
        onVideoGenerated={() => {
          // Refresh data when video is generated
          console.log('🎥 Video generated for result:', tryOnResults?.id);
        }}
      />

      {/* Search Modal */}
      <Modal
        visible={showSearchModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowSearchModal(false)}
      >
        <SearchScreen
          onClose={() => {
            setShowSearchModal(false);
            // Refresh wardrobe items to show newly added items
            loadWardrobeItems();
          }}
        />
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  
  mainContainer: {
    flex: 1,
    flexDirection: 'row',
  },
  
  leftSidebar: {
    width: 300,
    backgroundColor: colors.background.main,
    borderRightWidth: 1,
    borderRightColor: colors.border.light,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
  },
  
  rightSidebar: {
    width: 300,
    backgroundColor: colors.background.main,
    borderLeftWidth: 1,
    borderLeftColor: colors.border.light,
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
  },
  
  sidebarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.light,
  },
  
  sidebarTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
  },
  
  collapseButton: {
    padding: 8,
  },

  // Category Section - Horizontal Pills
  categorySection: {
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.light,
  },
  
  categoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  
  backButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: '#F3F3F3',
  },

  searchButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  
  categoryScrollView: {
    flex: 1,
    flexGrow: 0,
  },
  
  categoryScrollViewCompact: {
    flex: 1,
    maxWidth: 250, // Limits visible area to show ~2 pills
  },
  
  categoryScrollContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  
  categoryScrollContentCompact: {
    gap: 8,
    paddingRight: 16, // Extra padding for scroll area
  },
  
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 25,
    backgroundColor: '#F3F3F3',
    borderWidth: 1,
    borderColor: 'transparent',
    minWidth: 80,
  },
  
  categoryPillCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 25,
    backgroundColor: '#F3F3F3',
    borderWidth: 1,
    borderColor: 'transparent',
    minWidth: 100,
    maxWidth: 120,
  },
  
  selectedCategoryPill: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  
  categoryPillText: {
    marginLeft: 6,
    fontSize: 13,
    fontWeight: '500',
    color: colors.text.secondary,
  },
  
  selectedCategoryPillText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },

  // Wardrobe Items
  wardrobeItemsContainer: {
    flex: 1,
    padding: 16,
  },
  
  wardrobeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  
  wardrobeItem: {
    width: '48%',
    marginBottom: 16,
    backgroundColor: colors.background.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.light,
    overflow: 'hidden',
  },
  
  wardrobeItemImageContainer: {
    position: 'relative',
    aspectRatio: 1,
  },
  
  wardrobeItemImage: {
    width: '100%',
    height: '100%',
  } as ImageStyle,
  
  favoriteIcon: {
    position: 'absolute',
    top: 8,
    right: 8,
  },
  
  hoverOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  hoverText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '500',
  },
  
  wardrobeItemInfo: {
    padding: 8,
  },
  
  wardrobeItemName: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text.primary,
    marginBottom: 2,
  },
  
  wardrobeItemPrice: {
    fontSize: 10,
    color: colors.textSecondary,
  },

  // Main Canvas
  mainCanvas: {
    flex: 1,
    backgroundColor: '#f5f5f5', // Light neutral background like your image
  },
  
  avatarCanvas: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  
  avatarContainer: {
    width: '100%',
    height: '100%',
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingTop: -50, // Move avatar position higher
  },
  
  avatarImage: {
    width: '90%',
    height: '85%',
    borderRadius: 60, // Very dramatic rounded corners - almost pill-shaped
  } as ImageStyle,
  
  // Floating Control Icons
  floatingIcon: {
    position: 'absolute',
    top: -35, // Move buttons to align with title
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
    zIndex: 10,
  },
  
  floatingIconLeft: {
    left: 15, // Move wider apart from center
  },
  
  floatingIconRight: {
    right: 15, // Move wider apart from center
  },
  
  avatarInfoOverlay: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    right: 16,
    borderRadius: 12,
    overflow: 'hidden',
  },
  
  avatarInfoContainer: {
    padding: 12,
  },
  
  avatarName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 2,
  },
  
  avatarDetails: {
    fontSize: 12,
    color: colors.textSecondary,
  },

  // Selected Items Container - Square Floating Cards (Horizontal Stack)
  selectedItemsContainer: {
    position: 'absolute',
    bottom: 80,
    left: 20,
    right: 100,
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    gap: 12,
  },
  
  squareFloatingCard: {
    width: 80,
    height: 80,
    backgroundColor: colors.background.main,
    borderRadius: 12,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: -2, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 8,
  },
  
  squareItemImage: {
    width: '100%',
    height: '70%',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    resizeMode: 'cover',
  } as ImageStyle,
  
  removeItemButtonSquare: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    backgroundColor: 'rgba(239, 68, 68, 0.9)',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  
  categoryLabelContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '30%',
    backgroundColor: colors.background.main,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border.light,
  },
  
  categoryLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.primary,
    textTransform: 'capitalize',
  },

  // Floating Card
  floatingCard: {
    position: 'absolute',
    bottom: 20,
    left: 20,
    right: 20,
    backgroundColor: colors.background.card,
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 12,
  },
  
  floatingCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  
  floatingCardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
  },
  
  selectedItemsList: {
    flexDirection: 'row',
    gap: 12,
  },
  
  selectedItemCard: {
    width: 80,
    alignItems: 'center',
  },
  
  selectedItemImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
    marginBottom: 4,
  },
  
  removeItemButton: {
    position: 'absolute',
    top: -4,
    right: 6,
    width: 20,
    height: 20,
    backgroundColor: 'rgba(239, 68, 68, 0.9)',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  selectedItemName: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 2,
  },
  
  selectedItemPrice: {
    fontSize: 9,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  
  tryOnButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.primary,
    padding: 12,
    borderRadius: 12,
    marginTop: 12,
    position: 'relative',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 8,
  },

  tryOnButtonGlow: {
    position: 'absolute',
    top: -4,
    left: -4,
    right: -4,
    bottom: -4,
    backgroundColor: colors.primary,
    borderRadius: 16,
    opacity: 0.3,
    zIndex: -1,
  },
  
  tryOnButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },

  // Current Outfit Section
  currentOutfitContainer: {
    flex: 1,
    padding: 16,
  },
  
  outfitItemsList: {
    gap: 12,
  },
  
  outfitItemSlot: {
    borderWidth: 1,
    borderColor: colors.border.light,
    borderRadius: 12,
    padding: 12,
  },
  
  outfitItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  
  outfitCategoryTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text.primary,
    textTransform: 'capitalize',
  },
  
  outfitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  
  outfitItemImage: {
    width: 48,
    height: 48,
    borderRadius: 8,
  },
  
  outfitItemInfo: {
    flex: 1,
  },
  
  outfitItemName: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text.primary,
    marginBottom: 2,
  },
  
  outfitItemPrice: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  
  emptyOutfitSlot: {
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background.off,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.border.light,
    borderStyle: 'dashed',
  },
  
  emptySlotText: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  
  totalPriceContainer: {
    backgroundColor: colors.background.off,
    borderRadius: 12,
    padding: 12,
    marginTop: 16,
  },
  
  totalPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  
  totalPriceLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text.primary,
  },
  
  totalPriceValue: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
  },

  // Action Buttons
  actionButtonsContainer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border.light,
    gap: 12,
  },
  
  primaryActionButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.primary,
    padding: 14,
    borderRadius: 12,
  },
  
  primaryActionButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  
  secondaryActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  
  secondaryActionButton: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border.light,
    padding: 12,
    borderRadius: 12,
  },
  
  secondaryActionButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 6,
  },
  
  shopButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border.light,
    padding: 14,
    borderRadius: 12,
  },
  
  shopButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 8,
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  
  avatarPromptContainer: {
    backgroundColor: colors.background.card,
    borderRadius: 20,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  
  avatarPromptTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 8,
  },
  
  avatarPromptText: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  
  avatarPromptButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  
  avatarPromptButton: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
  },
  
  avatarPromptButtonPrimary: {
    backgroundColor: colors.primary,
  },
  
  avatarPromptButtonSecondary: {
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  
  avatarPromptButtonTextPrimary: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  
  avatarPromptButtonTextSecondary: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },

  // Avatar Controls Styles
  avatarControlsContainer: {
    flex: 1,
    padding: 16,
  },
  
  controlSection: {
    marginBottom: 24,
  },
  
  controlSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 12,
  },
  
  controlButtons: {
    gap: 8,
  },
  
  controlButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.light,
    backgroundColor: colors.background.main,
  },
  
  controlButtonText: {
    fontSize: 14,
    color: colors.text.primary,
    marginLeft: 8,
    fontWeight: '500',
  },

  // Page Title Overlay Styles
  titleOverlay: {
    position: 'absolute',
    top: -40,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 5,
  },
  
  pageTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
  },

  // Processing Styles
  processingContainer: {
    padding: 20,
  },
  
  processingSpinner: {
    marginBottom: 16,
  },

  progressContainer: {
    width: '100%',
    marginBottom: 16,
    alignItems: 'center',
  },

  progressBarBackground: {
    width: '100%',
    height: 8,
    backgroundColor: colors.background.off,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },

  progressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 4,
  },

  progressText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },

  stepIndicator: {
    fontSize: 12,
    color: colors.text.secondary,
    textAlign: 'center',
    marginTop: 8,
    fontStyle: 'italic',
  },
  
  processingTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 8,
  },
  
  processingText: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  
  
  processingPreview: {
    width: '100%',
    height: 200,
    borderRadius: 8,
    marginBottom: 16,
  } as ImageStyle,
  
  successIcon: {
    alignItems: 'center',
    marginBottom: 16,
  },
  
  avatarPromptButtonOutline: {
    borderWidth: 1,
    borderColor: colors.primary,
  },
  
  avatarPromptButtonTextOutline: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },

  floatingCloseButton: {
    position: 'absolute',
    top: -12,
    right: -12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 8,
    zIndex: 10,
  },

  photoOptionsContainer: {
    flexDirection: 'row',
    gap: 12,
  },

  photoOptionCard: {
    flex: 1,
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    minHeight: 120,
  },

  cameraCard: {
    backgroundColor: colors.primary,
  },

  galleryCard: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: colors.primary,
  },

  photoOptionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },

  galleryIcon: {
    backgroundColor: colors.primary,
  },

  photoOptionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4,
  },

  galleryTitle: {
    color: colors.primary,
  },

  photoOptionSubtitle: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.8)',
  },

  gallerySubtitle: {
    color: colors.textSecondary,
  },

  // Pose Grid Styles
  poseGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  
  poseButton: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: colors.background.off,
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  
  selectedPoseButton: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  
  poseEmoji: {
    fontSize: 24,
    marginBottom: 4,
  },
  
  poseButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text.secondary,
    textAlign: 'center',
  },
  
  selectedPoseText: {
    color: '#fff',
  },

  // Selected Control Button Styles
  selectedControlButton: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  
  selectedControlButtonText: {
    color: '#fff',
  },

  // Floating Try-On Button - Centered
  floatingTryOnButton: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -75 }, { translateY: -25 }], // Approximate centering adjustment
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderRadius: 25,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
    zIndex: 100,
  },
  
  tryOnButtonContent: {
    alignItems: 'center',
    marginLeft: 8,
  },

  floatingTryOnButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },

  itemCountText: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },

  // Small View Progress Button - Bottom Right
  viewProgressButton: {
    position: 'absolute',
    bottom: 120,
    right: 20,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5,
    zIndex: 90,
  },

  viewProgressButtonContent: {
    alignItems: 'center',
  },

  viewProgressButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },

  // Processing Overlay Styles
  processingOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  
  // Clean Processing Overlay - Just the animation centered
  processingOverlayClean: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Close button for loading overlay
  loadingCloseButton: {
    position: 'absolute',
    top: 60,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  
  processingCard: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    minWidth: 280,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 15,
  },
  
  processingItemsContainer: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
  },
  
  processingItem: {
    alignItems: 'center',
  },
  
  processingItemImage: {
    width: 40,
    height: 40,
    borderRadius: 8,
  },


  // New Horizontal Scrolling Styles
  horizontalScrollContainer: {
    marginTop: 8,
  },
  
  horizontalScrollContent: {
    paddingHorizontal: 8,
    gap: 12,
  },

  // Avatar Option Styles
  avatarOptionContainer: {
    width: 120,
    height: 140,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border.light,
    overflow: 'hidden',
  },
  
  selectedAvatarContainer: {
    borderColor: colors.primary,
    borderWidth: 3,
  },
  
  avatarOptionImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  } as ImageStyle,
  
  addAvatarBox: {
    flex: 1,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  
  addAvatarText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.text.secondary,
  },
  
  placeholderAvatarBox: {
    flex: 1,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
  },

  primaryAvatarBadge: {
    position: 'absolute',
    bottom: 2,
    left: 2,
    right: 2,
    backgroundColor: colors.primary,
    borderRadius: 4,
    paddingVertical: 1,
    paddingHorizontal: 4,
  },

  primaryAvatarBadgeText: {
    fontSize: 8,
    color: '#fff',
    fontWeight: '600',
    textAlign: 'center',
  },

  // Pose Option Styles
  poseOptionContainer: {
    width: 120,
    height: 140,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border.light,
    overflow: 'hidden',
    alignItems: 'center',
  },
  
  selectedPoseContainer: {
    borderColor: colors.primary,
    borderWidth: 3,
  },
  
  poseOptionImage: {
    width: '100%',
    height: 60,
  },
  
  poseIconContainer: {
    flex: 1,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    height: 60,
  },
  
  poseOptionText: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.text.secondary,
    textAlign: 'center',
    paddingVertical: 4,
    backgroundColor: '#fff',
    width: '100%',
  },

  // Background Option Styles
  backgroundOptionContainer: {
    width: 120,
    height: 140,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border.light,
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  selectedBackgroundContainer: {
    borderColor: colors.primary,
    borderWidth: 3,
  },
  
  backgroundIconContainer: {
    width: 50,
    height: 50,
    borderRadius: 8,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  
  selectedBackgroundIcon: {
    backgroundColor: colors.primary,
  },
  
  backgroundOptionText: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.text.secondary,
    textAlign: 'center',
  },
  
  selectedBackgroundText: {
    color: colors.primary,
  },

  // Model Option Styles
  modelOptionContainer: {
    width: 120,
    height: 140,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border.light,
    overflow: 'hidden',
    alignItems: 'center',
  },
  
  selectedModelContainer: {
    borderColor: colors.primary,
    borderWidth: 3,
  },
  
  modelImageContainer: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  
  selectedModelImageContainer: {
    // Additional styling for selected state if needed
  },
  
  modelImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  } as ImageStyle,
  
  modelOptionText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.text.secondary,
    textAlign: 'center',
    paddingVertical: 6,
    width: '100%',
  },
  
  selectedModelText: {
    color: colors.primary,
  },

  modelInfoContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingVertical: 2,
    paddingHorizontal: 4,
  },

  modelDescriptionText: {
    fontSize: 8,
    color: colors.text.secondary,
    textAlign: 'center',
  },

  selectedModelDescriptionText: {
    color: colors.primary,
  },

  // Processing Avatar Styles
  processingAvatarContainer: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  
  processingAvatarBox: {
    flex: 1,
    backgroundColor: `${colors.primary}10`,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  
  processingAvatarText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.primary,
  },
  
  // Final unified progress styles
  progressBarFinal: {
    width: '80%',
    height: 4,
    backgroundColor: colors.border.light,
    borderRadius: 2,
    overflow: 'hidden',
  },
  
  progressFillFinal: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 2,
  },
  
  progressTextFinal: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.primary,
  },

  // Model Selection Badge
  modelSelectionBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: colors.primary,
    borderRadius: 6,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },

  modelSelectionBadgeText: {
    fontSize: 8,
    color: '#fff',
    fontWeight: '600',
    textAlign: 'center',
  },

  // Default Model Star Badges
  defaultStarBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 10,
    padding: 3,
  },

  setDefaultButton: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    borderRadius: 10,
    padding: 3,
  },

  // Image Loading Overlay
  imageLoadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },

  // Empty Wardrobe State
  emptyWardrobeContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    minHeight: 200,
  },

  emptyWardrobeTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginTop: 12,
    marginBottom: 8,
    textAlign: 'center',
  },

  emptyWardrobeText: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 20,
  },

  emptyWardrobeMessage: {
    width: '48%',
    aspectRatio: 0.75,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },

  // Close button for loading modal
  closeButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 50 : 30,
    right: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 20,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },

  closeButtonText: {
    fontSize: 24,
    fontWeight: '300',
    color: 'white',
  },
});