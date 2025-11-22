import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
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
  ImageSourcePropType,
  Platform,
  RefreshControl,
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
  Trash2,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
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
import { TryOnResult, TryOnVariation, virtualTryOnService } from '../../services/virtualTryOnService';
import { BackgroundTryOnService } from '../../services/backgroundTryOnService';
import { PhotoUploadScreen } from '../tryOn/PhotoUploadScreen';
import LottieLoader from '../common/LottieLoader';
// NEW: Gemini variation components
import PoseSelector from '../tryOn/PoseSelector';
import SceneSelector from '../tryOn/SceneSelector';
import ColorPicker, { COLOR_SWATCHES, type LayerInfo } from '../tryOn/ColorPicker';
// Removed DEFAULT_MODELS import to fix errors

const { width, height } = Dimensions.get('window');

// Use fashionItemService to load real database items
// Note: wardrobeItems state moved inside component

// Sample current outfit state
const initialOutfitState = {
  tops: null,
  bottoms: null,
  dress: null,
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

// Model options with all 8 default models from defaultModels.ts
const modelOptions = [
  {
    id: 'default-briana',
    name: 'Briana',
    type: 'default' as const,
    description: 'Tailored for petite frames and smaller sizes',
    image: require('../../../assets/new default models/Briana.png')
  },
  {
    id: 'default-gabriella', 
    name: 'Gabriella',
    type: 'default' as const,
    description: 'Balanced proportions for everyday styling',
    image: require('../../../assets/new default models/Gabriella.png')
  },
  {
    id: 'default-ocean',
    name: 'Ocean',
    type: 'default' as const,
    description: 'Ideal for athletic silhouettes and activewear',
    image: require('../../../assets/new default models/Ocean.png')
  },
  {
    id: 'default-sabrina',
    name: 'Sabrina',
    type: 'default' as const,
    description: 'Designed for curvy shapes and plus sizing',
    image: require('../../../assets/new default models/Sabrina.png')
  },
  {
    id: 'default-carl',
    name: 'Carl', 
    type: 'default' as const,
    description: 'Slim menswear fits and tailored looks',
    image: require('../../../assets/new default models/Carl.png')
  },
  {
    id: 'default-george',
    name: 'George',
    type: 'default' as const,
    description: 'Classic menswear proportions for everyday outfits',
    image: require('../../../assets/new default models/George.png')
  },
  {
    id: 'default-jamie',
    name: 'Jamie',
    type: 'default' as const,
    description: 'Athletic menswear and performance wear styling',
    image: require('../../../assets/new default models/Jamie.png')
  },
  {
    id: 'default-mathew',
    name: 'Mathew',
    type: 'default' as const,
    description: 'Extended sizing with broad shoulder fit',
    image: require('../../../assets/new default models/Mathew.png')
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
  const [refreshingWardrobe, setRefreshingWardrobe] = useState(false);
  const [isRightSidebarCollapsed, setIsRightSidebarCollapsed] = useState(true); // Closed by default to show try-on screen
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [currentOutfit, setCurrentOutfit] = useState(initialOutfitState); // DEPRECATED: Use committedOutfit + pendingItem

  // NEW: Sequential try-on state model (Staging vs Committed)
  const [committedOutfit, setCommittedOutfit] = useState(initialOutfitState); // Items already tried on (on canvas)
  const [pendingItem, setPendingItem] = useState<{
    category: string;
    item: any;
    needsTryOn: boolean; // false if re-adding committed item for color change only
  } | null>(null); // Single item in floating wardrobe (staging area)
  const [showTryOnButton, setShowTryOnButton] = useState(false); // Explicit Try-On button visibility control
  const [selectedColorForExpansion, setSelectedColorForExpansion] = useState<string | null>(null); // Color picker cascade state

  const [avatarSettings, setAvatarSettings] = useState({
    selectedId: 'default-george', // ID of selected model or avatar - default to balanced menswear model
    selectedType: 'default' // 'default' for model options, 'user' for user avatars
  });
  const [defaultModelId, setDefaultModelId] = useState('default-george'); // Store user's preferred default model
  const [userAvatars, setUserAvatars] = useState<any[]>([]); // Store user's created avatars - moved up to fix undefined error

  // Operation timeout refs to prevent race conditions
  const initialTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [defaultAvatarType, setDefaultAvatarType] = useState<'default' | 'user'>('default'); // Track whether default is a model or user avatar
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [showAvatarPrompt, setShowAvatarPrompt] = useState(false);
  const [showPhotoUpload, setShowPhotoUpload] = useState(false);
  const [showOutfitFloatingCard, setShowOutfitFloatingCard] = useState(false);
  const [avatarCreationStep, setAvatarCreationStep] = useState<'prompt' | 'capture' | 'processing' | 'complete'>('prompt');
  const [canvasTryOnResult, setCanvasTryOnResult] = useState<TryOnResult | null>(null);

  // NEW: Gemini variation controls
  const [currentPose, setCurrentPose] = useState("Standing, hands on hips");
  const [currentScene, setCurrentScene] = useState("Neutral Studio");
  const [currentColor, setCurrentColor] = useState("#FFFFFF");
  const [isGeneratingVariation, setIsGeneratingVariation] = useState(false);
  const [variationStatus, setVariationStatus] = useState<string | null>(null);

  // View All Avatars Modal State
  const [showAllAvatarsModal, setShowAllAvatarsModal] = useState(false);
  const [allUserAvatars, setAllUserAvatars] = useState<any[]>([]);
  const [isLoadingAllAvatars, setIsLoadingAllAvatars] = useState(false);

  // When selectedType is 'default', check both database (allUserAvatars) and hardcoded (modelOptions)
  const selectedDefaultFromDB =
    avatarSettings.selectedType === 'default'
      ? allUserAvatars.find(avatar => avatar.id === avatarSettings.selectedId)
      : undefined;
  const selectedModelOption =
    avatarSettings.selectedType === 'default'
      ? modelOptions.find(model => model.id === avatarSettings.selectedId)
      : undefined;
  const selectedUserAvatar =
    avatarSettings.selectedType === 'user'
      ? userAvatars.find(avatar => avatar.id === avatarSettings.selectedId)
      : undefined;
  const selectedUserAvatarUri = selectedUserAvatar?.avatar_url || selectedUserAvatar?.original_image_url || null;

  // For default avatars: first check DB, then fall back to hardcoded models
  const selectedDefaultAvatarUri = selectedDefaultFromDB?.avatar_url || selectedDefaultFromDB?.original_image_url || null;
  const avatarSource =
    avatarSettings.selectedType === 'default'
      ? (selectedDefaultAvatarUri
          ? { uri: selectedDefaultAvatarUri }  // Database default model
          : selectedModelOption?.image)        // Hardcoded default model
      : selectedUserAvatarUri
        ? { uri: selectedUserAvatarUri }
        : undefined;
  const displayedAvatarSource: ImageSourcePropType | undefined =
    canvasTryOnResult?.result_image_url
      ? { uri: canvasTryOnResult.result_image_url }
      : avatarSource;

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
      return 'dress';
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

  // NEW: Helper functions for sequential try-on system
  const getCategoryDisplayName = (category: string): string => {
    const names: Record<string, string> = {
      tops: 'Top',
      bottoms: 'Bottom',
      dress: 'Dress',
      outerwear: 'Outerwear',
      shoes: 'Shoes',
      accessories: 'Accessories'
    };
    return names[category] || category;
  };

  const getCategoryIcon = (category: string): string => {
    const icons: Record<string, string> = {
      tops: '👕',
      bottoms: '👖',
      dress: '👗',
      outerwear: '🧥',
      shoes: '👟',
      accessories: '👜'
    };
    return icons[category] || '📦';
  };

  const getColorName = (hex: string): string => {
    const colorInfo = COLOR_SWATCHES.find(c => c.hex === hex);
    return colorInfo?.name || hex;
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
      const formattedItems = items.map(item => {
        const preferredImage = item.flat_lay_url || item.image_url;
        const categoryFromDb = mapCategoryTypeToTryOnCategory(item.category_type);
        const resolvedCategory = categoryFromDb || inferCategoryFromName(item.name);

        if (item.category_type) {
          console.log('📂 Resolved wardrobe category', {
            itemId: item.id,
            itemName: item.name,
            databaseCategory: item.category_type,
            resolvedCategory,
            categorySource: categoryFromDb ? 'database' : 'fallback'
          });
        }

        return {
          id: item.id,
          title: item.name,
          name: item.name,
          image: preferredImage,
          imageUrl: preferredImage,
          originalImage: item.image_url,
          flatLayUrl: item.flat_lay_url,
          flatLayStatus: item.flat_lay_processing_status,
          price: item.price ? `$${item.price.toFixed(2)}` : '$0.00', // Ensure price format
          brand: item.brand || 'Unknown Brand',
          category: resolvedCategory,
          categoryType: resolvedCategory,
          wardrobeCategoryType: item.category_type
        };
      });

      setWardrobeItems(formattedItems);
    } catch (error) {
      console.error('Failed to load wardrobe items from Supabase:', error);
      setWardrobeItems([]); // Fallback to empty array
    }
  };

  // Pull-to-refresh handler for wardrobe
  const onRefreshWardrobe = async () => {
    setRefreshingWardrobe(true);
    try {
      await loadWardrobeItems();
      console.log('✅ Wardrobe items refreshed via pull-to-refresh');
    } catch (error) {
      console.error('❌ Error refreshing wardrobe:', error);
    } finally {
      setRefreshingWardrobe(false);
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
  const [imageLoadingStates, setImageLoadingStates] = useState<{[key: string]: boolean}>({}); // Track image loading states

  // Virtual try-on processing state (moved up to prevent hoisting issues)
  const [isProcessingTryOn, setIsProcessingTryOn] = useState(false);
  const [tryOnResults, setTryOnResults] = useState<TryOnResult | null>(null);

  // Categories for filtering
  const categories = [
    { id: 'all', label: 'All Items', icon: Package },
    { id: 'tops', label: 'Tops', icon: Shirt },
    { id: 'bottoms', label: 'Bottoms', icon: Package },
    { id: 'dress', label: 'Dress', icon: Package },
    { id: 'outerwear', label: 'Outerwear', icon: Package },
    { id: 'shoes', label: 'Shoes', icon: Package },
    { id: 'accessories', label: 'Accessories', icon: Sparkles }
  ];

  const normalizeCategoryId = (category: string | undefined | null): string => {
    if (!category) return '';
    const normalized = category.toLowerCase();
    switch (normalized) {
      case 'top':
      case 'tops':
        return 'tops';
      case 'bottom':
      case 'bottoms':
        return 'bottoms';
      case 'dress':
      case 'dresses':
        return 'dress';
      case 'footwear':
        return 'shoes';
      case 'outerwear':
        return 'outerwear';
      case 'shoe':
      case 'shoes':
        return 'shoes';
      case 'accessory':
      case 'accessories':
        return 'accessories';
      default:
        return normalized;
    }
  };

  const mapCategoryTypeToTryOnCategory = (categoryType?: string | null): string | undefined => {
    if (!categoryType) return undefined;
    const normalized = categoryType.toLowerCase();
    switch (normalized) {
      case 'tops':
      case 'top':
        return 'tops';
      case 'bottoms':
      case 'bottom':
        return 'bottoms';
      case 'dresses':
      case 'dress':
        return 'dress';
      case 'outerwear':
        return 'outerwear';
      case 'footwear':
      case 'shoes':
      case 'shoe':
        return 'shoes';
      case 'accessories':
      case 'accessory':
        return 'accessories';
      default:
        return undefined;
    }
  };

  // Filter items by category using intelligent inference
  const filteredItems = selectedCategory === 'all'
    ? wardrobeItems
    : wardrobeItems.filter(item => {
        // Use category inference to properly categorize items
        const itemName = item.title || item.name || '';
        const inferredCategory = inferCategoryFromName(itemName);
        const normalizedCategory = normalizeCategoryId(selectedCategory);
        const normalizedInferred = normalizeCategoryId(inferredCategory);
        const normalizedItemCategory = normalizeCategoryId(item.category);
        const normalizedWardrobeCategory = normalizeCategoryId((item as any).wardrobeCategoryType);

        return (
          normalizedInferred === normalizedCategory ||
          normalizedItemCategory === normalizedCategory ||
          normalizedWardrobeCategory === normalizedCategory
        );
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

  // NEW: Check if any clothing items are selected for try-on (updated for sequential model)
  const hasClothesForTryOn = useMemo(() => {
    // Check pendingItem OR committed outfit
    const hasPending = !!pendingItem;
    const hasCommitted = Object.values(committedOutfit).some(item => item !== null);
    return hasPending || hasCommitted;
  }, [pendingItem, committedOutfit]);

  // NEW: Available layers from committed outfit (for cascading color picker)
  const availableLayers = useMemo(() => {
    // Only show tops, bottoms, dress, outerwear, shoes
    const allowedCategories = ['tops', 'bottoms', 'outerwear', 'dress', 'shoes'];

    const layers = Object.entries(committedOutfit)
      .filter(([category, item]) => item !== null && allowedCategories.includes(category))
      .map(([category, item]) => ({
        category,
        displayName: getCategoryDisplayName(category),
        currentColor: item.selectedColor || '#FFFFFF',
        isAlreadySelectedColor: item.selectedColor === selectedColorForExpansion
      }));

    return layers;
  }, [committedOutfit, selectedColorForExpansion]);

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

        // Filter out default models (exclude avatars with avatar_type 'generic' and metadata.isDefaultModel)
        const customAvatars = avatars.filter(avatar =>
          avatar.avatar_type !== 'generic' || !avatar.metadata?.isDefaultModel
        );

        setUserAvatars(customAvatars);
      }
    } catch (error) {
      console.error('Failed to load user avatars:', error);
    }
  };

  // Load all user avatars for the "View All" modal
  const loadAllUserAvatars = async () => {
    try {
      setIsLoadingAllAvatars(true);
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;

      if (userId) {
        const avatars = await supabaseEdgeFunctionService.getAllUserAvatars(userId);

        // Include ALL avatars (both custom and default models) in the modal
        setAllUserAvatars(avatars);
      }
    } catch (error) {
      console.error('Failed to load all user avatars:', error);
      Alert.alert('Error', 'Failed to load avatars. Please try again.');
    } finally {
      setIsLoadingAllAvatars(false);
    }
  };

  // Handle deleting an avatar
  const handleDeleteAvatar = async (avatarId: string) => {
    Alert.alert(
      'Delete Avatar',
      'Are you sure you want to delete this avatar? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const { data: { session } } = await supabase.auth.getSession();
              const userId = session?.user?.id;

              if (userId) {
                const success = await supabaseEdgeFunctionService.deleteAvatar(userId, avatarId);

                if (success) {
                  // If the deleted avatar was the currently selected one, switch to another
                  if (avatarSettings.selectedId === avatarId && avatarSettings.selectedType === 'user') {
                    // Switch to default model
                    setAvatarSettings({ selectedId: defaultModelId, selectedType: 'default' });
                  }

                  // Reload both lists
                  await loadUserAvatars();
                  await loadAllUserAvatars();

                  Alert.alert('Success', 'Avatar deleted successfully');
                } else {
                  Alert.alert('Error', 'Failed to delete avatar');
                }
              }
            } catch (error) {
              console.error('Delete avatar error:', error);
              Alert.alert('Error', 'Failed to delete avatar');
            }
          },
        },
      ]
    );
  };

  // Handle selecting an avatar from the modal
  const handleSelectAvatarFromModal = (avatar: any) => {
    setCanvasTryOnResult(null); // Clear any previous try-on result

    // Detect if it's a default model or user avatar
    const isDefaultModel = avatar.avatar_type === 'generic' || avatar.metadata?.isDefaultModel || avatar.is_default_model;
    const selectedType = isDefaultModel ? 'default' : 'user';

    setAvatarSettings({ selectedId: avatar.id, selectedType: selectedType });
    setShowAllAvatarsModal(false);
    console.log('Selected avatar from modal:', avatar.id, 'Type:', selectedType);
  };

  // NEW: Sequential single-item staging workflow
  const handleTryOnItem = (item: any) => {
    console.log('🎯 Item selected for sequential try-on:', {
      id: item.id,
      name: item.name,
      category: item.category,
      brand: item.brand,
      price: item.price,
      image: item.image
    });

    // Normalize category names
    const category = item.category === 'top' ? 'tops' :
                     item.category === 'dress' ? 'dress' : item.category;

    // Check if this exact item is already committed to canvas
    const isAlreadyCommitted = committedOutfit[category]?.id === item.id;

    // Simple conflict detection: dress vs tops/bottoms
    const isDress = category === 'dress';
    const hasDress = committedOutfit.dress !== null;
    const hasTopsOrBottoms = committedOutfit.tops !== null || committedOutfit.bottoms !== null;

    // Exception categories - always allowed with any combination
    const isAlwaysAllowed = category === 'outerwear' || category === 'shoes' || category === 'accessories';

    console.log('📊 Conflict check:', {
      category,
      isAlreadyCommitted,
      isDress,
      hasDress,
      hasTopsOrBottoms,
      isAlwaysAllowed
    });

    // Handle exception categories - always allow with any combination
    if (isAlwaysAllowed) {
      // Skip conflict checks for outerwear, shoes, and accessories
      console.log(`✅ ${category} always allowed - no conflicts`);
      // Continue to staging logic below (will handle same-category replacement if needed)
    }
    // Handle dress conflicts
    else if (isDress && hasTopsOrBottoms) {
      // Adding dress when tops/bottoms exist - reset outfit
      Alert.alert(
        'Reset Outfit?',
        'Adding a dress will reset your outfit. Your current tops and bottoms will be removed.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Reset & Add Dress',
            style: 'destructive',
            onPress: () => {
              // Clear entire outfit
              setCommittedOutfit(initialOutfitState);
              setCanvasTryOnResult(null);

              // Stage dress
              setPendingItem({ category: 'dress', item, needsTryOn: true });
              setShowTryOnButton(true);
              setShowOutfitFloatingCard(true);

              console.log('✅ Outfit reset, dress staged');
            }
          }
        ]
      );
      return;
    }
    else if (!isDress && hasDress && (category === 'tops' || category === 'bottoms')) {
      // Adding tops/bottoms when dress exists - remove dress
      Alert.alert(
        'Remove Dress?',
        `Adding ${getCategoryDisplayName(category).toLowerCase()} will remove your dress.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove Dress & Add',
            onPress: () => {
              // Remove dress from outfit
              const updatedOutfit = { ...committedOutfit, dress: null };
              setCommittedOutfit(updatedOutfit);

              // Stage new item
              setPendingItem({ category, item, needsTryOn: true });
              setShowTryOnButton(true);
              setShowOutfitFloatingCard(true);

              console.log(`✅ Dress removed, ${category} staged`);
            }
          }
        ]
      );
      return;
    }

    // Handle same-category replacement in committed outfit
    if (committedOutfit[category] && committedOutfit[category].id !== item.id) {
      Alert.alert(
        'Replace Item?',
        `Replace your ${getCategoryDisplayName(category).toLowerCase()} with this item?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Replace',
            onPress: () => {
              // Stage replacement item
              setPendingItem({ category, item, needsTryOn: true });
              setShowTryOnButton(true);
              setShowOutfitFloatingCard(true);

              console.log(`✅ Staged replacement for ${category}`);
            }
          }
        ]
      );
      return;
    }

    // Stage item in floating wardrobe
    setPendingItem({
      category,
      item,
      needsTryOn: !isAlreadyCommitted // If already committed, only for color change
    });

    // Show Try-On button for both new items AND color changes
    // Button text will change based on needsTryOn flag
    setShowTryOnButton(true);
    setShowOutfitFloatingCard(true);

    console.log(`✅ Item staged in floating wardrobe:`, {
      category,
      itemName: item.name,
      needsTryOn: !isAlreadyCommitted,
      isColorChangeMode: isAlreadyCommitted,
      showTryOnButton: true
    });
  };

  // NEW: Remove item with pending vs committed logic
  const handleRemoveItem = (category: string) => {
    console.log('🗑️ Removing item from category:', category);

    // Check if removing pending item from floating wardrobe
    if (pendingItem?.category === category) {
      console.log('📤 Removing pending item from floating wardrobe');
      setPendingItem(null);
      setShowTryOnButton(false);
      setShowOutfitFloatingCard(false);
      // Canvas preserved with committed outfit
      return;
    }

    // Removing committed item from outfit
    if (committedOutfit[category]) {
      Alert.alert(
        'Remove Item?',
        `Remove ${committedOutfit[category].name || getCategoryDisplayName(category)} from your outfit?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            onPress: () => {
              const updatedOutfit = { ...committedOutfit, [category]: null };
              setCommittedOutfit(updatedOutfit);

              // Check remaining items
              const remainingItems = Object.values(updatedOutfit).filter(Boolean);

              console.log('📊 Remaining committed items:', remainingItems.length);

              if (remainingItems.length === 0) {
                // No items left → clear everything
                setCanvasTryOnResult(null);
                setPendingItem(null);
                setShowTryOnButton(false);
                setShowOutfitFloatingCard(false);
                setSelectedColorForExpansion(null);
                console.log('✅ All items removed - canvas cleared');
              } else {
                // Items remain → keep canvas
                // Note: Canvas shows outdated composite until user tries on new item
                console.log('✅ Item removed - canvas preserved with remaining items');
              }
            }
          }
        ]
      );
    }
  };

  // Reset all try-on state and clear canvas
  const handleResetTryOn = () => {
    console.log('🔄 Resetting try-on screen - clearing all state');

    // Clear committed outfit
    setCommittedOutfit(initialOutfitState);

    // Clear pending item
    setPendingItem(null);

    // Clear canvas results
    setCanvasTryOnResult(null);
    setTryOnResults(null);

    // Reset UI states
    setShowTryOnButton(false);
    setShowOutfitFloatingCard(false);
    setSelectedColorForExpansion(null);

    // Clear processing states
    setIsProcessingTryOn(false);
    setShowTryOnLoadingModal(false);
    setTryOnStep('idle');

    console.log('✅ Try-on screen reset complete');
  };

  // NEW: Handle color change for specific layer in composite outfit
  const handleColorChangeForLayer = async (newColor: string, targetCategory: string) => {
    console.log('🎨 Color change requested for layer:', {
      category: targetCategory,
      newColor,
      colorName: getColorName(newColor)
    });

    // Validate that the target category exists in committed outfit
    const targetItem = committedOutfit[targetCategory];
    if (!targetItem) {
      console.warn('⚠️ Target category not found in committed outfit:', targetCategory);
      Alert.alert(
        'Layer Not Found',
        `No ${getCategoryDisplayName(targetCategory).toLowerCase()} found in your outfit.`
      );
      return;
    }

    // Check if item already has this color
    if (targetItem.selectedColor === newColor) {
      console.log('ℹ️ Item already has this color, skipping');
      return;
    }

    // Validate canvas result exists
    if (!canvasTryOnResult) {
      console.warn('⚠️ No canvas result to generate variation from');
      Alert.alert(
        'No Outfit to Modify',
        'Try on an outfit first before changing colors.'
      );
      return;
    }

    console.log('🚀 Generating scoped color variation:', {
      baseResultId: canvasTryOnResult.id,
      targetCategory,
      targetItemName: targetItem.name,
      newColor,
      colorName: getColorName(newColor)
    });

    // Show loading state
    setIsProcessingTryOn(true);
    setShowTryOnLoadingModal(true);
    setTryOnStep('processing_image');
    setTryOnCurrentStep(`Changing ${getCategoryDisplayName(targetCategory).toLowerCase()} to ${getColorName(newColor)}...`);

    try {
      // Generate color variation with target category scope
      const updatedResult = await virtualTryOnService.generateColorVariation(
        canvasTryOnResult.id,
        newColor,
        {
          colorName: getColorName(newColor), // Color name for display
          targetCategory, // Scope color change to this category only
          targetItemId: targetItem.id,
          targetItemName: targetItem.name
        }
      );

      if (!updatedResult || !updatedResult.result_image_url) {
        throw new Error('Color variation generation failed - no result returned');
      }

      console.log('✅ Scoped color variation generated:', {
        resultId: updatedResult.id,
        hasImage: !!updatedResult.result_image_url,
        category: targetCategory
      });

      // Update canvas with new variation
      setCanvasTryOnResult(updatedResult);

      // Update currentColor state to keep color picker in sync
      setCurrentColor(newColor);

      // Update committed outfit with new color
      setCommittedOutfit(prev => ({
        ...prev,
        [targetCategory]: {
          ...prev[targetCategory],
          selectedColor: newColor
        }
      }));

      // If pending item matches this category, update it too
      if (pendingItem?.category === targetCategory) {
        setPendingItem(prev => prev ? {
          ...prev,
          item: {
            ...prev.item,
            selectedColor: newColor
          }
        } : null);
      }

      // Hide loading modal
      setIsProcessingTryOn(false);
      setShowTryOnLoadingModal(false);
      setTryOnStep('complete');

      console.log('✅ Color change complete for layer:', {
        category: targetCategory,
        newColor: getColorName(newColor)
      });

    } catch (error) {
      console.error('❌ Color variation error:', error);

      // Reset loading state
      setIsProcessingTryOn(false);
      setShowTryOnLoadingModal(false);
      setTryOnStep('idle');

      Alert.alert(
        'Color Change Failed',
        `Failed to change ${getCategoryDisplayName(targetCategory).toLowerCase()} color. Please try again.`,
        [{ text: 'OK' }]
      );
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
    setCanvasTryOnResult(tryOnResult); // CRITICAL FIX: Also update canvas display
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

  const resolveColorName = useCallback((hex?: string | null) => {
    if (!hex) return undefined;
    const normalized = hex.toLowerCase();
    const swatch = COLOR_SWATCHES.find(entry => entry.hex.toLowerCase() === normalized);
    return swatch?.name;
  }, []);

  const appendVariation = useCallback((variation: TryOnVariation | null | undefined, options: { setAsActive?: boolean } = {}) => {
    if (!variation) return;
    const setAsActive = options.setAsActive ?? true;
    const normalizedVariation: TryOnVariation = (() => {
      if (variation.variation_type !== 'color') {
        return variation;
      }
      const hexValue = (variation.metadata?.colorHex ?? variation.variation_value) as string | undefined;
      const resolvedName = variation.metadata?.colorName ?? resolveColorName(hexValue ?? null);
      if (resolvedName) {
        return {
          ...variation,
          metadata: {
            ...(variation.metadata ?? {}),
            colorHex: hexValue ?? variation.metadata?.colorHex ?? null,
            colorName: resolvedName,
          },
        };
      }
      return variation;
    })();
    const sortVariations = (list: TryOnVariation[]) =>
      [...list].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

    setCanvasTryOnResult(prev => {
      if (!prev) return prev;
      const existing = prev.variations ?? [];
      const filtered = existing.filter(entry => entry.id !== normalizedVariation.id);
      const updatedVariations = sortVariations([...filtered, normalizedVariation]);

      return {
        ...prev,
        result_image_url: setAsActive ? normalizedVariation.image_url : prev.result_image_url,
        updated_at: new Date().toISOString(),
        processing_status: 'completed',
        variations: updatedVariations,
      };
    });

    setTryOnResults(prev => {
      if (!prev) return prev;
      const existing = prev.variations ?? [];
      const filtered = existing.filter(entry => entry.id !== normalizedVariation.id);
      const updatedVariations = sortVariations([...filtered, normalizedVariation]);

      return {
        ...prev,
        result_image_url: setAsActive ? normalizedVariation.image_url : prev.result_image_url,
        updated_at: new Date().toISOString(),
        processing_status: 'completed',
        variations: updatedVariations,
      };
    });
  }, [resolveColorName]);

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

  // NEW: Sequential try-on with commit logic
  const handleVirtualTryOn = async () => {
    // Guard: Only proceed if pending item exists
    if (!pendingItem || !showTryOnButton) {
      console.warn('⚠️ Try-on blocked - no pending item or button hidden');
      return;
    }

    // NEW: Handle color change mode differently
    if (!pendingItem.needsTryOn) {
      console.log('🎨 Color change mode detected - applying color to layer:', pendingItem.category);

      if (!canvasTryOnResult || !currentColor) {
        console.warn('⚠️ Cannot apply color change - no canvas result or color selected');
        return;
      }

      // Apply color change to the specific layer
      await handleColorChangeForLayer(currentColor, pendingItem.category);

      // Clear pending item and hide button after color change
      setPendingItem(null);
      setShowTryOnButton(false);
      setShowOutfitFloatingCard(false);

      console.log('✅ Color change applied');
      return;
    }

    // Validate pending item has image
    if (!pendingItem.item.image && !pendingItem.item.imageUrl) {
      Alert.alert(
        'Missing Image',
        'This item has no image. Please select a valid item with an image before trying on.'
      );
      return;
    }

    console.log('🚀 Starting sequential try-on:', {
      category: pendingItem.category,
      itemName: pendingItem.item.name,
      isComposite: !!canvasTryOnResult
    });

    // Hide Try-On button IMMEDIATELY
    setShowTryOnButton(false);
    setIsProcessingTryOn(true);

    // Show loading modal
    setShowTryOnLoadingModal(true);
    setTryOnStep('validating_avatar');
    setTryOnCurrentStep(`Trying on ${pendingItem.item.name}...`);
    
    try {
      // Get current user ID and avatar ID
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id || 'anonymous-user';

       // Get currently selected avatar ID and URL
       // If we have a canvasTryOnResult, use it as the base for composite try-on
       let avatarId: string;
       let avatarUrl: string = '';

       if (canvasTryOnResult && canvasTryOnResult.result_image_url) {
         // Use the canvas try-on result as the base avatar for composite try-on
         console.log('🎨 Using canvas try-on result as base avatar for composite try-on');
         avatarId = canvasTryOnResult.avatar_id || avatarSettings.selectedId;
         avatarUrl = canvasTryOnResult.result_image_url;
       } else if (avatarSettings.selectedType === 'user') {
         avatarId = avatarSettings.selectedId;
         const selectedAvatar = userAvatars.find(avatar => avatar.id === avatarSettings.selectedId);
         avatarUrl = selectedAvatar?.avatar_url || selectedAvatar?.original_image_url || '';
       } else {
         // For default models, first check database (allUserAvatars), then fall back to service
         console.log('🎯 Looking for default model:', avatarSettings.selectedId);
         const defaultFromDB = allUserAvatars.find(avatar => avatar.id === avatarSettings.selectedId);

         if (defaultFromDB) {
           // Found in database
           avatarId = defaultFromDB.id;
           avatarUrl = defaultFromDB.avatar_url || defaultFromDB.original_image_url || '';
           console.log('✅ Found default model in database:', avatarId);
         } else {
           // Fall back to service for hardcoded models
           console.log('🔄 Fetching default model from service...');
           const defaultModelAvatar = await defaultModelService.getDefaultModelById(userId, avatarSettings.selectedId);

           if (!defaultModelAvatar) {
             throw new Error(`Failed to create or get default model: ${avatarSettings.selectedId}`);
           }

           avatarId = defaultModelAvatar.id;
           avatarUrl = ''; // Backend will handle default model URL
           console.log('✅ Got default model from service:', avatarId);
         }
       }
       
      // NEW: Build selected items array from single pending item
      const originalImageForConversion = pendingItem.item.originalImage || pendingItem.item.image || pendingItem.item.imageUrl || null;
      let tryOnImageUrl = pendingItem.item.flatLayUrl || pendingItem.item.image || pendingItem.item.imageUrl || null;

      console.log('🔍 Processing pending item for try-on:', {
        name: pendingItem.item.name || pendingItem.item.title,
        category: pendingItem.category,
        hasImage: !!tryOnImageUrl,
        selectedImageUrl: tryOnImageUrl,
        originalImageForConversion
      });

      if (pendingItem.item.id) {
        try {
          const conversionResult = await searchItemToWardrobeService.requestFlatLayConversionIfNeeded(
            pendingItem.item.id,
            originalImageForConversion,
            { force: true }
          );

          if (conversionResult.flatLayUrl) {
            tryOnImageUrl = conversionResult.flatLayUrl;

            // Update pending item with the new flat lay for future tries
            setPendingItem(prev => prev ? {
              ...prev,
              item: {
                ...prev.item,
                flatLayUrl: conversionResult.flatLayUrl,
                image: conversionResult.flatLayUrl,
                imageUrl: conversionResult.flatLayUrl
              }
            } : prev);

            // Sync wardrobe state so the item now references the flat lay image
            setWardrobeItems(prev => prev.map(wardrobeItem => {
              if (wardrobeItem.id !== pendingItem.item.id) {
                return wardrobeItem;
              }

              const newFlatLayUrl = conversionResult.flatLayUrl || wardrobeItem.flatLayUrl;
              const updatedStatus = conversionResult.flatLayUrl
                ? 'completed'
                : conversionResult.status === 'processing'
                  ? 'processing'
                  : wardrobeItem.flatLayStatus;

              return {
                ...wardrobeItem,
                image: newFlatLayUrl || wardrobeItem.image,
                imageUrl: newFlatLayUrl || wardrobeItem.imageUrl,
                flatLayUrl: newFlatLayUrl,
                flatLayStatus: updatedStatus
              };
            }));
          }
        } catch (conversionError) {
          console.warn('⚠️ Flat lay conversion request failed (non-blocking):', conversionError);
        }
      }

      if (!tryOnImageUrl) {
        throw new Error('No garment image available for try-on');
      }

      const selectedItems = [{
        category: pendingItem.category,
        imageUrl: tryOnImageUrl,
        name: pendingItem.item.name || pendingItem.item.title,
        itemId: pendingItem.item.id,
        price: pendingItem.item.price,
        brand: pendingItem.item.brand || 'Unknown Brand'
      }];

      console.log('🎬 Pending item prepared for sequential try-on:', selectedItems);

      console.log('🎯 Try-on configuration:', {
        avatarId,
        avatarUrl: avatarUrl || '(backend will provide)',
        isComposite: !!canvasTryOnResult,
         baseTryOnResultId: canvasTryOnResult?.id,
         canvasResultUrl: canvasTryOnResult?.result_image_url?.substring(0, 100),
         itemsCount: selectedItems.length
       });

      // Start virtual try-on using the main service (with feature flag logic)
      const categoryTypeMap: Record<string, string> = {
        tops: 'tops',
        bottoms: 'bottoms',
        dress: 'dresses',
        outerwear: 'outerwear',
        shoes: 'shoes',
        accessories: 'accessories'
      };

      const result = await virtualTryOnService.startVirtualTryOn({
        avatarId,
        avatarUrl, // Pass avatar URL for composite try-ons (uses canvas result if present)
        baseTryOnResultId: canvasTryOnResult?.id, // Track layer chain for composite try-ons
        clothingItems: selectedItems.map(item => ({
          id: item.itemId,
          image: item.imageUrl, // Required by ClothingItem type
          imageUrl: item.imageUrl,
          name: item.name,
          category: item.category,
          categoryType: (categoryTypeMap[item.category] || item.category) as any
        })),
        tryOnMode: 'single'
      });

      if (!result.success) {
        throw new Error(result.error || result.message || 'Failed to start virtual try-on');
      }

      console.log('🎯 Try-on request submitted successfully:', result.tryonResultId);

      // NEW: Fetch result immediately from database (no polling)
      setTryOnCurrentStep('Fetching result from database...');

      try {
        // Fetch the try-on result directly from database
        console.log('📥 Fetching try-on result from database:', result.tryonResultId);
        const dbResult = await virtualTryOnService.getTryOnResult(result.tryonResultId);

        if (dbResult && dbResult.result_image_url) {
          console.log('✅ Found result in database:', {
            id: dbResult.id,
            hasImage: !!dbResult.result_image_url,
            hasVideo: !!dbResult.result_video_url,
            status: dbResult.processing_status,
            variationsCount: dbResult.variations?.length ?? 0,
          });

          handleTryOnResult({
            ...dbResult,
            clothing_item_data: dbResult.clothing_item_data || selectedItems,
          });

          // NEW: COMMIT pending item to outfit after successful try-on
          console.log('✅ Committing pending item to outfit:', {
            category: pendingItem.category,
            itemName: pendingItem.item.name
          });

          setCommittedOutfit(prev => ({
            ...prev,
            [pendingItem.category]: pendingItem.item
          }));

          // Keep in floating wardrobe but mark as committed (no longer needs try-on)
          setPendingItem(prev => prev ? { ...prev, needsTryOn: false } : null);

          // Button stays hidden (already set to false at function start)
          console.log('✅ Try-on result displayed on canvas + item committed to outfit');
        } else {
          // No result found - show error and restore button for retry
          console.error('❌ No result found in database for ID:', result.tryonResultId);
          setIsProcessingTryOn(false);
          setContextIsProcessing(false);
          setShowTryOnLoadingModal(false);
          setIsLoadingModalMinimized(false);

          // RESTORE Try-On button for retry
          setShowTryOnButton(true);
          console.log('🔄 Try-On button restored for retry');

          Alert.alert(
            'Try-On Error',
            'Unable to retrieve try-on result. Please try again.',
            [{ text: 'OK' }]
          );
        }
      } catch (error) {
        console.error('❌ Error fetching try-on result from database:', error);
        setIsProcessingTryOn(false);
        setContextIsProcessing(false);
        setShowTryOnLoadingModal(false);
        setIsLoadingModalMinimized(false);

        // RESTORE Try-On button for retry
        setShowTryOnButton(true);
        console.log('🔄 Try-On button restored after database fetch error');

        Alert.alert(
          'Try-On Error',
          'Failed to retrieve try-on result. Please try again.',
          [{ text: 'OK' }]
        );
      }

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

      // RESTORE Try-On button for retry
      setShowTryOnButton(true);
      console.log('🔄 Try-On button restored after error for retry');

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

  // NEW: Handle pose variation with Gemini
  const handlePoseChange = async (newPose: string) => {
    if (!canvasTryOnResult?.result_image_url || isGeneratingVariation) return;

    const previousPose = currentPose;
    setIsGeneratingVariation(true);
    setVariationStatus('Changing pose...');
    setIsLeftSidebarCollapsed(true);
    setIsRightSidebarCollapsed(true);

    try {
      console.log('🎭 Generating pose variation:', newPose);
      const result = await virtualTryOnService.generatePoseVariation(
        canvasTryOnResult.id,
        newPose
      );

      if (result.success && result.variationImageUrl) {
        if (result.baseVariation) {
          appendVariation(result.baseVariation, { setAsActive: false });
        }
        if (result.variation) {
          appendVariation(result.variation, { setAsActive: true });
        } else {
          appendVariation({
            id: `pose-${Date.now()}`,
            tryon_result_id: canvasTryOnResult.id,
            user_id: canvasTryOnResult.user_id,
            variation_type: 'pose',
            variation_value: newPose,
            image_url: result.variationImageUrl,
            metadata: { pose: newPose },
            created_at: new Date().toISOString(),
          }, { setAsActive: true });
        }
        setCurrentPose(newPose);
        console.log('✅ Pose variation applied successfully');
      } else {
        throw new Error(result.error || 'Failed to generate pose variation');
      }
    } catch (error) {
      console.error('❌ Pose variation failed:', error);
      Alert.alert('Error', 'Failed to generate pose variation. Please try again.');
      setCurrentPose(previousPose);
    } finally {
      setIsGeneratingVariation(false);
      setVariationStatus(null);
    }
  };

  // NEW: Handle scene variation with Gemini
  const handleSceneChange = async (newScene: string) => {
    if (!canvasTryOnResult?.result_image_url || isGeneratingVariation) return;

    const previousScene = currentScene;
    setIsGeneratingVariation(true);
    setVariationStatus('Switching scene...');
    setIsLeftSidebarCollapsed(true);
    setIsRightSidebarCollapsed(true);

    try {
      console.log('🎬 Generating scene variation:', newScene);
      const result = await virtualTryOnService.generateSceneVariation(
        canvasTryOnResult.id,
        newScene
      );

      if (result.success && result.variationImageUrl) {
        if (result.baseVariation) {
          appendVariation(result.baseVariation, { setAsActive: false });
        }
        if (result.variation) {
          appendVariation(result.variation, { setAsActive: true });
        } else {
          appendVariation({
            id: `scene-${Date.now()}`,
            tryon_result_id: canvasTryOnResult.id,
            user_id: canvasTryOnResult.user_id,
            variation_type: 'scene',
            variation_value: newScene,
            image_url: result.variationImageUrl,
            metadata: { scene: newScene },
            created_at: new Date().toISOString(),
          }, { setAsActive: true });
        }
        setCurrentScene(newScene);
        console.log('✅ Scene variation applied successfully');
      } else {
        throw new Error(result.error || 'Failed to generate scene variation');
      }
    } catch (error) {
      console.error('❌ Scene variation failed:', error);
      Alert.alert('Error', 'Failed to generate scene variation. Please try again.');
      setCurrentScene(previousScene);
    } finally {
      setIsGeneratingVariation(false);
      setVariationStatus(null);
    }
  };

  // NEW: Handle color variation with Gemini
  const handleColorChange = async (newColor: string) => {
    if (!canvasTryOnResult?.result_image_url || isGeneratingVariation) return;

    const previousColor = currentColor;
    setIsGeneratingVariation(true);
    setVariationStatus('Updating colors...');
    setIsLeftSidebarCollapsed(true);
    setIsRightSidebarCollapsed(true);

    const colorInfo = COLOR_SWATCHES.find(option => option.hex === newColor);

    try {
      console.log('🎨 Generating color variation:', newColor);
      const result = await virtualTryOnService.generateColorVariation(
        canvasTryOnResult.id,
        newColor,
        { colorName: colorInfo?.name }
      );

      if (result.success && result.variationImageUrl) {
        if (result.baseVariation) {
          appendVariation(result.baseVariation, { setAsActive: false });
        }
        if (result.variation) {
          appendVariation(result.variation, { setAsActive: true });
        } else {
          appendVariation({
            id: `color-${Date.now()}`,
            tryon_result_id: canvasTryOnResult.id,
            user_id: canvasTryOnResult.user_id,
            variation_type: 'color',
            variation_value: newColor,
            image_url: result.variationImageUrl,
            metadata: { colorHex: newColor, colorName: colorInfo?.name ?? undefined },
            created_at: new Date().toISOString(),
          }, { setAsActive: true });
        }
        setCurrentColor(newColor);
        console.log('✅ Color variation applied successfully');
      } else {
        throw new Error(result.error || 'Failed to generate color variation');
      }
    } catch (error) {
      console.error('❌ Color variation failed:', error);
      Alert.alert('Error', 'Failed to generate color variation. Please try again.');
      setCurrentColor(previousColor);
    } finally {
      setIsGeneratingVariation(false);
      setVariationStatus(null);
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

         // Let the service handle everything (like try-on does)
         const result = await virtualTryOnService.createAvatar({
            imageUri: imageUri,
            avatarType: 'custom',
            gender: 'female'
          });

          // Handle Gemini result directly (no polling needed)
          console.log('✅ Gemini avatar creation result:', result);

          if (result.success && result.avatarId) {
            setAvatarProcessingProgress(100);
            setAvatarCreationStep('complete');
            setIsProcessingAvatar(false);
            console.log('🎉 Avatar created successfully with Gemini:', result.avatarId);
            // Reload BOTH avatar lists so new avatar appears in modal AND canvas
            await loadUserAvatars();
            await loadAllUserAvatars();
          } else {
            setIsProcessingAvatar(false);
            Alert.alert('Error', result.error || 'Avatar creation failed. Please try again.');
            setAvatarCreationStep('prompt');
          }
         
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
                  progress={avatarProcessingProgress / 100}
                  showProgress={false}
                />
                <Text style={styles.processingText}>
                  Processing your photo with AI magic...
                </Text>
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

      // NEW: Start Gemini-based avatar creation with gender-specific prompt
      const result = await virtualTryOnService.createAvatar({
        imageUri: frontImage, // Service will upload to Storage and send URL to edge function
        avatarType: 'custom',
        gender
      });

      // NEW: Handle Gemini result directly (no polling needed)
      console.log('✅ Gemini avatar creation result:', result);

      if (result.success && result.avatarId) {
        setAvatarProcessingProgress(100);
        setAvatarCreationStep('complete');
        setIsProcessingAvatar(false);
        console.log('🎉 Avatar created successfully with Gemini:', result.avatarId);
        // Reload BOTH avatar lists so new avatar appears in modal AND canvas
        await loadUserAvatars();
        await loadAllUserAvatars();

        // Optionally close the avatar drawer after a delay
        setTimeout(() => {
          setIsRightSidebarCollapsed(true);
        }, 2000);
      } else {
        setIsProcessingAvatar(false);
        setAvatarCreationStep('prompt');
        Alert.alert('Error', result.error || 'Avatar creation failed. Please try again.');
      }
      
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
            <ScrollView
              style={styles.wardrobeItemsContainer}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshingWardrobe}
                  onRefresh={onRefreshWardrobe}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                />
              }
            >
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
                          item.image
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
              {displayedAvatarSource ? (
                <Image
                  source={displayedAvatarSource as ImageSourcePropType}
                  style={styles.avatarImage as ImageStyle}
                  resizeMode="contain"
                />
              ) : (
                <View style={styles.emptyAvatarPlaceholder} />
              )}
              {(isGeneratingVariation || variationStatus) && (
                <View style={styles.canvasLoadingOverlay}>
                  <BlurView intensity={85} style={styles.canvasLoadingBlur}>
                    <ActivityIndicator size="large" color={colors.primary} />
                    {variationStatus && (
                      <Text style={styles.canvasLoadingText}>{variationStatus}</Text>
                    )}
                  </BlurView>
                </View>
              )}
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

            {/* Reset Button - Show only when try-on completes */}
            {canvasTryOnResult?.result_image_url && isLeftSidebarCollapsed && isRightSidebarCollapsed && (
              <TouchableOpacity
                style={[styles.floatingIcon, styles.resetFloatingButton]}
                onPress={handleResetTryOn}
                activeOpacity={0.7}
              >
                <RotateCcw size={20} color={colors.text.primary} />
              </TouchableOpacity>
            )}
          </View>

          {/* NEW: Single Floating Card for Pending Item - Hide when avatar drawer is open */}
          {isRightSidebarCollapsed && pendingItem && (
            <View style={styles.selectedItemsContainer}>
              <View
                style={[
                  styles.squareFloatingCard,
                  {
                    transform: [
                      { rotate: '-2deg' },
                      { translateY: 5 }
                    ]
                  },
                  pendingItem.needsTryOn && styles.squareFloatingCardPending // Visual highlight for pending try-on
                ]}
              >
                <Image
                  source={
                    typeof pendingItem.item.image === 'string'
                      ? { uri: pendingItem.item.image }
                      : pendingItem.item.image
                  }
                  style={styles.squareItemImage as ImageStyle}
                />
                <TouchableOpacity
                  style={styles.removeItemButtonSquare}
                  onPress={() => handleRemoveItem(pendingItem.category)}
                >
                  <X size={14} color="#fff" />
                </TouchableOpacity>
                <View style={styles.categoryLabelContainer}>
                  <Text style={styles.categoryLabel}>
                    {getCategoryDisplayName(pendingItem.category)}
                  </Text>
                </View>
                {/* NEW: Visual indicator for pending try-on vs color-change-only */}
                {pendingItem.needsTryOn && (
                  <View style={styles.pendingBadge}>
                    <Text style={styles.pendingBadgeText}>New</Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* NEW: Floating Try-On Action Button - Show based on showTryOnButton state */}
          {showTryOnButton && !isProcessingTryOn && (
            <TouchableOpacity
              style={styles.floatingTryOnButton}
              onPress={handleVirtualTryOn}
              activeOpacity={0.8}
            >
              <View style={styles.tryOnButtonGlow} />
              <PlayCircle size={24} color="#fff" />
              <View style={styles.tryOnButtonContent}>
                <Text style={styles.floatingTryOnButtonText}>
                  {pendingItem?.needsTryOn ? 'Try On' : 'Update Color'}
                </Text>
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
            <ScrollView
              style={styles.avatarControlsContainer}
              contentContainerStyle={styles.avatarControlsContent}
              showsVerticalScrollIndicator={false}
            >

              {/* NEW: Unified Avatar Selection - Personal Avatars + Models merged */}
              <View style={styles.controlSection}>
                <Text style={styles.controlSectionTitle}>Choose Avatar</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.horizontalScrollContainer}
                  contentContainerStyle={styles.horizontalScrollContent}
                >
                  {/* Add/Create Avatar - Always first */}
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
                          progress={avatarProcessingProgress / 100}
                          showProgress={false}
                        />
                      </View>
                    </View>
                  )}

                  {/* Display first 4 avatars (mix of user avatars and models) */}
                  {(() => {
                    // Combine user avatars and models into one array
                    const combinedAvatars = [
                      ...userAvatars.map(avatar => ({ ...avatar, type: 'user' as const })),
                      ...modelOptions.map(model => ({ ...model, type: 'default' as const }))
                    ];

                    // Show first 4 items
                    const displayedAvatars = combinedAvatars.slice(0, 4);
                    const hasMore = combinedAvatars.length > 4;

                    return (
                      <>
                        {displayedAvatars.map((item) => {
                          const isUserAvatar = item.type === 'user';
                          const isSelected = avatarSettings.selectedType === item.type && avatarSettings.selectedId === item.id;
                          const isDefault = defaultAvatarType === item.type && defaultModelId === item.id;

                          return (
                            <TouchableOpacity
                              key={`${item.type}-${item.id}`}
                              style={[
                                styles.avatarOptionContainer,
                                isSelected && styles.selectedAvatarContainer
                              ]}
                              onPress={() => {
                                setCanvasTryOnResult(null); // Clear any previous try-on result
                                setAvatarSettings({ selectedId: item.id, selectedType: item.type });
                                console.log(`Selected ${item.type} avatar:`, item.id);
                              }}
                            >
                              <Image
                                source={
                                  isUserAvatar
                                    ? { uri: (item as any).avatar_url || (item as any).original_image_url }
                                    : (item as any).image
                                }
                                style={styles.avatarOptionImage as ImageStyle}
                                resizeMode="contain"
                              />
                              {isSelected && (
                                <View style={styles.primaryAvatarBadge}>
                                  <Text style={styles.primaryAvatarBadgeText}>Selected</Text>
                                </View>
                              )}
                              {isDefault && (
                                <TouchableOpacity
                                  style={styles.defaultStarBadge}
                                  onPress={() => {
                                    console.log('Default avatar:', item.id);
                                  }}
                                >
                                  <Star size={12} color="#FFD700" fill="#FFD700" />
                                </TouchableOpacity>
                              )}
                              {!isDefault && (
                                <TouchableOpacity
                                  style={styles.setDefaultButton}
                                  onPress={() => {
                                    setDefaultModelId(item.id);
                                    setDefaultAvatarType(item.type);
                                    console.log('Set as default:', item.id);
                                  }}
                                >
                                  <Star size={12} color="#ccc" />
                                </TouchableOpacity>
                              )}
                            </TouchableOpacity>
                          );
                        })}

                        {/* View All Button - Show if more than 4 total avatars */}
                        {hasMore && (
                          <TouchableOpacity
                            style={styles.avatarOptionContainer}
                            onPress={() => {
                              loadAllUserAvatars();
                              setShowAllAvatarsModal(true);
                            }}
                          >
                            <View style={styles.viewAllAvatarBox}>
                              <User size={24} color={colors.primary} />
                              <Text style={styles.viewAllAvatarText}>View All</Text>
                            </View>
                          </TouchableOpacity>
                        )}
                      </>
                    );
                  })()}

                  {/* Show empty state if no avatars at all */}
                  {userAvatars.length === 0 && modelOptions.length === 0 && (
                    <View style={[styles.avatarOptionContainer, styles.selectedAvatarContainer]}>
                      <View style={styles.emptyPersonalAvatarSlot} />
                    </View>
                  )}
                </ScrollView>
              </View>

              {/* NEW: Scene Selector - below unified avatar section */}
              <View style={styles.controlSection}>
                <SceneSelector
                  currentScene={currentScene}
                  onSelectScene={handleSceneChange}
                  isLoading={isGeneratingVariation}
                />
              </View>

              {/* Color variations - NEW: Cascading layer selection */}
              <View style={styles.controlSection}>
                <ColorPicker
                  currentColor={currentColor}
                  onSelectColor={handleColorChange} // Legacy fallback for direct color change
                  onLayerSelect={handleColorChangeForLayer} // NEW: Scoped color change for layers
                  isLoading={isGeneratingVariation}
                  visible={!!canvasTryOnResult} // Show when there's a result to modify
                  availableLayers={availableLayers} // NEW: Pass computed layers for scoped changes
                  expandedColor={selectedColorForExpansion} // NEW: Pass expansion state
                  onColorTap={(color) => setSelectedColorForExpansion(prev => prev === color ? null : color)}
                />
              </View>

              {/* Pose variations */}
              <View style={styles.controlSection}>
                <PoseSelector
                  currentPose={currentPose}
                  onSelectPose={handlePoseChange}
                  isLoading={isGeneratingVariation}
                  visible={hasClothesForTryOn && !!canvasTryOnResult}
                />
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

      {/* View All Avatars Modal */}
      <Modal
        visible={showAllAvatarsModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAllAvatarsModal(false)}
      >
        <View style={styles.modalOverlayFullScreen}>
          <BlurView intensity={95} style={styles.modalBlurView}>
            <View style={styles.allAvatarsModalContainer}>
              {/* Header */}
              <View style={styles.allAvatarsModalHeader}>
                <Heading style={styles.allAvatarsModalTitle}>Your Avatars</Heading>
                <TouchableOpacity
                  style={styles.allAvatarsCloseButton}
                  onPress={() => setShowAllAvatarsModal(false)}
                >
                  <X size={24} color={colors.text.secondary} />
                </TouchableOpacity>
              </View>

              {/* Avatar Grid */}
              {isLoadingAllAvatars ? (
                <View style={styles.allAvatarsLoadingContainer}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={styles.allAvatarsLoadingText}>Loading avatars...</Text>
                </View>
              ) : allUserAvatars.length === 0 ? (
                <View style={styles.allAvatarsEmptyContainer}>
                  <User size={48} color={colors.text.secondary} />
                  <Text style={styles.allAvatarsEmptyTitle}>No Avatars Found</Text>
                  <Text style={styles.allAvatarsEmptyText}>
                    Create your first avatar to get started!
                  </Text>
                </View>
              ) : (
                <ScrollView
                  style={styles.allAvatarsScrollView}
                  contentContainerStyle={styles.allAvatarsScrollContent}
                  showsVerticalScrollIndicator={true}
                >
                  <View style={styles.allAvatarsGrid}>
                    {allUserAvatars.map((avatar) => {
                      // Detect if this is a default model
                      const isDefaultModel = avatar.avatar_type === 'generic' || avatar.metadata?.isDefaultModel || avatar.is_default_model;
                      const avatarType = isDefaultModel ? 'default' : 'user';
                      const isSelected = avatarSettings.selectedId === avatar.id && avatarSettings.selectedType === avatarType;

                      return (
                        <TouchableOpacity
                          key={avatar.id}
                          style={[
                            styles.allAvatarItem,
                            isSelected && styles.allAvatarItemSelected,
                          ]}
                          onPress={() => handleSelectAvatarFromModal(avatar)}
                        >
                          {/* Avatar Image */}
                          <Image
                            source={{ uri: avatar.avatar_url || avatar.original_image_url }}
                            style={styles.allAvatarImage as ImageStyle}
                            resizeMode="cover"
                          />

                          {/* Selected Indicator */}
                          {isSelected && (
                            <View style={styles.allAvatarSelectedBadge}>
                              <Text style={styles.allAvatarSelectedText}>Selected</Text>
                            </View>
                          )}

                        {/* Delete Button - only show for user avatars, not default models */}
                        {!isDefaultModel && (
                          <TouchableOpacity
                            style={styles.allAvatarDeleteButton}
                            onPress={(e) => {
                              e.stopPropagation();
                              handleDeleteAvatar(avatar.id);
                            }}
                          >
                            <Trash2 size={16} color="#fff" />
                          </TouchableOpacity>
                        )}

                        {/* Avatar Info */}
                        <View style={styles.allAvatarInfo}>
                          <Text style={styles.allAvatarDate} numberOfLines={1}>
                            {new Date(avatar.created_at).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </Text>
                        </View>
                      </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              )}
            </View>
          </BlurView>
        </View>
      </Modal>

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

  canvasLoadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },

  canvasLoadingBlur: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },

  canvasLoadingText: {
    marginTop: 8,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
  },
  avatarImage: {
    width: '90%',
    height: '85%',
    borderRadius: 60, // Very dramatic rounded corners - almost pill-shaped
  } as ImageStyle,

  emptyAvatarPlaceholder: {
    width: '90%',
    height: '85%',
    borderRadius: 60,
    borderWidth: 1,
    borderColor: colors.border.light,
    backgroundColor: colors.background.off,
  },
  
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

  resetFloatingButton: {
    right: 75, // Position to the left of the right icon
    backgroundColor: '#f5f5f5',
    borderWidth: 1,
    borderColor: '#e0e0e0',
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

  // NEW: Highlight for pending try-on items
  squareFloatingCardPending: {
    borderWidth: 2,
    borderColor: '#10B981',
    shadowColor: '#10B981',
    shadowOpacity: 0.3,
  },

  // NEW: Badge for new/pending items
  pendingBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: '#10B981',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },

  pendingBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#fff',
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

  avatarControlsContent: {
    paddingBottom: Platform.OS === 'ios' ? 160 : 120,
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

  emptyPersonalAvatarSlot: {
    flex: 1,
    backgroundColor: colors.background.off,
  },

  viewAllAvatarBox: {
    flex: 1,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },

  viewAllAvatarText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
    textAlign: 'center',
  },

  // All Avatars Modal Styles
  modalOverlayFullScreen: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },

  modalBlurView: {
    flex: 1,
  },

  allAvatarsModalContainer: {
    flex: 1,
    backgroundColor: colors.background.main,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    marginTop: 80,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 10,
  },

  allAvatarsModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.light,
  },

  allAvatarsModalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text.primary,
  },

  allAvatarsCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
  },

  allAvatarsLoadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },

  allAvatarsLoadingText: {
    marginTop: 16,
    fontSize: 16,
    color: colors.text.secondary,
  },

  allAvatarsEmptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },

  allAvatarsEmptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    marginTop: 16,
    marginBottom: 8,
  },

  allAvatarsEmptyText: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
  },

  allAvatarsScrollView: {
    flex: 1,
  },

  allAvatarsScrollContent: {
    padding: 16,
  },

  allAvatarsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },

  allAvatarItem: {
    width: (Dimensions.get('window').width - 56) / 3,
    aspectRatio: 0.75,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border.light,
    overflow: 'hidden',
    backgroundColor: colors.background.off,
  },

  allAvatarItemSelected: {
    borderColor: colors.primary,
    borderWidth: 3,
  },

  allAvatarImage: {
    width: '100%',
    height: '100%',
  },

  allAvatarSelectedBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },

  allAvatarSelectedText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
  },

  allAvatarDeleteButton: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  allAvatarInfo: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    padding: 4,
  },

  allAvatarDate: {
    fontSize: 9,
    color: '#fff',
    textAlign: 'center',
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
