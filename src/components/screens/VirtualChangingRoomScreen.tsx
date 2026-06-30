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
  Plus,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Camera as ExpoCamera, useCameraPermissions } from 'expo-camera';
import * as MediaLibrary from 'expo-media-library';
import { ResizeMode, Video } from 'expo-av';
import { useFocusEffect, useNavigation, useRoute, RouteProp, type NavigationProp } from '@react-navigation/native';
import type { RootTabParamList } from '../../types/navigation';
import FeatureTip from '../tutorial/FeatureTip';
import { fashionItemService } from '../../services/fashionItemService';
import SearchScreen from './SearchScreen';
import { wardrobeService } from '../../services/wardrobeService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { garmentPreparationService } from '../../services/garmentPreparationService';
import {
  buildFullImagePreparationRequest,
  type GarmentPreparationRequest,
  type PreparedGarmentAsset,
} from '../../services/garmentPreparationModel';
import { defaultModelService } from '../../services/defaultModelService';
import { useAuth } from '../../contexts/AuthContext';

import { Button } from '../ui/Button';
import { Heading, AppText } from '../ui/Typography';
import { AddItemCard } from '../ui/AddItemCard';
import { AppSpinner } from '../ui/FashionLoader';
import { colors } from '../../constants/colors';
import { useTryOnContext } from '../../contexts/TryOnContext';
import { supabaseEdgeFunctionService } from '../../lib/services/supabaseEdgeFunctionService';
import { getAvatarSourceQualityGate } from '../tryOn/avatarAnalysisState';
import { supabase } from '../../lib/supabase';
import { TryOnResult, TryOnServiceError, TryOnVariation, virtualTryOnService } from '../../services/virtualTryOnService';
import { getTryOnErrorUX, type TryOnErrorAction, type TryOnErrorUX } from '../../lib/tryOnErrors';
import { getVariationAccess, type VariationAccess } from '../../lib/tryOnEntitlements';
import { getBlockedTryOnSafetyItem, getUnsupportedTryOnGarment } from '../../lib/itemSafety';
import { useUsageBalance } from '../../hooks/useUsageBalance';
import { BackgroundTryOnService } from '../../services/backgroundTryOnService';
import { PhotoUploadScreen } from '../tryOn/PhotoUploadScreen';
import LottieLoader from '../common/LottieLoader';
import { detectOutfitSetFromText } from '../../services/itemSetDetection';
import {
  DEFAULT_MODEL_FALLBACK_ID,
  normalizeDefaultModelId,
} from '../../constants/defaultModels';
// NEW: Gemini variation components
import PoseSelector, { FEMALE_DEFAULT_POSE, MALE_DEFAULT_POSE, POSE_PROMPT_DESCRIPTIONS } from '../tryOn/PoseSelector';
import {
  canApplyCanvasVideoRefresh,
  shouldReleaseAutoResume,
  useBringToLife,
} from '../tryOn/useBringToLife';
import {
  CANVAS_VIDEO_CONTENT_SCALE,
  CANVAS_VIDEO_RESIZE_MODE,
  getPlayableCanvasVideoUrl,
  mergeRefreshedCanvasVideoResult,
} from '../tryOn/canvasVideoPresentation';
import { rebuildOutfitFromClothingData } from '../tryOn/rebuildOutfitFromResult';
import { shouldResumePendingVeoResult } from '../../services/videoGenerationRequest';
import SceneSelector from '../tryOn/SceneSelector';
import ColorPicker, { COLOR_SWATCHES, type LayerInfo } from '../tryOn/ColorPicker';
// Removed DEFAULT_MODELS import to fix errors

const { width, height } = Dimensions.get('window');
const TRY_ON_AVATAR_PROMPT_SEEN_KEY = 'hasSeenTryOnAvatarPrompt';
const DEFAULT_AVATAR_SELECTION_KEY = 'tryOnDefaultAvatarSelection';

// Use fashionItemService to load real database items
// Note: wardrobeItems state moved inside component

const TRY_ON_PROCESSING_MESSAGES = [
  'Styling your try-on...',
  'Fitting the item to your model...',
  'Your result will appear in a few seconds...',
  'Preparing your look...',
  'Finishing the final details...',
];

const LONG_TRY_ON_PROCESSING_MESSAGES = [
  'Building a full outfit takes longer.',
  'We’re preserving each piece clearly, so this can take 1-3 minutes.',
  'You can leave this screen and we’ll show the result when it’s ready.',
  'Keeping the full outfit sharp and aligned...',
];

// Avatar creation runs ~35-70s (Gemini 3 Pro 4K gen ~32s each, up to 2 attempts,
// plus analysis/validation/upload). Messages advance on a timer to track the real
// stages and reassure the user during the longer waits. Sequential, not random.
const AVATAR_PROCESSING_MESSAGES = [
  'Analyzing your photo...',
  'Building your avatar in high resolution...',
  'Preserving your face and body shape...',
  'This usually takes about a minute...',
  'Refining the details...',
  'Checking the resemblance...',
  'Almost there — finishing up...',
];
const AVATAR_PROCESSING_MESSAGE_INTERVAL_MS = 9000; // ~9s per message across the window

const TRY_ON_RESULT_POLL_ATTEMPTS = 60; // 60 * 1s = 1 minute foreground wait

const getRandomTryOnProcessingMessageIndex = (currentIndex?: number, messageCount = TRY_ON_PROCESSING_MESSAGES.length) => {
  if (messageCount <= 1) {
    return 0;
  }

  let nextIndex = Math.floor(Math.random() * messageCount);
  while (nextIndex === currentIndex) {
    nextIndex = Math.floor(Math.random() * messageCount);
  }

  return nextIndex;
};

// Sample current outfit state
const initialOutfitState = {
  outfit_set: null,
  tops: null,
  bottoms: null,
  dress: null,
  outerwear: null,
  shoes: null,
  accessories: []
};
const SET_SUPPLEMENTAL_CATEGORIES = ['shoes', 'accessories'];

const ACCESSORY_CATEGORY_ALIASES = [
  'accessory',
  'accessories',
  'bag',
  'bags',
  'purse',
  'handbag',
  'backpack',
  'clutch',
  'tote',
  'satchel',
  'crossbody',
  'messenger',
  'duffle',
  'wallet',
  'jewelry',
  'jewellery',
  'necklace',
  'earring',
  'bracelet',
  'ring',
  'watch',
  'sunglasses',
  'glasses',
  'hat',
  'cap',
  'scarf',
  'belt',
  'glove'
];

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
// Only Sabrina (female) and Carl (male) are surfaced as default models.
// The other model images remain in assets/ but are intentionally not listed.
const modelOptions = [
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
  }
];

const isDefaultModelAvatar = (avatar: any) =>
  avatar?.avatar_type === 'generic' ||
  avatar?.metadata?.isDefaultModel ||
  avatar?.enhancement_metadata?.isDefaultModel ||
  avatar?.is_default_model;

const getDefaultModelConstantId = (avatar: any): string | null => {
  const rawDefaultModelId =
    avatar?.defaultModelId ||
    avatar?.metadata?.defaultModelId ||
    avatar?.enhancement_metadata?.defaultModelId ||
    (typeof avatar?.id === 'string' && avatar.id.startsWith('default-') ? avatar.id : null);

  return rawDefaultModelId ? normalizeDefaultModelId(rawDefaultModelId) : null;
};

type AvatarSelectionType = 'default' | 'user';

const getAvatarDisplayName = (avatar: any, avatarType?: AvatarSelectionType): string => {
  const metadataName = avatar?.metadata?.name || avatar?.enhancement_metadata?.name;
  if (typeof metadataName === 'string' && metadataName.trim()) {
    return metadataName.trim();
  }

  const defaultModelId = getDefaultModelConstantId(avatar);
  const defaultModelName = defaultModelId
    ? modelOptions.find(model => model.id === defaultModelId)?.name
    : null;
  if (defaultModelName) {
    return defaultModelName;
  }

  if (typeof avatar?.name === 'string' && avatar.name.trim()) {
    return avatar.name.trim();
  }

  return avatarType === 'default' || isDefaultModelAvatar(avatar) ? 'Default Model' : 'Custom Avatar';
};

type CachedDefaultAvatarSelection = {
  selectedId: string;
  selectedType: AvatarSelectionType;
  avatarUrl?: string | null;
  originalImageUrl?: string | null;
};

const parseCachedDefaultAvatarSelection = (raw: string | null): CachedDefaultAvatarSelection | null => {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as CachedDefaultAvatarSelection;
    if (
      typeof parsed?.selectedId === 'string' &&
      (parsed.selectedType === 'default' || parsed.selectedType === 'user')
    ) {
      if (parsed.selectedType === 'default') {
        const normalizedSelectedId = normalizeDefaultModelId(parsed.selectedId);
        return {
          ...parsed,
          selectedId: normalizedSelectedId,
          avatarUrl: normalizedSelectedId === parsed.selectedId ? parsed.avatarUrl : null,
          originalImageUrl: normalizedSelectedId === parsed.selectedId ? parsed.originalImageUrl : null,
        };
      }

      return parsed;
    }
  } catch (error) {
    console.warn('Failed to parse cached default avatar selection:', error);
  }

  return null;
};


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
  const { user: authUser, isAuthenticated, getProfile } = useAuth();
  const { data: usageBalance } = useUsageBalance();
  const variationAccess = useMemo<VariationAccess>(() => {
    if (!usageBalance) {
      return { allowed: true };
    }

    return getVariationAccess({
      subscriptionTier: usageBalance.subscriptionTier,
      variationCreditsTotal: usageBalance.variationCreditsTotal,
      variationCreditsUsed: usageBalance.variationCreditsUsed,
    });
  }, [usageBalance]);
  const showLowCreditsBanner =
    !!usageBalance &&
    usageBalance.status === 'critical' &&
    usageBalance.tryOnCreditsRemaining > 0;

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
  const [draftOutfit, setDraftOutfit] = useState(initialOutfitState); // Working outfit selection before apply
  const [pendingItem, setPendingItem] = useState<{
    category: string;
    item: any;
    needsTryOn: boolean; // false if re-adding committed item for color change only
  } | null>(null); // Single item in floating wardrobe (staging area)
  const [selectedColorForExpansion, setSelectedColorForExpansion] = useState<string | null>(null); // Color picker cascade state

  const [avatarSettings, setAvatarSettings] = useState<{
    selectedId: string | null;
    selectedType: AvatarSelectionType;
  }>({
    selectedId: null, // Resolved from saved primary/default avatar to avoid flashing George first
    selectedType: 'default'
  });
  const [defaultModelId, setDefaultModelId] = useState<string | null>(null); // Store user's preferred default model
  const [userAvatars, setUserAvatars] = useState<any[]>([]); // Store user's created avatars - moved up to fix undefined error
  const [userAvatarsLoaded, setUserAvatarsLoaded] = useState(false);
  const [cachedDefaultAvatar, setCachedDefaultAvatar] = useState<CachedDefaultAvatarSelection | null>(null);

  // Operation timeout refs to prevent race conditions
  const initialTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const applyAttemptRef = useRef(0);
  const [defaultAvatarType, setDefaultAvatarType] = useState<'default' | 'user'>('default'); // Track whether default is a model or user avatar
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [showAvatarPrompt, setShowAvatarPrompt] = useState(false);
  const [showPhotoUpload, setShowPhotoUpload] = useState(false);
  const [showOutfitFloatingCard, setShowOutfitFloatingCard] = useState(false);
  const [avatarCreationStep, setAvatarCreationStep] = useState<'prompt' | 'capture' | 'processing' | 'complete'>('prompt');
  const [canvasTryOnResult, setCanvasTryOnResult] = useState<TryOnResult | null>(null);
  const [failedCanvasVideoUrl, setFailedCanvasVideoUrl] = useState<string | null>(null);
  const [preparedResultInput, setPreparedResultInput] = useState<{
    asset: PreparedGarmentAsset;
    request: GarmentPreparationRequest;
  } | null>(null);
  const [isPreparingInput, setIsPreparingInput] = useState(false);
  const [isSavingPreparedInput, setIsSavingPreparedInput] = useState(false);

  // NEW: Gemini variation controls
  const [currentPose, setCurrentPose] = useState("Standing, hands on hips");
  // Profile gender drives the default try-on pose. Female results are baked into
  // the crossed-leg pose; the selector also highlights that pose by default.
  const [profileGender, setProfileGender] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const profile = await getProfile();
        if (cancelled) return;
        const gender = profile?.gender ?? null;
        setProfileGender(gender);
        if (gender === 'female') {
          setCurrentPose(FEMALE_DEFAULT_POSE);
        } else if (gender === 'male') {
          setCurrentPose(MALE_DEFAULT_POSE);
        }
      } catch {
        // Non-fatal: fall back to the existing default highlight + no baked pose.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getProfile]);

  // The pose directive baked into the initial try-on result, keyed by gender.
  // Female → crossed-leg; male → hand-in-pocket; others → none (preserve avatar
  // pose).
  const defaultTryOnPoseDirective =
    profileGender === 'female'
      ? POSE_PROMPT_DESCRIPTIONS[FEMALE_DEFAULT_POSE]
      : profileGender === 'male'
        ? POSE_PROMPT_DESCRIPTIONS[MALE_DEFAULT_POSE]
        : null;
  const [currentScene, setCurrentScene] = useState("Neutral Studio");
  const [currentColor, setCurrentColor] = useState("#FFFFFF");
  const [isGeneratingVariation, setIsGeneratingVariation] = useState(false);
  const [variationStatus, setVariationStatus] = useState<string | null>(null);

  // View All Avatars Modal State
  const [showAllAvatarsModal, setShowAllAvatarsModal] = useState(false);
  const [allUserAvatars, setAllUserAvatars] = useState<any[]>([]);
  const [isLoadingAllAvatars, setIsLoadingAllAvatars] = useState(false);

  // Avatar detail modal — tap a tile to view it large with Change/Delete/Favorite actions
  const [detailAvatar, setDetailAvatar] = useState<{ item: any; type: 'user' | 'default' } | null>(null);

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
  const cachedAvatarSource = cachedDefaultAvatar?.avatarUrl || cachedDefaultAvatar?.originalImageUrl || null;
  const selectedUserAvatarUri =
    selectedUserAvatar?.avatar_url ||
    selectedUserAvatar?.original_image_url ||
    (avatarSettings.selectedType === 'user' && cachedDefaultAvatar?.selectedId === avatarSettings.selectedId
      ? cachedAvatarSource
      : null);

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
  const eligibleCanvasVideoUrl = useMemo(
    () => getPlayableCanvasVideoUrl(canvasTryOnResult),
    [canvasTryOnResult],
  );
  const canvasVideoUrl = eligibleCanvasVideoUrl === failedCanvasVideoUrl
    ? null
    : eligibleCanvasVideoUrl;

  useEffect(() => {
    setFailedCanvasVideoUrl(null);
  }, [canvasTryOnResult?.id, canvasTryOnResult?.result_video_url]);

  // Helper function to infer category from item name (try-on focused)
  const inferCategoryFromName = (itemName: string): string => {
    if (detectOutfitSetFromText({ name: itemName }).isSet) {
      return 'outfit_set';
    }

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
      outfit_set: 'Set',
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
      outfit_set: 'SET',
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

  const getRemoteImageMetrics = useCallback(async (uri: string): Promise<{ width: number; height: number; ratio: number } | null> => {
    if (!uri || !uri.startsWith('http')) {
      return null;
    }

    return new Promise((resolve) => {
      let settled = false;
      const timeoutId = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 1500);

      const finish = (result: { width: number; height: number; ratio: number } | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve(result);
      };

      Image.getSize(
        uri,
        (width, height) => {
          if (!width || !height) {
            finish(null);
            return;
          }

          finish({
            width,
            height,
            ratio: Number((width / height).toFixed(4)),
          });
        },
        () => finish(null)
      );
    });
  }, []);

  // Load wardrobe items for try-on from Supabase
  const loadWardrobeItems = useCallback(async () => {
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
          safetyStatus: item.safety_status,
          safetyReason: item.safety_reason,
          safetyMetadata: item.safety_metadata,
          safetyCheckedAt: item.safety_checked_at,
          brand: item.brand || 'Unknown Brand',
          category: resolvedCategory,
          categoryType: resolvedCategory,
          wardrobeCategoryType: item.category_type,
          supabaseCategoryName: item.supabase_category_name,
          analysisCategory: item.ai_analysis?.category,
          analysisSubCategory: item.ai_analysis?.subCategory,
          // Carried for the dual-reference fit gate: when the original product
          // photo is a clean on-model shot, it can serve as a drape/fit hint
          // alongside the flat-lay.
          photoStyle: item.ai_analysis?.photoStyle,
          photoStyleConfidence: item.ai_analysis?.photoStyleConfidence
        };
      });

      setWardrobeItems(formattedItems);
    } catch (error) {
      console.error('Failed to load wardrobe items from Supabase:', error);
      setWardrobeItems([]); // Fallback to empty array
    }
  }, [authUser?.id]);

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
  }, [loadWardrobeItems]);

  // Reload when screen comes into focus (in case items were added from search)
  useFocusEffect(
    useCallback(() => {
      void loadWardrobeItems();
      // Note: No longer need to check pending results since we display immediately
    }, [loadWardrobeItems])
  );

  // ─── Deep-link from Discover/Search (product or garment) ───
  // Reads route params once per navigation; stages the item via the existing
  // handleTryOnItem path (no new state machinery) and shows a banner so the
  // user understands where the selection came from.
  const tryOnRoute = useRoute<RouteProp<RootTabParamList, 'TryOn'>>();
  const tryOnNavigation = useNavigation<NavigationProp<RootTabParamList>>();
  const [deepLinkBanner, setDeepLinkBanner] = useState<string | null>(null);
  const consumedDeepLinkRef = useRef<string | null>(null);

  useEffect(() => {
    const params = tryOnRoute.params;
    if (!params) return;
    const product = params.product;
    const garment = params.garment;
    const preparation = params.preparation || (
      product?.image
        ? buildFullImagePreparationRequest({
            sourceImageUrl: product.image,
            sourceTitle: product.title,
            sourceType: 'search',
            label: product.title,
          })
        : null
    );
    if (!product && !garment && !preparation) return;

    // Build a stable signature so a re-mount doesn't re-stage the same payload.
    const signature = preparation
      ? `preparation:${preparation.sourceImageUrl}:${preparation.composition}:${JSON.stringify(preparation.selection || null)}`
      : product
      ? `product:${product.id}`
      : garment
        ? `garment:${garment.label}:${garment.sourceImage}`
        : null;
    if (!signature || consumedDeepLinkRef.current === signature) return;
    consumedDeepLinkRef.current = signature;

    if (preparation) {
      let cancelled = false;
      setIsPreparingInput(true);
      // The spinner-backed `preparingInputBanner` already conveys this state,
      // so the duplicate "Preparing:" deep-link banner is intentionally omitted.
      void garmentPreparationService.prepare(preparation)
        .then((asset) => {
          if (cancelled) return;
          const category = preparation.composition === 'single_piece'
            ? preparation.label
            : 'outfit_set';
          handleTryOnItem({
            id: `prepared_${signature}`,
            name: preparation.sourceTitle || preparation.label,
            title: preparation.sourceTitle || preparation.label,
            category,
            image: asset.flatLayUrl,
            flatLayUrl: asset.flatLayUrl,
            flatLayStatus: 'completed',
            preparedAsset: asset,
            preparationRequest: preparation,
            source: preparation.sourceType,
          });
          setPreparedResultInput({ asset, request: preparation });
          // Item is staged in the floating outfit card already, so the
          // "Added to outfit" announcement is redundant — clear the banner.
          setDeepLinkBanner(null);
        })
        .catch((error) => {
          if (!cancelled) {
            Alert.alert(
              'Unable to prepare item',
              error instanceof Error ? error.message : 'Please try again.',
            );
            setDeepLinkBanner(null);
          }
        })
        .finally(() => {
          if (!cancelled) setIsPreparingInput(false);
          (tryOnNavigation as any).setParams({
            product: undefined,
            garment: undefined,
            preparation: undefined,
          });
        });
      return () => {
        cancelled = true;
      };
    } else if (garment) {
      handleTryOnItem({
        id: `garment_${signature}`,
        name: garment.label,
        title: garment.description || garment.label,
        category: garment.kind === 'set' ? 'outfit_set' : garment.label,
        image: garment.sourceImage,
        // bbox is preserved so a downstream crop step can use it; the
        // existing pipeline ignores unknown fields harmlessly.
        bbox: garment.bbox,
        extraction: garment,
        source: 'web',
      });
      setDeepLinkBanner(`Trying on: ${garment.label} from this look`);
    }

    // Clear the route param so a re-focus doesn't re-trigger.
    (tryOnNavigation as any).setParams({ product: undefined, garment: undefined, preparation: undefined });
  }, [tryOnRoute.params, tryOnNavigation]);

  // Edit-in-canvas deep link: load a saved result onto the canvas to keep
  // editing it (composite mode). editNonce makes repeated taps re-fire; the
  // ref guard prevents re-loading on unrelated re-renders/refocus.
  const consumedEditNonceRef = useRef<number | null>(null);
  useEffect(() => {
    const params = tryOnRoute.params;
    const nonce = params?.editNonce;
    if (typeof nonce !== 'number' || !params?.editResult) return;
    if (consumedEditNonceRef.current === nonce) return;
    consumedEditNonceRef.current = nonce;
    // Existing loader: sets canvasTryOnResult + tryOnResults, marks step complete.
    handleTryOnResult(params.editResult);
    // Rebuild the garment slots from the saved result so Pose (gated on
    // hasClothesForTryOn) and Color (needs committedOutfit layers) work — not
    // just Scene. Set both committed + draft equal so no spurious Apply button.
    const rebuiltOutfit = rebuildOutfitFromClothingData(
      (params.editResult as any)?.clothing_item_data,
    );
    setCommittedOutfit(rebuiltOutfit);
    setDraftOutfit(rebuiltOutfit);
    // Clear so a re-focus doesn't re-trigger.
    (tryOnNavigation as any).setParams({ editResult: undefined, editNonce: undefined });
  }, [tryOnRoute.params?.editNonce]);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [mediaPermission, requestMediaPermission] = MediaLibrary.usePermissions();
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [avatarProcessingProgress, setAvatarProcessingProgress] = useState(0);
  const [avatarProcessingMessageIndex, setAvatarProcessingMessageIndex] = useState(0);
  const [imageLoadingStates, setImageLoadingStates] = useState<{[key: string]: boolean}>({}); // Track image loading states

  // Rotate avatar processing messages on a timer while generating (~35-70s window).
  // Sequential, capped at the last message so it doesn't loop back to "Analyzing..."
  // during a long retry.
  useEffect(() => {
    if (avatarCreationStep !== 'processing') {
      setAvatarProcessingMessageIndex(0);
      return;
    }
    const timer = setInterval(() => {
      setAvatarProcessingMessageIndex((current) =>
        Math.min(current + 1, AVATAR_PROCESSING_MESSAGES.length - 1)
      );
    }, AVATAR_PROCESSING_MESSAGE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [avatarCreationStep]);

  // Virtual try-on processing state (moved up to prevent hoisting issues)
  const [isProcessingTryOn, setIsProcessingTryOn] = useState(false);
  const [tryOnResults, setTryOnResults] = useState<TryOnResult | null>(null);
  const canvasTryOnResultIdRef = useRef<string | null>(null);
  canvasTryOnResultIdRef.current = canvasTryOnResult?.id ?? null;

  // Categories for filtering
  const categories = [
    { id: 'all', label: 'All Items', icon: Package },
    { id: 'outfit_set', label: 'Sets', icon: Package },
    { id: 'tops', label: 'Tops', icon: Shirt },
    { id: 'bottoms', label: 'Bottoms', icon: Package },
    { id: 'dress', label: 'Dress', icon: Package },
    { id: 'outerwear', label: 'Outerwear', icon: Package },
    { id: 'shoes', label: 'Shoes', icon: Package },
    { id: 'accessories', label: 'Accessories', icon: Sparkles }
  ];

  const normalizeCategoryId = (category: string | undefined | null): string => {
    if (!category) return '';
    const normalized = category.toLowerCase().trim();

    if (normalized === 'outfit_set' || detectOutfitSetFromText({ name: category }).isSet) {
      return 'outfit_set';
    }

    if (normalized === 'top' || normalized === 'tops' || normalized.includes('shirt') || normalized.includes('blouse')) {
      return 'tops';
    }

    if (
      normalized === 'bottom' ||
      normalized === 'bottoms' ||
      normalized.includes('pant') ||
      normalized.includes('jean') ||
      normalized.includes('trouser') ||
      normalized.includes('short') ||
      normalized.includes('skirt') ||
      normalized.includes('legging')
    ) {
      return 'bottoms';
    }

    if (normalized === 'dress' || normalized === 'dresses' || normalized.includes('gown')) {
      return 'dress';
    }

    if (
      normalized === 'footwear' ||
      normalized === 'shoe' ||
      normalized === 'shoes' ||
      normalized.includes('sneaker') ||
      normalized.includes('boot') ||
      normalized.includes('heel') ||
      normalized.includes('sandal')
    ) {
      return 'shoes';
    }

    if (
      normalized === 'outerwear' ||
      normalized.includes('jacket') ||
      normalized.includes('coat') ||
      normalized.includes('blazer') ||
      normalized.includes('cardigan')
    ) {
      return 'outerwear';
    }

    if (ACCESSORY_CATEGORY_ALIASES.some(alias => normalized === alias || normalized.includes(alias))) {
      return 'accessories';
    }

    return normalized;
  };

  const mapCategoryTypeToTryOnCategory = (categoryType?: string | null): string | undefined => {
    const normalized = normalizeCategoryId(categoryType);
    if (['outfit_set', 'tops', 'bottoms', 'dress', 'outerwear', 'shoes', 'accessories'].includes(normalized)) {
      return normalized;
    }
    return undefined;
  };

  const getItemKey = (item: any): string => {
    if (!item) return '';
    return String(item.id || item.itemId || item.name || item.title || '');
  };

  const getOutfitSignature = (outfit: any): Record<string, any> => ({
    outfit_set: getItemKey(outfit?.outfit_set),
    tops: getItemKey(outfit?.tops),
    bottoms: getItemKey(outfit?.bottoms),
    dress: getItemKey(outfit?.dress),
    outerwear: getItemKey(outfit?.outerwear),
    shoes: getItemKey(outfit?.shoes),
    accessories: Array.isArray(outfit?.accessories)
      ? outfit.accessories.map((item: any) => getItemKey(item)).filter(Boolean).sort()
      : [],
  });

  const areOutfitsEquivalent = (left: any, right: any): boolean => {
    const leftSig = getOutfitSignature(left);
    const rightSig = getOutfitSignature(right);
    return JSON.stringify(leftSig) === JSON.stringify(rightSig);
  };

  const applyItemToOutfit = (baseOutfit: any, category: string, item: any) => {
    const next = { ...baseOutfit };
    const normalizedCategory = normalizeCategoryId(category);

    if (normalizedCategory === 'outfit_set') {
      return {
        ...initialOutfitState,
        outfit_set: item,
        shoes: baseOutfit?.shoes ?? null,
        accessories: Array.isArray(baseOutfit?.accessories) ? baseOutfit.accessories : [],
      };
    }

    if (!SET_SUPPLEMENTAL_CATEGORIES.includes(normalizedCategory)) {
      next.outfit_set = null;
    }
    if (normalizedCategory === 'dress') {
      next.dress = item;
      next.tops = null;
      next.bottoms = null;
      return next;
    }
    if (normalizedCategory === 'tops' || normalizedCategory === 'bottoms') {
      next[normalizedCategory] = item;
      if (next.dress) {
        next.dress = null;
      }
      return next;
    }
    if (normalizedCategory === 'accessories') {
      next.accessories = [item];
      return next;
    }
    next[normalizedCategory || category] = item;
    return next;
  };

  const removeCategoryFromOutfit = (baseOutfit: any, category: string) => {
    const next = { ...baseOutfit };
    const normalizedCategory = normalizeCategoryId(category);
    if (normalizedCategory === 'accessories') {
      next.accessories = [];
      return next;
    }
    next[normalizedCategory || category] = null;
    return next;
  };

  const hasAnyOutfitItems = (outfit: any): boolean => {
    return Object.values(outfit || {}).some((entry: any) => Array.isArray(entry) ? entry.length > 0 : !!entry);
  };

  // Filter items by category using intelligent inference
  const filteredItems = selectedCategory === 'all'
    ? wardrobeItems
    : wardrobeItems.filter(item => {
        const itemName = item.title || item.name || '';
        const normalizedCategory = normalizeCategoryId(selectedCategory);

        const categoryCandidates = [
          inferCategoryFromName(itemName),
          item.category,
          (item as any).wardrobeCategoryType,
          (item as any).supabaseCategoryName,
          (item as any).analysisCategory,
          (item as any).analysisSubCategory,
        ];

        return categoryCandidates.some(candidate => normalizeCategoryId(candidate) === normalizedCategory);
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
    const hasDraft = hasAnyOutfitItems(draftOutfit);
    const hasCommitted = hasAnyOutfitItems(committedOutfit);
    return hasDraft || hasCommitted;
  }, [draftOutfit, committedOutfit]);

  const hasDraftChanges = useMemo(() => {
    return !areOutfitsEquivalent(draftOutfit, committedOutfit);
  }, [draftOutfit, committedOutfit]);

  const showTryOnButton = useMemo(() => {
    return hasDraftChanges && hasAnyOutfitItems(draftOutfit);
  }, [draftOutfit, hasDraftChanges]);

  useEffect(() => {
    setCurrentOutfit(draftOutfit);
  }, [draftOutfit]);

  // NEW: Available layers from committed outfit (for cascading color picker)
  const availableLayers = useMemo(() => {
    const layers: LayerInfo[] = [];
    const orderedCategories = ['outfit_set', 'tops', 'bottoms', 'dress', 'outerwear', 'shoes'];

    orderedCategories.forEach((category) => {
      const item = (committedOutfit as any)[category];
      if (!item) {
        return;
      }

      const itemColor = item.selectedColor || '#FFFFFF';
      layers.push({
        category,
        displayName: getCategoryDisplayName(category),
        currentColor: itemColor,
        isAlreadySelectedColor: itemColor === selectedColorForExpansion
      });
    });

    const accessories = Array.isArray(committedOutfit.accessories) ? committedOutfit.accessories : [];
    accessories.filter(Boolean).forEach((item: any, index: number) => {
      const itemColor = item.selectedColor || '#FFFFFF';
      const itemKey = getItemKey(item) || String(index);

      layers.push({
        category: `accessories:${itemKey}`,
        displayName: item.name || item.title || `Accessory ${index + 1}`,
        currentColor: itemColor,
        isAlreadySelectedColor: itemColor === selectedColorForExpansion
      });
    });

    return layers;
  }, [committedOutfit, selectedColorForExpansion]);

  const resolveOutfitLayer = useCallback((outfit: any, layerKey: string) => {
    if (layerKey.startsWith('accessories:')) {
      const targetKey = layerKey.slice('accessories:'.length);
      const accessories = Array.isArray(outfit?.accessories) ? outfit.accessories : [];

      const itemIndex = accessories.findIndex((item: any, index: number) => {
        const itemKey = getItemKey(item) || String(index);
        return itemKey === targetKey;
      });

      if (itemIndex === -1) {
        return null;
      }

      const item = accessories[itemIndex];
      return {
        layerKey,
        category: 'accessories',
        item,
        itemIndex,
        displayName: item?.name || item?.title || `Accessory ${itemIndex + 1}`
      };
    }

    const item = outfit?.[layerKey];
    if (!item) {
      return null;
    }

    return {
      layerKey,
      category: layerKey,
      item,
      itemIndex: null,
      displayName: item?.name || item?.title || getCategoryDisplayName(layerKey)
    };
  }, []);

  const applyColorToLayer = useCallback((outfit: any, layerKey: string, newColor: string) => {
    const resolvedLayer = resolveOutfitLayer(outfit, layerKey);
    if (!resolvedLayer) {
      return outfit;
    }

    if (resolvedLayer.category === 'accessories' && resolvedLayer.itemIndex !== null) {
      const accessories = Array.isArray(outfit?.accessories) ? [...outfit.accessories] : [];
      accessories[resolvedLayer.itemIndex] = {
        ...accessories[resolvedLayer.itemIndex],
        selectedColor: newColor
      };

      return {
        ...outfit,
        accessories
      };
    }

    return {
      ...outfit,
      [resolvedLayer.category]: {
        ...(outfit?.[resolvedLayer.category] || {}),
        selectedColor: newColor
      }
    };
  }, [resolveOutfitLayer]);

  // Debug logging for button activation
  useEffect(() => {
    console.log('🔴 Try-on button state:', {
      hasClothesForTryOn,
      hasDraftChanges,
      totalSelectedItems,
      isProcessingTryOn,
      isRightSidebarCollapsed,
      isLeftSidebarCollapsed,
      tryOnResults: !!tryOnResults,
      buttonShouldShow: showTryOnButton && !isProcessingTryOn,
      modalVisible: !!tryOnResults
    });
  }, [hasClothesForTryOn, hasDraftChanges, totalSelectedItems, isProcessingTryOn, isRightSidebarCollapsed, isLeftSidebarCollapsed, showTryOnButton, tryOnResults]);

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
      setUserAvatarsLoaded(false);
      const cachedSelection = parseCachedDefaultAvatarSelection(
        await AsyncStorage.getItem(DEFAULT_AVATAR_SELECTION_KEY)
      );

      if (cachedSelection) {
        setCachedDefaultAvatar(cachedSelection);
        setAvatarSettings({
          selectedId: cachedSelection.selectedId,
          selectedType: cachedSelection.selectedType,
        });
        setDefaultAvatarType(cachedSelection.selectedType);
        setDefaultModelId(cachedSelection.selectedId);
      }

      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;

      if (userId) {
        const avatars = await supabaseEdgeFunctionService.getUserAvatars(userId);
        const allAvatars = await supabaseEdgeFunctionService.getAllUserAvatars(userId);
        setAllUserAvatars(allAvatars);

        // Filter out default models (exclude avatars with avatar_type 'generic' and metadata.isDefaultModel)
        const customAvatars = avatars.filter(avatar =>
          !isDefaultModelAvatar(avatar)
        );

        setUserAvatars(customAvatars);

        const primaryAvatar = allAvatars.find(avatar => avatar.is_primary);
        const preferredUserAvatar = customAvatars.find(avatar => avatar.is_primary) || customAvatars[0];
        const defaultModelConstantId = primaryAvatar && isDefaultModelAvatar(primaryAvatar)
          ? getDefaultModelConstantId(primaryAvatar)
          : null;

        const shouldApplyLoadedDefault =
          !avatarSettings.selectedId ||
          avatarSettings.selectedId === DEFAULT_MODEL_FALLBACK_ID ||
          avatarSettings.selectedId === cachedSelection?.selectedId;

        if (shouldApplyLoadedDefault) {
          if (defaultModelConstantId) {
            setAvatarSettings({ selectedId: defaultModelConstantId, selectedType: 'default' });
            setDefaultAvatarType('default');
            setDefaultModelId(defaultModelConstantId);
            console.log('✅ Auto-selected primary default model for try-on:', defaultModelConstantId);
          } else if (preferredUserAvatar) {
            setAvatarSettings({ selectedId: preferredUserAvatar.id, selectedType: 'user' });
            setDefaultAvatarType('user');
            setDefaultModelId(preferredUserAvatar.id);
            console.log('✅ Auto-selected primary user avatar for try-on:', preferredUserAvatar.id);
          } else if (!cachedSelection?.selectedId) {
            setAvatarSettings({ selectedId: DEFAULT_MODEL_FALLBACK_ID, selectedType: 'default' });
            setDefaultAvatarType('default');
            setDefaultModelId(DEFAULT_MODEL_FALLBACK_ID);
          }
        }
      } else {
        setUserAvatars([]);
        setAllUserAvatars([]);
        setAvatarSettings({ selectedId: DEFAULT_MODEL_FALLBACK_ID, selectedType: 'default' });
        setDefaultAvatarType('default');
        setDefaultModelId(DEFAULT_MODEL_FALLBACK_ID);
      }
    } catch (error) {
      console.error('Failed to load user avatars:', error);
    } finally {
      setUserAvatarsLoaded(true);
    }
  };

  const dismissAvatarPrompt = useCallback(async () => {
    try {
      await AsyncStorage.setItem(TRY_ON_AVATAR_PROMPT_SEEN_KEY, 'true');
    } catch (error) {
      console.warn('Failed to persist avatar prompt dismissal:', error);
    } finally {
      setShowAvatarPrompt(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !userAvatarsLoaded || userAvatars.length > 0 || showAvatarPrompt) {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const seen = await AsyncStorage.getItem(TRY_ON_AVATAR_PROMPT_SEEN_KEY);
        if (!cancelled && seen !== 'true') {
          setShowAvatarPrompt(true);
        }
      } catch (error) {
        console.warn('Failed to read avatar prompt state:', error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, showAvatarPrompt, userAvatars.length, userAvatarsLoaded]);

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

  const handleSetDefaultAvatar = async (avatarId: string, avatarType: 'default' | 'user') => {
    try {
      let persistedDefaultAvatarId = avatarId;
      let cachedAvatarUrl: string | null = null;
      let cachedOriginalImageUrl: string | null = null;

      if (avatarType === 'default') {
        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id;

        if (!userId) {
          throw new Error('User not authenticated');
        }

        const defaultModelAvatar = await defaultModelService.getDefaultModelById(userId, avatarId);
        if (!defaultModelAvatar) {
          throw new Error(`Failed to resolve default model avatar: ${avatarId}`);
        }

        await defaultModelService.setDefaultModelAsPrimary(userId, defaultModelAvatar.id);
        persistedDefaultAvatarId = defaultModelAvatar.id;
        cachedAvatarUrl = defaultModelAvatar.avatar_url || null;
        cachedOriginalImageUrl = defaultModelAvatar.original_image_url || null;
      } else {
        const persisted = await virtualTryOnService.setPrimaryAvatar(avatarId);
        if (!persisted) {
          throw new Error(`Failed to persist primary avatar: ${avatarId}`);
        }

        const selectedAvatar = userAvatars.find(avatar => avatar.id === avatarId)
          || allUserAvatars.find(avatar => avatar.id === avatarId);
        cachedAvatarUrl = selectedAvatar?.avatar_url || null;
        cachedOriginalImageUrl = selectedAvatar?.original_image_url || null;
      }

      const cachedSelection: CachedDefaultAvatarSelection = {
        selectedId: avatarId,
        selectedType: avatarType,
        avatarUrl: cachedAvatarUrl,
        originalImageUrl: cachedOriginalImageUrl,
      };
      await AsyncStorage.setItem(DEFAULT_AVATAR_SELECTION_KEY, JSON.stringify(cachedSelection));
      setCachedDefaultAvatar(cachedSelection);
      setDefaultModelId(avatarId);
      setDefaultAvatarType(avatarType);
      setUserAvatars(prev => prev.map(avatar => ({
        ...avatar,
        is_primary: avatarType === 'user' && avatar.id === avatarId,
      })));
      setAllUserAvatars(prev => prev.map(avatar => ({
        ...avatar,
        is_primary: avatarType === 'user'
          ? avatar.id === avatarId
          : avatar.id === persistedDefaultAvatarId || getDefaultModelConstantId(avatar) === avatarId,
      })));
      console.log('✅ Set default avatar:', avatarId, avatarType);
    } catch (error) {
      console.error('Failed to set default avatar:', error);
      Alert.alert('Error', 'Failed to set default avatar. Please try again.');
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
                    attemptAvatarSwitch(defaultModelId || DEFAULT_MODEL_FALLBACK_ID, 'default');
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

  const attemptAvatarSwitch = (nextAvatarId: string, nextAvatarType: 'default' | 'user') => {
    const isSameSelection =
      avatarSettings.selectedId === nextAvatarId &&
      avatarSettings.selectedType === nextAvatarType;
    if (isSameSelection) {
      return;
    }

    const hasSessionState =
      hasAnyOutfitItems(draftOutfit) ||
      hasAnyOutfitItems(committedOutfit) ||
      !!canvasTryOnResult;

    if (!hasSessionState) {
      setCanvasTryOnResult(null);
      setAvatarSettings({ selectedId: nextAvatarId, selectedType: nextAvatarType });
      return;
    }

    Alert.alert(
      'Reset Outfit Required',
      'Switching avatar will reset your staged/applied outfit to prevent identity drift. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset & Switch',
          style: 'destructive',
          onPress: () => {
            handleResetTryOn();
            setAvatarSettings({ selectedId: nextAvatarId, selectedType: nextAvatarType });
          }
        }
      ]
    );
  };

  // Handle selecting an avatar from the modal
  const handleSelectAvatarFromModal = (avatar: any) => {
    // Detect if it's a default model or user avatar
    const isDefaultModel = avatar.avatar_type === 'generic' || avatar.metadata?.isDefaultModel || avatar.is_default_model;
    const selectedType = isDefaultModel ? 'default' : 'user';

    attemptAvatarSwitch(avatar.id, selectedType);
    setShowAllAvatarsModal(false);
    console.log('Selected avatar from modal:', avatar.id, 'Type:', selectedType);
  };

  // One-shot outfit staging workflow
  const handleTryOnItem = (item: any) => {
    console.log('🎯 Item selected for one-shot outfit staging:', {
      id: item.id,
      name: item.name,
      category: item.category,
      brand: item.brand,
      price: item.price,
      image: item.image
    });

    const inferredNameCategory = inferCategoryFromName(item.name || item.title || '');
    const category =
      (inferredNameCategory === 'outfit_set' ? inferredNameCategory : undefined) ||
      mapCategoryTypeToTryOnCategory(item.category) ||
      mapCategoryTypeToTryOnCategory((item as any).wardrobeCategoryType) ||
      mapCategoryTypeToTryOnCategory((item as any).supabaseCategoryName) ||
      inferredNameCategory;
    const stagedItem = {
      ...item,
      category
    };
    const nextDraft = applyItemToOutfit(draftOutfit, category, stagedItem);
    const draftChanged = !areOutfitsEquivalent(nextDraft, committedOutfit);

    setDraftOutfit(nextDraft);
    setPendingItem({
      category,
      item: stagedItem,
      needsTryOn: draftChanged
    });
    setShowOutfitFloatingCard(true);

    console.log('✅ Item staged in outfit draft:', {
      category,
      itemName: item.name,
      draftChanged,
      draftSignature: getOutfitSignature(nextDraft)
    });
  };

  // NEW: Remove item with pending vs committed logic
  const handleRemoveItem = (category: string) => {
    console.log('🗑️ Removing item from category:', category);
    const nextDraft = removeCategoryFromOutfit(draftOutfit, category);
    const draftChanged = !areOutfitsEquivalent(nextDraft, committedOutfit);

    setDraftOutfit(nextDraft);
    if (pendingItem?.category === category) {
      setPendingItem(null);
    }
    setShowOutfitFloatingCard(hasAnyOutfitItems(nextDraft));

    if (!hasAnyOutfitItems(nextDraft) && !hasAnyOutfitItems(committedOutfit)) {
      setCanvasTryOnResult(null);
      setTryOnResults(null);
      setSelectedColorForExpansion(null);
    }

    console.log('✅ Category removed from draft outfit:', {
      category,
      draftChanged,
      draftSignature: getOutfitSignature(nextDraft)
    });
  };

  // Reset all try-on state and clear canvas
  const handleResetTryOn = () => {
    console.log('🔄 Resetting try-on screen - clearing all state');

    // Clear committed outfit
    setCommittedOutfit(initialOutfitState);
    setDraftOutfit(initialOutfitState);

    // Clear pending item
    setPendingItem(null);

    // Clear canvas results
    setCanvasTryOnResult(null);
    setTryOnResults(null);
    setPreparedResultInput(null);

    // Reset UI states
    setShowOutfitFloatingCard(false);
    setSelectedColorForExpansion(null);

    // Clear processing states
    setIsProcessingTryOn(false);
    setShowTryOnLoadingModal(false);
    setTryOnStep('idle');
    applyAttemptRef.current = 0;

    console.log('✅ Try-on screen reset complete');
  };

  const handleSavePreparedResultInput = async () => {
    if (!preparedResultInput || isSavingPreparedInput) return;
    setIsSavingPreparedInput(true);
    try {
      const result = await searchItemToWardrobeService.savePreparedGarment(
        preparedResultInput.asset,
        preparedResultInput.request,
      );
      if (result.success) {
        // Success is self-evident from the button vanishing — no blocking
        // dialog. Clearing the prepared input unmounts the "Add to Wardrobe"
        // pill (its render is gated on preparedResultInput).
        setPreparedResultInput(null);
      } else {
        // Keep the failure dialog and leave the button so the user can retry.
        Alert.alert('Unable to Add Item', result.message);
      }
    } catch (error) {
      Alert.alert('Unable to Add Item', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setIsSavingPreparedInput(false);
    }
  };

  // NEW: Handle color change for specific layer in composite outfit
  const handleColorChangeForLayer = async (newColor: string, targetLayerKey: string) => {
    const resolvedLayer = resolveOutfitLayer(committedOutfit, targetLayerKey);

    console.log('🎨 Color change requested for layer:', {
      layerKey: targetLayerKey,
      category: resolvedLayer?.category,
      newColor,
      colorName: getColorName(newColor)
    });

    if (!resolvedLayer?.item) {
      console.warn('⚠️ Target layer not found in committed outfit:', targetLayerKey);
      Alert.alert(
        'Layer Not Found',
        'That item is no longer in your outfit.'
      );
      return;
    }

    const { category: targetCategory, item: targetItem, displayName } = resolvedLayer;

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

    if (isGeneratingVariation) {
      return;
    }

    if (!ensureVariationAccess()) {
      return;
    }

    console.log('🚀 Generating scoped color variation:', {
      baseResultId: canvasTryOnResult.id,
      targetCategory,
      targetItemName: targetItem.name || targetItem.title,
      newColor,
      colorName: getColorName(newColor)
    });

    // Show variation loading overlay (matches pose/scene change UX)
    setIsGeneratingVariation(true);
    setVariationStatus(`Changing ${displayName.toLowerCase()} to ${getColorName(newColor)}...`);
    setIsLeftSidebarCollapsed(true);
    setIsRightSidebarCollapsed(true);

    try {
      // Generate color variation with target category scope
      const updatedResult = await virtualTryOnService.generateColorVariation(
        canvasTryOnResult.id,
        newColor,
        {
          colorName: getColorName(newColor), // Color name for display
          targetCategory, // Scope color change to this category only
          targetItemId: targetItem.id,
          targetItemName: targetItem.name || targetItem.title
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
      setCommittedOutfit(prev => applyColorToLayer(prev, targetLayerKey, newColor));
      setDraftOutfit(prev => applyColorToLayer(prev, targetLayerKey, newColor));

      // If pending item matches this item, update it too
      if (pendingItem && getItemKey(pendingItem.item) === getItemKey(targetItem)) {
        setPendingItem(prev => prev ? {
          ...prev,
          item: {
            ...prev.item,
            selectedColor: newColor
          }
        } : null);
      }

      // Hide variation loading overlay
      setIsGeneratingVariation(false);
      setVariationStatus(null);

      console.log('✅ Color change complete for layer:', {
        category: targetCategory,
        newColor: getColorName(newColor)
      });

    } catch (error) {
      console.error('❌ Color variation error:', error);

      // Reset variation loading overlay
      setIsGeneratingVariation(false);
      setVariationStatus(null);

      Alert.alert(
        'Color Change Failed',
        `Failed to change ${displayName.toLowerCase()} color. Please try again.`,
        [{ text: 'OK' }]
      );
    }
  };

  // Additional virtual try-on state (isProcessingTryOn and tryOnResults moved up earlier)
  const [showTryOnLoadingModal, setShowTryOnLoadingModal] = useState(false);
  const [isLoadingModalMinimized, setIsLoadingModalMinimized] = useState(false);
  const [isLongTryOnPath, setIsLongTryOnPath] = useState(false);
  const [tryOnStep, setTryOnStep] = useState<'idle' | 'validating_avatar' | 'processing_image' | 'generating_video' | 'finalizing' | 'complete'>('idle');
  const [tryOnProcessingMessageIndex, setTryOnProcessingMessageIndex] = useState(0);
  const activeTryOnProcessingMessages = isLongTryOnPath
    ? LONG_TRY_ON_PROCESSING_MESSAGES
    : TRY_ON_PROCESSING_MESSAGES;
  const tryOnPulseOpacity = useRef(new Animated.Value(0.55)).current;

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

  useEffect(() => {
    if (!showTryOnLoadingModal) {
      return;
    }

    setTryOnProcessingMessageIndex(getRandomTryOnProcessingMessageIndex(undefined, activeTryOnProcessingMessages.length));

    const messageTimer = setInterval(() => {
      setTryOnProcessingMessageIndex((current) =>
        getRandomTryOnProcessingMessageIndex(current, activeTryOnProcessingMessages.length)
      );
    }, 5200);

    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(tryOnPulseOpacity, {
          toValue: 0.32,
          duration: 950,
          useNativeDriver: true,
        }),
        Animated.timing(tryOnPulseOpacity, {
          toValue: 0.82,
          duration: 950,
          useNativeDriver: true,
        }),
      ])
    );

    pulseAnimation.start();

    return () => {
      clearInterval(messageTimer);
      pulseAnimation.stop();
      tryOnPulseOpacity.setValue(0.55);
    };
  }, [showTryOnLoadingModal, tryOnPulseOpacity, activeTryOnProcessingMessages.length]);
  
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
    console.log('🎯 Handling try-on result:', {
      id: tryOnResult?.id,
      status: tryOnResult?.processing_status,
      hasImage: !!tryOnResult?.result_image_url,
      imageUrlPrefix: tryOnResult?.result_image_url?.substring?.(0, 80),
      timestamp: new Date().toISOString(),
    });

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

  // Routes a structured try-on error UX to native Alert and dispatches its action.
  // Defined as a function declaration so handleVirtualTryOn (which calls it inside
  // its catch blocks) can reference it regardless of source order.
  function presentTryOnError(ux: TryOnErrorUX) {
    const deferToProfile = () => {
      // Existing TryOnContext signals — Profile tab gets a red badge and
      // ProfileScreen.loadTryOnResults() will pick up the saved row on focus.
      setShowProfileBadge(true);
      setProfileBadgeCount(profileBadgeCount + 1);
    };

    const dispatch = (action: TryOnErrorAction) => {
      switch (action.kind) {
        case 'open_paywall':
          openUpgradePaywall();
          return;
        case 'retry':
          void handleVirtualTryOn();
          return;
        case 'change_photo':
          Alert.alert(
            'Use a different photo',
            'Open your Profile to upload a new avatar photo, then try again.'
          );
          return;
        case 'defer_to_profile':
          deferToProfile();
          return;
        case 'wait':
        case 'dismiss':
        default:
          return;
      }
    };

    const buttons: Array<{ text: string; onPress: () => void; style?: 'cancel' }> = [
      { text: ux.primary.label, onPress: () => dispatch(ux.primary.action) },
    ];
    if (ux.secondary) {
      buttons.push({
        text: ux.secondary.label,
        style: 'cancel',
        onPress: () => dispatch(ux.secondary!.action),
      });
    }
    Alert.alert(ux.title, ux.body, buttons);
  }

  // Routes an "Upgrade" tap to the real in-app paywall (ProfileScreen's
  // SettingsModal subscription screen, which runs the IAP purchase flow).
  // Purchases must happen in-app, so we navigate rather than opening the
  // external marketing site. The nonce makes repeated taps re-fire.
  function openUpgradePaywall() {
    tryOnNavigation.navigate('Profile', { openSubscription: Date.now() });
  }

  // Kept for existing call sites; now delegates to the in-app paywall.
  function openPricingPage() {
    openUpgradePaywall();
  }

  const ensureVariationAccess = useCallback(() => {
    if (variationAccess.allowed === true) {
      return true;
    }

    const blockedAccess = variationAccess as Extract<VariationAccess, { allowed: false }>;

    Alert.alert(
      blockedAccess.title,
      blockedAccess.message,
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Upgrade', onPress: openPricingPage },
      ],
    );
    return false;
  }, [variationAccess]);

  // After a video is generated, re-fetch the result so the canvas reflects it.
  // Guarded on the id still matching so we don't clobber a different result the
  // user may have navigated to in the meantime.
  const refreshCanvasResultVideo = useCallback(async () => {
    const id = canvasTryOnResultIdRef.current;
    if (!id) return;
    try {
      const refreshed = await virtualTryOnService.getTryOnResult(id);
      if (refreshed && canApplyCanvasVideoRefresh(id, canvasTryOnResultIdRef.current, refreshed.id)) {
        setCanvasTryOnResult(current =>
          current?.id === id
            ? mergeRefreshedCanvasVideoResult(current, refreshed)
            : current,
        );
      }
    } catch (err) {
      console.warn('Bring-to-life refresh failed', err);
    }
  }, []);

  const {
    bringToLife,
    isGeneratingVideo: isCanvasVideoLoading,
    progressLabel: canvasVideoProgressLabel,
  } = useBringToLife({
    onUpgrade: openUpgradePaywall,
    onVideoGenerated: refreshCanvasResultVideo,
    showSuccessAlert: false,
  });
  const handleCanvasBringToLife = useCallback(() => {
    const result = canvasTryOnResult;
    if (!result?.result_image_url || isCanvasVideoLoading) return;
    setIsLeftSidebarCollapsed(true);
    setIsRightSidebarCollapsed(true);
    setFailedCanvasVideoUrl(null);
    void bringToLife({
      resultId: result.id,
      imageUrl: result.result_image_url,
    });
  }, [bringToLife, canvasTryOnResult, isCanvasVideoLoading]);
  const resumedVideoIdsRef = useRef(new Set<string>());

  useEffect(() => {
    const result = canvasTryOnResult;
    if (!result || !shouldResumePendingVeoResult(result, resumedVideoIdsRef.current)) return;
    const controller = new AbortController();
    resumedVideoIdsRef.current.add(result.id);
    void bringToLife({
      resultId: result.id,
      imageUrl: result.result_image_url ?? null,
      resumeOnly: true,
      signal: controller.signal,
    }).then((outcome) => {
      if (shouldReleaseAutoResume(outcome)) resumedVideoIdsRef.current.delete(result.id);
    });
    return () => controller.abort();
  }, [
    canvasTryOnResult?.id,
    canvasTryOnResult?.processing_metadata?.video_generation_status,
    canvasTryOnResult?.processing_metadata?.veo_operation_name,
    bringToLife,
  ]);

  // One-shot outfit apply: stage all categories first, then run a single generation
  const handleVirtualTryOn = async () => {
    const applyStartedAt = Date.now();
    const logTryOnTiming = (stage: string, data: Record<string, unknown> = {}) => {
      console.log('⏱️ Try-on timing:', {
        stage,
        elapsedMs: Date.now() - applyStartedAt,
        timestamp: new Date().toISOString(),
        ...data,
      });
    };

    if (!showTryOnButton) {
      console.warn('⚠️ Apply outfit blocked - no staged draft changes');
      return;
    }

    if (!hasAnyOutfitItems(draftOutfit)) {
      Alert.alert('No Outfit Selected', 'Select at least one item before applying outfit.');
      return;
    }
    const draftSnapshot: any = {
      ...draftOutfit,
      accessories: Array.isArray(draftOutfit.accessories) ? [...draftOutfit.accessories] : []
    };

    const outfitCategoriesInOrder = ['outfit_set', 'dress', 'tops', 'bottoms', 'outerwear', 'shoes', 'accessories'];
    const categoryTypeMap: Record<string, string> = {
      outfit_set: 'outfit_set',
      tops: 'tops',
      bottoms: 'bottoms',
      dress: 'dresses',
      outerwear: 'outerwear',
      shoes: 'shoes',
      accessories: 'accessories'
    };

    const preflightItems = outfitCategoriesInOrder.flatMap(category => {
      const value = (draftSnapshot as any)[category];
      if (category !== 'accessories') {
        return value ? [value] : [];
      }
      return Array.isArray(value) ? value.filter(Boolean) : value ? [value] : [];
    });
    const blockedPreflightItem =
      getBlockedTryOnSafetyItem(preflightItems) ||
      preflightItems.map(item => getUnsupportedTryOnGarment(item)).find(Boolean);
    const isLongPathRequest =
      preflightItems.length > 1 ||
      preflightItems.some((item: any) => {
        const category = item?.categoryType || item?.category || item?.wardrobeCategoryType || item?.name || item?.title;
        return normalizeCategoryId(category) === 'outfit_set';
      });

    if (blockedPreflightItem) {
      presentTryOnError(
        getTryOnErrorUX(
          'WARDROBE_ITEM_BLOCKED',
          422,
          `${blockedPreflightItem.name} can't be processed for virtual try-on. Choose a different clothing item.`
        )
      );
      return;
    }

    applyAttemptRef.current += 1;
    const attemptNumber = applyAttemptRef.current;

    // Composite try-on: reuse previous result as base when only adding new items
    const hasRemovals = Object.keys(committedOutfit).some(cat => {
      if (cat === 'accessories') return false;
      const was = (committedOutfit as any)[cat];
      const now = (draftSnapshot as any)[cat];
      return !!was && !now;
    });

    let isComposite = !!canvasTryOnResult?.result_image_url
      && hasAnyOutfitItems(committedOutfit)
      && !hasRemovals;

    console.log('🚀 Applying outfit:', {
      attemptNumber,
      isComposite,
      hasRemovals,
      baseImagePolicy: isComposite ? 'composite_canvas' : 'original_avatar',
      draftSignature: getOutfitSignature(draftSnapshot)
    });
    logTryOnTiming('apply_pressed', {
      attemptNumber,
      isComposite,
      selectedType: avatarSettings.selectedType,
      preflightItemCount: preflightItems.length,
    });

    setIsProcessingTryOn(true);
    setIsLongTryOnPath(isLongPathRequest);
    setShowTryOnLoadingModal(true);
    setTryOnStep('validating_avatar');
    setTryOnCurrentStep(isLongPathRequest ? 'Building full outfit...' : 'Applying staged outfit...');

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id || 'anonymous-user';
      logTryOnTiming('session_loaded', { hasUser: !!session?.user });

      let avatarId: string;
      let avatarUrl: string = '';
      const selectedAvatarId = avatarSettings.selectedType === 'default'
        ? normalizeDefaultModelId(avatarSettings.selectedId)
        : avatarSettings.selectedId || DEFAULT_MODEL_FALLBACK_ID;

      if (avatarSettings.selectedType === 'user' && avatarSettings.selectedId) {
        avatarId = avatarSettings.selectedId;
        const selectedAvatar = userAvatars.find(avatar => avatar.id === avatarSettings.selectedId);
        avatarUrl = selectedAvatar?.avatar_url || selectedAvatar?.original_image_url || '';
      } else {
        console.log('🔄 Resolving default model through service:', selectedAvatarId);
        const defaultModelAvatar = await defaultModelService.getDefaultModelById(userId, selectedAvatarId);

        if (!defaultModelAvatar) {
          throw new Error(`Failed to create or get default model: ${selectedAvatarId}`);
        }

        avatarId = defaultModelAvatar.id;
        avatarUrl = defaultModelAvatar.avatar_url || defaultModelAvatar.original_image_url || '';
        console.log('✅ Resolved default model for try-on:', avatarId);
      }
      logTryOnTiming('avatar_resolved', {
        avatarId,
        selectedType: avatarSettings.selectedType,
        hasAvatarUrl: !!avatarUrl,
      });

      // In composite mode, override avatarUrl with previous canvas result
      if (isComposite) {
        avatarUrl = canvasTryOnResult!.result_image_url;
        console.log('🎨 Composite try-on: using previous result as base image');
      }

      let outfitEntries: Array<{ category: string; item: any }> = [];
      outfitCategoriesInOrder.forEach(category => {
        const value = (draftSnapshot as any)[category];
        if (category === 'accessories') {
          if (Array.isArray(value)) {
            value.filter(Boolean).forEach((accessory: any) => {
              outfitEntries.push({ category, item: accessory });
            });
          } else if (value && typeof value === 'object') {
            outfitEntries.push({ category, item: value });
          }
          return;
        }
        if (value) {
          outfitEntries.push({ category, item: value });
        }
      });

      // In composite mode, only send new/changed items not already on the canvas
      if (isComposite) {
        outfitEntries = outfitEntries.filter(({ category, item }) => {
          const committedItem = (committedOutfit as any)[category];
          if (!committedItem) return true;
          return getItemKey(committedItem) !== getItemKey(item);
        });

        if (outfitEntries.length === 0) {
          console.log('No new items to apply in composite mode, skipping');
          setIsProcessingTryOn(false);
          setShowTryOnLoadingModal(false);
          return;
        }
      }

      if (outfitEntries.length === 0) {
        throw new Error('No outfit items available for try-on');
      }
      logTryOnTiming('outfit_entries_resolved', { outfitEntryCount: outfitEntries.length });

      const requestedItems = outfitEntries.map(({ item }) => item);
      const blockedSafetyItem =
        getBlockedTryOnSafetyItem(requestedItems) ||
        requestedItems.map(item => getUnsupportedTryOnGarment(item)).find(Boolean);
      if (blockedSafetyItem) {
        const requestError: any = new Error(
          `${blockedSafetyItem.name} can't be processed for virtual try-on. Choose a different clothing item.`
        );
        requestError.code = 'WARDROBE_ITEM_BLOCKED';
        requestError.status = 422;
        throw requestError;
      }

      const selectedItems = await Promise.all(outfitEntries.map(async ({ category, item }) => {
        const flatLayStatus = item?.flatLayStatus || item?.flat_lay_processing_status;
        const flatLayUrl = item?.flatLayUrl || item?.flat_lay_url;
        const hasFlatLay = flatLayStatus === 'completed' && !!flatLayUrl;
        const inputSource: 'flat_lay' | 'original' = hasFlatLay ? 'flat_lay' : 'original';
        const resolvedImageUrl = hasFlatLay
          ? flatLayUrl
          : item?.originalImage || item?.image || item?.imageUrl || item?.image_url || null;

        if (!resolvedImageUrl) {
          throw new Error(`No garment image available for ${item?.name || item?.title || category}`);
        }

        const itemId = item?.id || `${category}-${Date.now()}`;
        const tryOnImageUrl = await searchItemToWardrobeService.ensureTryOnImageUrl(
          resolvedImageUrl,
          itemId,
        );

        if (!tryOnImageUrl) {
          throw new Error(`${item?.name || item?.title || 'This item'} image is no longer available for try-on.`);
        }

        const inputDimensions = await getRemoteImageMetrics(tryOnImageUrl);
        const normalizedCategory = categoryTypeMap[category] || category;

        // Dual-reference fit gate. When the primary try-on image is the flat-lay,
        // the original product photo can be sent as a secondary FIT reference
        // (drape/length/silhouette). Conditions:
        //   1. a flat-lay is the primary image (otherwise the original already IS
        //      the primary, so there is no distinct second image), and
        //   2. the original is a DISTINCT image from the flat-lay, and
        //   3. the original is NOT explicitly a non-model presentation.
        //
        // IMPORTANT: photoStyle is only populated by the vision-analysis path
        // (uploads / wardrobe analysis); fashion-search NEVER sets it. So a
        // SEARCH item's product photo (which is on-model by definition) has an
        // undefined photoStyle. We therefore treat photoStyle as a NEGATIVE
        // signal only: a missing/unknown value PASSES (covers search items), and
        // we exclude solely when it is explicitly a flat/hanger/folded/closeup
        // shot. Otherwise the most common case (try on a search result) would be
        // silently disabled.
        let referenceImageUrl: string | null = null;
        const originalImageUrl = item?.originalImage || item?.image_url || null;
        const photoStyle = item?.photoStyle;
        const nonModelStyles = ['flat_lay', 'hanger', 'folded', 'detail_closeup'];
        const isExplicitlyNonModel = !!photoStyle && nonModelStyles.includes(photoStyle);
        const originalIsDistinct = !!originalImageUrl && originalImageUrl !== flatLayUrl;
        const referenceEligible = hasFlatLay && originalIsDistinct && !isExplicitlyNonModel;

        if (referenceEligible) {
          const ensuredReferenceUrl = await searchItemToWardrobeService.ensureTryOnImageUrl(
            originalImageUrl as string,
            `${itemId}-ref`,
          );
          // Reference attachment is best-effort; if the URL can't be ensured we
          // simply omit it and proceed with the flat-lay only.
          if (ensuredReferenceUrl && ensuredReferenceUrl !== tryOnImageUrl) {
            referenceImageUrl = ensuredReferenceUrl;
          }
        }

        // Visible gate diagnostic so the dual-reference decision is observable
        // in the Metro/device console without needing edge-function logs.
        console.log('🧵 [dual-ref gate]', {
          item: item?.name || item?.title || category,
          hasFlatLay,
          inputSource,
          photoStyle: photoStyle ?? '(none)',
          isExplicitlyNonModel,
          originalIsDistinct,
          referenceEligible,
          flatLayUrl: flatLayUrl ? `${String(flatLayUrl).slice(0, 60)}…` : null,
          originalImageUrl: originalImageUrl ? `${String(originalImageUrl).slice(0, 60)}…` : null,
          referenceAttached: !!referenceImageUrl,
        });

        return {
          category,
          categoryType: normalizedCategory,
          imageUrl: tryOnImageUrl,
          name: item?.name || item?.title || 'Clothing Item',
          itemId,
          price: item?.price,
          brand: item?.brand || 'Unknown Brand',
          inputSource,
          inputDimensions: inputDimensions || undefined,
          preparedAsset: item?.preparedAsset,
          preparationRequest: item?.preparationRequest,
          referenceImageUrl,
          referenceRole: referenceImageUrl ? ('fit_reference' as const) : null,
        };
      }));

      console.log('🎬 Draft outfit prepared for one-shot apply:', selectedItems.map(item => ({
        name: item.name,
        category: item.category,
        imageSource: item.inputSource,
        dimensions: item.inputDimensions || null,
      })));
      logTryOnTiming('selected_items_prepared', {
        selectedItemCount: selectedItems.length,
        sources: selectedItems.map(item => item.inputSource),
      });

      const isUserAvatar = avatarSettings.selectedType === 'user';
      const requestMetadata = {
        baseImagePolicy: isComposite ? 'composite_canvas' : 'original_avatar',
        session_avatar_id: avatarId,
        workflow_mode: 'one_shot_outfit',
        identity_lock_enabled: isUserAvatar,
        identity_lock_threshold: 0.85,
        attempt_number: attemptNumber,
        isComposite,
        selectedAvatar: {
          avatarId,
          selectedType: avatarSettings.selectedType,
        },
        garment_inputs: selectedItems.map(item => ({
          itemId: item.itemId,
          category: item.category,
          source: item.inputSource,
          width: item.inputDimensions?.width ?? null,
          height: item.inputDimensions?.height ?? null,
          ratio: item.inputDimensions?.ratio ?? null,
          prepared_asset: item.preparedAsset ?? null,
          preparation_request: item.preparationRequest ?? null,
        })),
      };

      // Skip the identity-lock validator for stock default models; they are not
      // user-uploaded photos, so "did Gemini draw a different person?" can't
      // betray the user's own identity. This drops 3-8s per try-on for the
      // common default-model path while preserving the validator for user
      // avatars where identity drift would actually break trust.
      const result = await virtualTryOnService.startVirtualTryOn({
        avatarId,
        avatarUrl,
        workflowMode: 'one_shot_outfit',
        identityLock: {
          enabled: isUserAvatar,
          strict: isUserAvatar,
          minConfidence: 0.85
        },
        poseDirective: defaultTryOnPoseDirective,
        debugMetadata: requestMetadata,
        clothingItems: selectedItems.map(item => ({
          id: item.itemId,
          image: item.imageUrl,
          imageUrl: item.imageUrl,
          name: item.name,
          category: item.category,
          categoryType: (item.categoryType || item.category) as any,
          inputSource: item.inputSource,
          inputDimensions: item.inputDimensions,
          preparedAsset: item.preparedAsset,
          preparationRequest: item.preparationRequest,
          referenceImageUrl: item.referenceImageUrl,
          referenceRole: item.referenceRole,
        })),
        tryOnMode: selectedItems.length > 1 ? 'outfit' : 'single'
      });
      logTryOnTiming('edge_function_returned', {
        success: result.success,
        tryonResultId: result.tryonResultId,
        background: result.background,
        processingStatus: result.processingStatus,
      });

      if (!result.success) {
        const requestError: any = new Error(result.error || result.message || 'Failed to start virtual try-on');
        if (result.errorCode) {
          requestError.code = result.errorCode;
        }
        if (result.errorStatus) {
          requestError.status = result.errorStatus;
        }
        throw requestError;
      }
      if (!result.tryonResultId) {
        throw new Error('Try-on request did not return a result ID');
      }

      console.log('🎯 One-shot apply request submitted successfully:', result.tryonResultId);
      setTryOnCurrentStep(result.background ? 'Generating your try-on...' : 'Fetching result from database...');

      try {
        console.log('📥 Waiting for try-on result:', {
          tryonResultId: result.tryonResultId,
          background: result.background,
          processingStatus: result.processingStatus,
        });
        const dbResult = result.background || result.processingStatus === 'processing'
          ? await virtualTryOnService.pollTryOnResult(result.tryonResultId, TRY_ON_RESULT_POLL_ATTEMPTS)
          : await virtualTryOnService.getTryOnResult(result.tryonResultId);
        logTryOnTiming('db_result_returned', {
          found: !!dbResult,
          status: dbResult?.processing_status,
          hasImage: !!dbResult?.result_image_url,
          resultId: dbResult?.id,
        });

        if (dbResult && dbResult.result_image_url) {
          handleTryOnResult({
            ...dbResult,
            clothing_item_data: dbResult.clothing_item_data || selectedItems,
          });
          setCommittedOutfit(draftSnapshot);
          setPendingItem(null);
          setShowOutfitFloatingCard(false);
          console.log('✅ One-shot outfit apply completed and committed');
        } else if (dbResult?.processing_status === 'failed') {
          const metadata = dbResult.processing_metadata || {};
          const asyncJob = metadata.async_job || {};
          const requestError: any = new Error(asyncJob.error || 'Try-on processing failed');
          if (asyncJob.code) {
            requestError.code = asyncJob.code;
          }
          if (asyncJob.http_status) {
            requestError.status = asyncJob.http_status;
          }
          throw requestError;
        } else {
          const requestError: any = new Error('Try-on is taking longer than expected.');
          requestError.code = 'EDGE_FUNCTION_TIMEOUT';
          requestError.status = 504;
          throw requestError;
        }
      } catch (error) {
        console.error('❌ Error fetching one-shot try-on result:', error);
        setIsProcessingTryOn(false);
        setContextIsProcessing(false);
        setShowTryOnLoadingModal(false);
        setIsLoadingModalMinimized(false);
        const anyError = error as { code?: unknown; status?: unknown } | null | undefined;
        const code = typeof anyError?.code === 'string' ? anyError.code : 'EDGE_FUNCTION_TIMEOUT';
        const status = typeof anyError?.status === 'number' ? anyError.status : 504;
        const fallback = error instanceof Error ? error.message : undefined;
        presentTryOnError(getTryOnErrorUX(code, status, fallback));
      }
    } catch (error) {
      // The service can throw two shapes:
      //   1) TryOnServiceError instance (when service detects a known condition)
      //   2) Plain Error with ad-hoc `.code` / `.status` set on the caller side
      //      (see line ~1618 where requestError.code = result.errorCode is assigned)
      // Both must be unwrapped the same way.
      const anyError = error as { code?: unknown; status?: unknown } | null | undefined;
      const code =
        typeof anyError?.code === 'string' ? anyError.code : undefined;
      const status =
        typeof anyError?.status === 'number' ? anyError.status : undefined;
      const fallback =
        error instanceof Error ? error.message : undefined;
      const ux = getTryOnErrorUX(code, status, fallback);

      if (code === 'GEMINI_CONTENT_BLOCKED' || code === 'WARDROBE_ITEM_BLOCKED') {
        console.warn('Try-on blocked for clothing item safety:', code);
      } else {
        console.error('Virtual try-on error:', error);
      }

      if (initialTimeoutRef.current) {
        clearTimeout(initialTimeoutRef.current);
        initialTimeoutRef.current = null;
      }
      if (pollTimeoutRef.current) {
        clearTimeout(pollTimeoutRef.current);
        pollTimeoutRef.current = null;
      }

      setIsProcessingTryOn(false);
      setContextIsProcessing(false);
      setTryOnStep('idle');
      setShowTryOnLoadingModal(false);
      setIsLoadingModalMinimized(false);

      presentTryOnError(ux);

      console.log('Enhanced error details:', { code, status, fallback, full: error });
    }
  };

  // NEW: Handle pose variation with Gemini
  const handlePoseChange = async (newPose: string) => {
    if (!canvasTryOnResult?.result_image_url || isGeneratingVariation) return;
    if (!ensureVariationAccess()) return;

    const previousPose = currentPose;
    setIsGeneratingVariation(true);
    setVariationStatus('Changing pose...');
    setIsLeftSidebarCollapsed(true);
    setIsRightSidebarCollapsed(true);

    try {
      // Expand a terse selector label into the explicit pose description the
      // image model needs (falls back to the label itself when unmapped).
      const poseDirective = POSE_PROMPT_DESCRIPTIONS[newPose] || newPose;
      console.log('🎭 Generating pose variation:', newPose, '→', poseDirective);
      const result = await virtualTryOnService.generatePoseVariation(
        canvasTryOnResult.id,
        poseDirective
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
      const message = error instanceof Error && error.message
        ? error.message
        : 'Failed to generate pose variation. Please try again.';
      Alert.alert('Error', message);
      setCurrentPose(previousPose);
    } finally {
      setIsGeneratingVariation(false);
      setVariationStatus(null);
    }
  };

  // NEW: Handle scene variation with Gemini
  const handleSceneChange = async (newScene: string) => {
    if (!canvasTryOnResult?.result_image_url || isGeneratingVariation) return;
    if (!ensureVariationAccess()) return;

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
      const message = error instanceof Error && error.message
        ? error.message
        : 'Failed to generate scene variation. Please try again.';
      Alert.alert('Error', message);
      setCurrentScene(previousScene);
    } finally {
      setIsGeneratingVariation(false);
      setVariationStatus(null);
    }
  };

  // NEW: Handle color variation with Gemini
  const handleColorChange = async (newColor: string) => {
    if (!canvasTryOnResult?.result_image_url || isGeneratingVariation) return;
    if (!ensureVariationAccess()) return;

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

      if (result && result.result_image_url) {
        // Create a variation record for the new color
        appendVariation({
          id: `color-${Date.now()}`,
          tryon_result_id: canvasTryOnResult.id,
          user_id: canvasTryOnResult.user_id,
          variation_type: 'color',
          variation_value: newColor,
          image_url: result.result_image_url,
          metadata: { colorHex: newColor, colorName: colorInfo?.name ?? undefined },
          created_at: new Date().toISOString(),
        }, { setAsActive: true });
        
        setCurrentColor(newColor);
        console.log('✅ Color variation applied successfully');
      } else {
        throw new Error('Failed to generate color variation');
      }
    } catch (error) {
      console.error('❌ Color variation failed:', error);
      // resolveVariationError surfaces actionable messages via TryOnServiceError;
      // generic failures fall back to the friendly default.
      const message = error instanceof TryOnServiceError && error.message
        ? error.message
        : 'Failed to generate color variation. Please try again.';
      Alert.alert('Error', message);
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
        await AsyncStorage.setItem(TRY_ON_AVATAR_PROMPT_SEEN_KEY, 'true');
        if (!cameraPermission?.granted) {
          const permission = await requestCameraPermission();
          if (!permission.granted) {
            Alert.alert('Permission needed', 'Camera access is required to create your avatar');
            return;
          }
        }

        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: 'images',
          allowsEditing: false,
          quality: 0.9,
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
        await AsyncStorage.setItem(TRY_ON_AVATAR_PROMPT_SEEN_KEY, 'true');
        if (!mediaPermission?.granted) {
          const permission = await requestMediaPermission();
          if (!permission.granted) {
            Alert.alert('Permission needed', 'Photo library access is required');
            return;
          }
        }

        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: 'images',
          allowsEditing: false,
          quality: 0.9,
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

         // Warn-only quality gate: never blocks generation, just surfaces a tip.
         try {
           const analysisResult = await supabaseEdgeFunctionService.analyzeAvatarSource({ imageUri, userId });
           const gate = getAvatarSourceQualityGate(analysisResult.avatarSourceAnalysis, 0);
           if (gate.severity !== 'pass' && gate.message) {
             Alert.alert('Photo tip', gate.message, [{ text: 'Continue anyway' }]);
           }
         } catch (e) {
           console.warn('Avatar source analysis (warn-only) failed, proceeding:', e);
         }

         // Let the service handle everything (like try-on does)
         const result = await virtualTryOnService.createAvatar({
            imageUri: imageUri,
            avatarType: 'custom'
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

            const persisted = await virtualTryOnService.setPrimaryAvatar(result.avatarId);
            if (!persisted) {
              console.warn('Could not persist new avatar as primary; switching for this session only.');
            }
            setAvatarSettings({ selectedId: result.avatarId, selectedType: 'user' });
            setDefaultAvatarType('user');
            setDefaultModelId(result.avatarId);
            setCanvasTryOnResult(null);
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
                  onPress={() => void dismissAvatarPrompt()}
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
                <TouchableOpacity
                  style={[styles.avatarPromptButton, styles.avatarPromptButtonSecondary, styles.avatarPromptLaterButton]}
                  onPress={() => void dismissAvatarPrompt()}
                  activeOpacity={0.82}
                >
                  <Text style={styles.avatarPromptButtonTextSecondary}>Later</Text>
                </TouchableOpacity>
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
                  {AVATAR_PROCESSING_MESSAGES[avatarProcessingMessageIndex]}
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

  const handlePhotosUploaded = async (photos: { front?: string; side?: string; back?: string; face?: string }) => {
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

      console.log('Processing avatar with photos for user:', userId);

      // Capture existing personal avatars so we can replace (not accumulate) them once
      // the new one is created. Users are limited to a single personal avatar.
      const previousUserAvatarIds = userAvatars.map((avatar: any) => avatar.id).filter(Boolean);

      // Start Gemini-based avatar creation; the edge function analyzes presentation from the source image.
      const result = await virtualTryOnService.createAvatar({
        imageUri: frontImage, // Service will upload to Storage and send URL to edge function
        sideImageUri: photos.side,
        backImageUri: photos.back,
        faceImageUri: photos.face,
        avatarType: 'custom'
      });

      // NEW: Handle Gemini result directly (no polling needed)
      console.log('✅ Gemini avatar creation result:', result);

      if (result.success && result.avatarId) {
        setAvatarProcessingProgress(100);
        setAvatarCreationStep('complete');
        setIsProcessingAvatar(false);
        console.log('🎉 Avatar created successfully with Gemini:', result.avatarId);

        // Replace, don't accumulate: delete the user's previous personal avatar(s)
        // now that the new one exists. Failures are non-fatal — the new avatar still works.
        if (previousUserAvatarIds.length > 0) {
          await Promise.all(
            previousUserAvatarIds
              .filter((oldId: string) => oldId !== result.avatarId)
              .map(async (oldId: string) => {
                try {
                  await supabaseEdgeFunctionService.deleteAvatar(userId, oldId);
                  console.log('🗑️ Removed previous avatar:', oldId);
                } catch (delErr) {
                  console.warn('Could not remove previous avatar:', oldId, delErr);
                }
              })
          );
        }

        // Reload BOTH avatar lists so the new avatar appears and old ones are gone
        await loadUserAvatars();
        await loadAllUserAvatars();

        const persisted = await virtualTryOnService.setPrimaryAvatar(result.avatarId);
        if (!persisted) {
          console.warn('Could not persist new avatar as primary; switching for this session only.');
        }
        setAvatarSettings({ selectedId: result.avatarId, selectedType: 'user' });
        setDefaultAvatarType('user');
        setDefaultModelId(result.avatarId);
        setCanvasTryOnResult(null);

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
                          <AppSpinner size={22} color={colors.primary} />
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
              {canvasVideoUrl ? (
                <View style={styles.canvasVideoFrame}>
                  <Video
                    source={{ uri: canvasVideoUrl }}
                    style={[
                      styles.canvasVideo,
                      { transform: [{ scale: CANVAS_VIDEO_CONTENT_SCALE }] },
                    ]}
                    resizeMode={CANVAS_VIDEO_RESIZE_MODE as ResizeMode}
                    useNativeControls
                    shouldPlay
                    isLooping
                    isMuted
                    onError={(error) => {
                      console.error('Canvas video failed to load', error);
                      setFailedCanvasVideoUrl(canvasVideoUrl);
                    }}
                  />
                </View>
              ) : displayedAvatarSource ? (
                <Image
                  source={displayedAvatarSource as ImageSourcePropType}
                  style={styles.avatarImage as ImageStyle}
                  resizeMode="contain"
                  onLoad={() => {
                    console.log('🖼️ Avatar canvas image loaded:', {
                      isTryOnResult: !!canvasTryOnResult?.result_image_url,
                      resultId: canvasTryOnResult?.id,
                      timestamp: new Date().toISOString(),
                    });
                  }}
                  onError={(event) => {
                    console.error('🖼️ Avatar canvas image failed to load:', {
                      isTryOnResult: !!canvasTryOnResult?.result_image_url,
                      resultId: canvasTryOnResult?.id,
                      error: event.nativeEvent?.error,
                      source: canvasTryOnResult?.result_image_url?.substring(0, 120),
                      timestamp: new Date().toISOString(),
                    });
                  }}
                />
              ) : (
                <View style={styles.emptyAvatarPlaceholder} />
              )}
              {(isGeneratingVariation || variationStatus || isCanvasVideoLoading) && (
                <View style={styles.canvasLoadingOverlay}>
                  <BlurView intensity={85} style={styles.canvasLoadingBlur}>
                    <AppSpinner size={42} color={colors.primary} />
                    {(variationStatus || isCanvasVideoLoading) && (
                      <Text style={styles.canvasLoadingText}>
                        {variationStatus || canvasVideoProgressLabel || 'Bringing your look to life...'}
                      </Text>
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
              <>
                <TouchableOpacity
                  style={[styles.floatingIcon, styles.resetFloatingButton]}
                  onPress={handleResetTryOn}
                  activeOpacity={0.7}
                >
                  <RotateCcw size={20} color={colors.text.primary} />
                </TouchableOpacity>
                {preparedResultInput ? (
                  <TouchableOpacity
                    style={[
                      styles.savePreparedInputButton,
                      // Lift the pill clear of the bottom tab bar (~49pt) plus
                      // the device's safe-area inset so it never hides behind nav.
                      { bottom: insets.bottom + 49 + 12 },
                    ]}
                    onPress={() => void handleSavePreparedResultInput()}
                    disabled={isSavingPreparedInput}
                    activeOpacity={0.82}
                  >
                    {isSavingPreparedInput ? (
                      <AppSpinner size={16} color="#FFFFFF" />
                    ) : (
                      <Plus size={15} color="#FFFFFF" />
                    )}
                    <Text style={styles.savePreparedInputText}>Add to Wardrobe</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
          </View>

          {/* Floating cards for all staged draft items */}
          {isRightSidebarCollapsed && hasAnyOutfitItems(draftOutfit) && (
            <View style={styles.selectedItemsContainer}>
              {[
                ...(['outfit_set', 'dress', 'tops', 'bottoms', 'outerwear', 'shoes'] as const).flatMap((cat) => {
                  const item = (draftOutfit as any)[cat];
                  if (!item) return [];

                  const committedItem = (committedOutfit as any)[cat];
                  return [{
                    key: cat,
                    category: cat,
                    label: getCategoryDisplayName(cat),
                    item,
                    isNew: !committedItem || getItemKey(committedItem) !== getItemKey(item),
                  }];
                }),
                ...(Array.isArray(draftOutfit.accessories) ? draftOutfit.accessories : []).filter(Boolean).map((item: any, index: number) => {
                  const committedAccessories = Array.isArray(committedOutfit.accessories) ? committedOutfit.accessories : [];
                  const committedItem = committedAccessories.find((entry: any) => getItemKey(entry) === getItemKey(item));

                  return {
                    key: `accessories-${getItemKey(item) || index}`,
                    category: 'accessories',
                    label: getCategoryDisplayName('accessories'),
                    item,
                    isNew: !committedItem,
                  };
                })
              ].map(({ key, category, label, item, isNew }) => (
                <View
                  key={key}
                  style={[
                    styles.squareFloatingCard,
                    isNew && styles.squareFloatingCardPending
                  ]}
                >
                  <Image
                    source={
                      typeof item.image === 'string'
                        ? { uri: item.image }
                        : item.image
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
                    <Text style={styles.categoryLabel} numberOfLines={1}>
                      {label}
                    </Text>
                  </View>
                  {isNew && (
                    <View style={styles.pendingBadge}>
                      <Text style={styles.pendingBadgeText}>New</Text>
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}

          {/* Deep-link banner — surfaces what was loaded via route params from
              Discover/Search, so the user understands the pre-selection. */}
          {deepLinkBanner && (
            <TouchableOpacity
              style={styles.deepLinkBanner}
              activeOpacity={0.85}
              onPress={() => setDeepLinkBanner(null)}
            >
              <Sparkles size={14} color="#FFFFFF" />
              <Text style={styles.deepLinkBannerText} numberOfLines={1}>
                {deepLinkBanner}
              </Text>
              <X size={14} color="rgba(255,255,255,0.85)" />
            </TouchableOpacity>
          )}
          {isPreparingInput ? (
            <View style={styles.preparingInputBanner}>
              <AppSpinner size={18} color="#FFFFFF" />
              <Text style={styles.deepLinkBannerText}>Preparing selected item for Try On...</Text>
            </View>
          ) : null}

          {/* Low-credits pill — appears when status === 'critical' and at least
              one credit remains, gated on the same conditions as the Try-On button
              so it never lingers during loading or when the button itself is hidden. */}
          {showLowCreditsBanner && showTryOnButton && !isProcessingTryOn && (
            <TouchableOpacity
              style={styles.lowCreditsBanner}
              onPress={openUpgradePaywall}
              activeOpacity={0.8}
            >
              <Text style={styles.lowCreditsBannerText}>
                {usageBalance!.tryOnCreditsRemaining} try-on
                {usageBalance!.tryOnCreditsRemaining === 1 ? '' : 's'} left this month · Upgrade
              </Text>
            </TouchableOpacity>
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
                  {countSelectedItems(draftOutfit) > 1 ? 'Try On Outfit' : 'Try On'}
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
                  {/* Create Avatar tile - only when the user has NO personal avatar yet.
                      Once they have one, the per-tile "Change" button replaces it instead. */}
                  {userAvatars.length === 0 && (
                    <TouchableOpacity
                      style={styles.avatarOptionContainer}
                      onPress={() => setShowPhotoUpload(true)}
                      disabled={isProcessingAvatar}
                    >
                      <View style={styles.addAvatarBox}>
                        <Camera size={24} color={colors.text.secondary} />
                        <Text style={styles.addAvatarText}>Create your personal avatar</Text>
                      </View>
                    </TouchableOpacity>
                  )}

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
                      <Text style={styles.processingAvatarMessage} numberOfLines={2}>
                        {AVATAR_PROCESSING_MESSAGES[avatarProcessingMessageIndex]}
                      </Text>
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
                    // Always offer "View All" when the user has at least one personal avatar,
                    // since deletion lives in that modal (and defaults can't be deleted).
                    const hasMore = combinedAvatars.length > 4 || userAvatars.length > 0;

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
                              onPress={() => setDetailAvatar({ item, type: item.type })}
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
                                <View style={styles.defaultStarBadge}>
                                  <Star size={12} color="#FFD700" fill="#FFD700" />
                                </View>
                              )}
                            </TouchableOpacity>
                          );
                        })}

                        {/* View All removed — tap a tile to open the detail modal
                            (large image + Change/Delete/Favorite). */}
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
                {canvasTryOnResult && <FeatureTip id="tip_tryon_scene" />}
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
                {canvasTryOnResult && <FeatureTip id="tip_tryon_poses" />}
              </View>

              {/* Bring to life (video) - sits with the other variation controls */}
              {!!canvasTryOnResult?.result_image_url && (
                <View style={styles.controlSection}>
                  <TouchableOpacity
                    style={styles.bringToLifeButton}
                    activeOpacity={0.85}
                    disabled={isCanvasVideoLoading}
                    onPress={handleCanvasBringToLife}
                  >
                    {isCanvasVideoLoading ? (
                      <AppSpinner size={18} color="#fff" />
                    ) : (
                      <PlayCircle size={18} color="#fff" />
                    )}
                    <Text style={styles.bringToLifeButtonText}>
                      {isCanvasVideoLoading ? 'Bringing to life...' : 'Bring to life'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          </View>
        )}
      </View>

      {/* Virtual Try-On Processing Overlay - Clean Centered Animation */}
      {showTryOnLoadingModal && (
        <Modal visible={showTryOnLoadingModal} transparent animationType="fade">
          <View style={styles.processingOverlayClean}>
            <View style={styles.tryOnProcessingContent}>
              <Animated.View style={[styles.tryOnCanvasSkeleton, { opacity: tryOnPulseOpacity }]}>
                <View style={styles.tryOnStatusRow}>
                  <Text style={styles.tryOnProcessingMessage}>
                    {activeTryOnProcessingMessages[tryOnProcessingMessageIndex] || activeTryOnProcessingMessages[0]}
                  </Text>
                </View>
                <View style={styles.tryOnCanvasSkeletonLinePrimary} />
                <View style={styles.tryOnCanvasSkeletonLineSecondary} />
              </Animated.View>

              <View style={styles.tryOnMessageDots}>
                {activeTryOnProcessingMessages.map((_, index) => (
                  <View
                    key={`tryon-message-dot-${index}`}
                    style={[
                      styles.tryOnMessageDot,
                      index === tryOnProcessingMessageIndex && styles.tryOnMessageDotActive,
                    ]}
                  />
                ))}
              </View>
            </View>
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
                  <AppSpinner size={42} color={colors.primary} />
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
                          <Text style={styles.allAvatarName} numberOfLines={1}>
                            {getAvatarDisplayName(avatar, avatarType)}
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

      {/* Avatar Detail Modal — large image + Change/Delete/Favorite actions */}
      <Modal
        visible={detailAvatar !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setDetailAvatar(null)}
      >
        <View style={styles.modalOverlayFullScreen}>
          <BlurView intensity={95} style={[styles.modalBlurView, styles.avatarDetailCenter]}>
            {detailAvatar && (() => {
              const { item, type } = detailAvatar;
              const isUser = type === 'user';
              const imageSource = isUser
                ? { uri: (item as any).avatar_url || (item as any).original_image_url }
                : (item as any).image;
              const isFavorited = defaultAvatarType === type && defaultModelId === item.id;
              return (
                <View style={styles.avatarDetailContainer}>
                  <TouchableOpacity
                    style={styles.allAvatarsCloseButton}
                    onPress={() => setDetailAvatar(null)}
                  >
                    <X size={24} color={colors.text.secondary} />
                  </TouchableOpacity>

                  <Image
                    source={imageSource}
                    style={styles.avatarDetailImage as ImageStyle}
                    resizeMode="contain"
                  />

                  <View style={styles.avatarDetailActions}>
                    <TouchableOpacity
                      style={styles.avatarDetailActionButton}
                      onPress={() => {
                        // Favorite doubles as "select": make this the active try-on avatar
                        // AND persist it as the default/favorite.
                        attemptAvatarSwitch(item.id, type);
                        handleSetDefaultAvatar(item.id, type);
                        setDetailAvatar(null);
                      }}
                    >
                      <Star
                        size={22}
                        color={isFavorited ? '#FFD700' : colors.text.primary}
                        fill={isFavorited ? '#FFD700' : 'transparent'}
                      />
                      <Text style={styles.avatarDetailActionText}>
                        {isFavorited ? 'Selected' : 'Select'}
                      </Text>
                    </TouchableOpacity>

                    {isUser && (
                      <TouchableOpacity
                        style={styles.avatarDetailActionButton}
                        disabled={isProcessingAvatar}
                        onPress={() => {
                          setDetailAvatar(null);
                          setShowPhotoUpload(true);
                        }}
                      >
                        <RefreshCw size={22} color={colors.text.primary} />
                        <Text style={styles.avatarDetailActionText}>Change</Text>
                      </TouchableOpacity>
                    )}

                    {isUser && (
                      <TouchableOpacity
                        style={styles.avatarDetailActionButton}
                        onPress={() => {
                          const idToDelete = item.id;
                          setDetailAvatar(null);
                          handleDeleteAvatar(idToDelete);
                        }}
                      >
                        <Trash2 size={22} color="#E53935" />
                        <Text style={[styles.avatarDetailActionText, { color: '#E53935' }]}>Delete</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })()}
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

      <FeatureTip id="tip_tryon_add_items" />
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

  // Main Canvas
  mainCanvas: {
    flex: 1,
    backgroundColor: '#FFFFFF', // floating canvas behind avatar/try-on image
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
    paddingTop: 0,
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
    borderRadius: 28,
  } as ImageStyle,

  canvasVideoFrame: {
    width: '90%',
    height: '85%',
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },

  canvasVideo: {
    width: '100%',
    height: '100%',
  },

  emptyAvatarPlaceholder: {
    width: '90%',
    height: '85%',
    borderRadius: 28,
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

  avatarPromptLaterButton: {
    marginTop: 14,
    alignSelf: 'center',
    minWidth: 120,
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

  bringToLifeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  bringToLifeButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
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

  // Low-credits pill — sits ~60px above the centered floating Try-On button,
  // matching its horizontal centering trick so it tracks the button on every screen size.
  lowCreditsBanner: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -110 }, { translateY: -90 }],
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    zIndex: 100,
  },

  lowCreditsBannerText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '500',
  },

  // Deep-link banner — appears when a product or garment was passed in via
  // route params. Positioned slightly higher than the low-credits pill so the
  // two can coexist without overlap during edge-case stacking.
  deepLinkBanner: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -130 }, { translateY: -130 }],
    backgroundColor: 'rgba(17, 24, 39, 0.92)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
    maxWidth: 280,
    zIndex: 100,
  },
  deepLinkBannerText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
  preparingInputBanner: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -142 }, { translateY: -82 }],
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 18,
    zIndex: 101,
  },
  // Compact, self-centered pill (no longer a full-width bar). `bottom` is
  // applied inline so it tracks the safe-area inset + tab bar height.
  savePreparedInputButton: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: colors.primary,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 6,
    zIndex: 100,
  },
  savePreparedInputText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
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
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },

  tryOnProcessingContent: {
    alignItems: 'center',
    width: '100%',
  },

  tryOnStatusRow: {
    position: 'absolute',
    top: '50%',
    left: 28,
    right: 28,
    transform: [{ translateY: -18 }],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  tryOnProcessingMessage: {
    flexShrink: 1,
    color: '#727987',
    fontSize: 16,
    lineHeight: 22,
    fontStyle: 'italic',
    fontWeight: '500',
  },

  tryOnCanvasSkeleton: {
    width: '90%',
    height: height * 0.62,
    borderRadius: 60,
    backgroundColor: 'rgba(235, 235, 235, 0.9)',
    justifyContent: 'flex-end',
    paddingBottom: 28,
    paddingHorizontal: 34,
    overflow: 'hidden',
  },

  tryOnCanvasSkeletonLinePrimary: {
    width: '58%',
    height: 14,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    marginBottom: 12,
  },

  tryOnCanvasSkeletonLineSecondary: {
    width: '34%',
    height: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.58)',
  },

  tryOnMessageDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 7,
    marginTop: 22,
  },

  tryOnMessageDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.12)',
  },

  tryOnMessageDotActive: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(17, 24, 39, 0.26)',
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
    textAlign: 'center',
    lineHeight: 14,
    paddingHorizontal: 8,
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

  allAvatarName: {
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

  changeAvatarButton: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  avatarDetailCenter: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  avatarDetailContainer: {
    width: '100%',
    maxWidth: 420,
    height: '78%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    alignItems: 'center',
  },
  avatarDetailImage: {
    width: '100%',
    flex: 1,
    borderRadius: 14,
    backgroundColor: colors.background.off,
    marginTop: 8,
    marginBottom: 16,
  },
  avatarDetailActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
  },
  avatarDetailActionButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    gap: 6,
  },
  avatarDetailActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary,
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

  processingAvatarMessage: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.text.secondary,
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 4,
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
