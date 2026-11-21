import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  Dimensions,
  Alert,
  InteractionManager,
  RefreshControl,
} from 'react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import {
  User,
  Heart,
  Bell,
  BellRing,
  ShoppingBag,
  Bookmark,
  Shirt,
  Settings,
  MoreVertical,
  Share,
  Download,
  Video,
  Play,
  Clock,
  Crown,
} from 'lucide-react-native';

import { AppText } from '../ui/Typography';
import { LoadingStateBlock, ProfileThumbnailGridSkeleton } from '../ui/FashionLoader';
import { colors } from '../../constants/colors';
import { haptics } from '../../lib/haptics';
import { ImagePlaceholder } from '../ui/ImagePlaceholder';
import { useAuth } from '../../contexts/AuthContext';
import { signOutConfirmMessage } from '../../lib/accountIdentity';
import { useTryOnContext } from '../../contexts/TryOnContext';
import { useUserStore } from '../../lib/store/userStore';
import { virtualTryOnService, TryOnResult } from '../../services/virtualTryOnService';
import { supabase } from '../../lib/supabase';
import { toThumbnailUrl } from '../../lib/imageThumbnail';
import { TryOnResultModal } from '../ui/TryOnResultModal';
import { SettingsModal } from '../ui/SettingsModal';
import { AuthModal } from '../ui/AuthModal';
import { EmailSignInModal } from '../ui/EmailSignInModal';
import { CreditDropdown } from '../ui/CreditDropdown';
import Toast from '../ui/Toast';
// EditProfileModal import removed - now integrated within SettingsModal
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList, RootTabParamList } from '../../types/navigation';
import { favoritesService } from '../../services/favoritesService';
import { savedItemsService } from '../../services/savedItemsService';
import { canWatchPrice, priceWatchService } from '../../services/priceWatchService';
import { pushNotificationService } from '../../services/pushNotificationService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { LikedProfileItem, isDatabaseFavoriteItemId, mergeLikedProfileItems, removeLikedProfileItem } from './searchScreenState';
import FeatureTip from '../tutorial/FeatureTip';
import ProductDetailsModal from '../ui/ProductDetailsModal';
import { SUBSCRIPTION_TIERS, SubscriptionTierKey, getTierIntroTryOnCredits } from '../../constants/subscriptions';
import { UsageBalance } from '../../types/database.types';
import { buildFullImagePreparationRequest } from '../../services/garmentPreparationModel';

const { width: screenWidth } = Dimensions.get('window');
const PROFILE_GRID_COLUMNS = 3;
const PROFILE_GRID_HORIZONTAL_PADDING = 4;
const PROFILE_GRID_GAP = 4;
const itemWidth = (
  screenWidth -
  PROFILE_GRID_HORIZONTAL_PADDING * 2 -
  PROFILE_GRID_GAP * (PROFILE_GRID_COLUMNS - 1)
) / PROFILE_GRID_COLUMNS;

type TabType = 'tryOn' | 'videos' | 'orders' | 'liked';

interface ContentItem {
  id: string;
  image?: string;
  title: string;
}

type ProfileScreenNavigationProp = StackNavigationProp<RootStackParamList>;

export default function ProfileScreen() {
  const tabBarHeight = useBottomTabBarHeight();
  const navigation = useNavigation<ProfileScreenNavigationProp>();
  const route = useRoute<RouteProp<RootTabParamList, 'Profile'>>();
  const { shouldShowOnboarding } = useUserStore();
  const { hasNewResults, markResultsAsRead, getAndClearPendingResults } = useTryOnContext();
  const [activeTab, setActiveTab] = useState<TabType>('tryOn');
  const [profileDescription, setProfileDescription] = useState('Fashion enthusiast & style explorer');
  const [tryOnResults, setTryOnResults] = useState<TryOnResult[]>([]);
  const [loadingTryOns, setLoadingTryOns] = useState(false);
  const [selectedTryOnResult, setSelectedTryOnResult] = useState<TryOnResult | null>(null);
  const [showTryOnModal, setShowTryOnModal] = useState(false);
  const [isTryOnModalLoading, setIsTryOnModalLoading] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  // showEditProfileModal removed - now integrated within SettingsModal
  const [profileData, setProfileData] = useState<any>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [likedItems, setLikedItems] = useState<LikedProfileItem[]>([]);
  // Product URLs the user is watching for price drops (server-side rows).
  const [watchedPriceUrls, setWatchedPriceUrls] = useState<Set<string>>(new Set());
  const [pendingPriceUrl, setPendingPriceUrl] = useState<string | null>(null);
  const openedPriceWatchNonceRef = useRef<number | null>(null);
  const [loadingLiked, setLoadingLiked] = useState(false);
  const [selectedLikedItem, setSelectedLikedItem] = useState<any>(null);
  const [showLikedItemModal, setShowLikedItemModal] = useState(false);
  const [usageSummary, setUsageSummary] = useState<UsageBalance | null>(null);
  const [subscriptionEntryRequest, setSubscriptionEntryRequest] = useState(0);
  const [showCreditDropdown, setShowCreditDropdown] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<'success' | 'error' | 'warning' | 'info'>('success');

  // Get authentication state
  const { user: authUser, isAuthenticated, signIn, signOut, getProfile, updateProfile, deleteAccount } = useAuth();

  // Prevent duplicate API calls with ref
  const loadingRef = useRef(false);
  const openedDeepLinkResultRef = useRef<string | null>(null);
  const openedSubscriptionNonceRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  }, []);

  // Load profile data
  const loadProfileData = useCallback(async () => {
    if (!isAuthenticated) return;

    setLoadingProfile(true);
    try {
      const profile = await getProfile();
      if (profile) {
        setProfileData(profile);
      }
    } catch (error) {
      console.error('Error loading profile data:', error);
    } finally {
      setLoadingProfile(false);
    }
  }, [isAuthenticated, getProfile]);

  const loadUsageSummary = useCallback(async () => {
    if (!isAuthenticated || !authUser?.id) {
      setUsageSummary(null);
      return;
    }

    try {
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from('usage_balances')
        .select('*')
        .eq('user_id', authUser.id)
        .lte('period_start', nowIso)
        .gt('period_end', nowIso)
        .maybeSingle();

      if (error) {
        console.error('Error loading usage summary:', error);
      }

      setUsageSummary(data ?? null);
    } catch (error) {
      console.error('Error loading usage summary:', error);
    }
  }, [isAuthenticated, authUser?.id]);

  // Load profile data when user is authenticated
  useEffect(() => {
    if (isAuthenticated) {
      loadProfileData();
    }
  }, [isAuthenticated, loadProfileData]);

  useEffect(() => {
    if (isAuthenticated) {
      loadUsageSummary();
    } else {
      setUsageSummary(null);
    }
  }, [isAuthenticated, loadUsageSummary, setShowSettingsModal, setShowAuthModal]);

  const user = {
    username: profileData?.username ? `@${profileData.username}` : (authUser?.email ? `@${authUser.email.split('@')[0]}` : '@guest'),
    name: profileData?.full_name || authUser?.email?.split('@')[0] || 'Guest User',
    profileImage: profileData?.avatar_url || null,
    followers: 0,
    following: 0,
  };

  const rawSubscriptionTier = profileData?.subscription_tier;
  const subscriptionTier: SubscriptionTierKey =
    rawSubscriptionTier === 'pro' ? 'pro' : 'free';

  const introPeriodActive = useMemo(() => {
    if (subscriptionTier !== 'free') {
      return false;
    }
    if (!profileData?.intro_period_expires_at) {
      return false;
    }
    return new Date(profileData.intro_period_expires_at) > new Date();
  }, [subscriptionTier, profileData?.intro_period_expires_at]);

  const tierConfig = SUBSCRIPTION_TIERS[subscriptionTier];

  const tryOnCreditsTotal = useMemo(() => {
    if (usageSummary?.tryon_credits_total && usageSummary.tryon_credits_total > 0) {
      return usageSummary.tryon_credits_total;
    }
    return getTierIntroTryOnCredits(subscriptionTier, introPeriodActive);
  }, [usageSummary?.tryon_credits_total, subscriptionTier, introPeriodActive]);

  const tryOnCreditsUsed = usageSummary?.tryon_credits_used ?? 0;
  const tryOnCreditsRemaining = Math.max(tryOnCreditsTotal - tryOnCreditsUsed, 0);
  const tryOnUsagePercent = tryOnCreditsTotal > 0 ? tryOnCreditsUsed / tryOnCreditsTotal : 0;

  const videoCreditsTotal = usageSummary?.video_credits_total && usageSummary.video_credits_total > 0
    ? usageSummary.video_credits_total
    : tierConfig.monthlyVideoCredits;
  const videoCreditsUsed = usageSummary?.video_credits_used ?? 0;
  const videoCreditsRemaining = Math.max(videoCreditsTotal - videoCreditsUsed, 0);

  // Variation credits: trust the persisted total when present (0 is a valid Pro-less
  // value), otherwise fall back to the tier's monthly allotment.
  const variationCreditsTotal = typeof usageSummary?.variation_credits_total === 'number'
    ? usageSummary.variation_credits_total
    : tierConfig.monthlyVariationCredits;
  const variationCreditsUsed = usageSummary?.variation_credits_used ?? 0;
  const variationCreditsRemaining = Math.max(variationCreditsTotal - variationCreditsUsed, 0);

  const usageResetDate = useMemo(() => {
    if (!usageSummary?.period_end) {
      return null;
    }
    try {
      return new Date(usageSummary.period_end);
    } catch (error) {
    console.warn('Unable to parse usage reset date:', error);
      return null;
    }
  }, [usageSummary?.period_end]);

  const usageResetLabel = usageResetDate
    ? usageResetDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  // Enhanced deduplication utility function with dismissed result filtering
  const deduplicateAndFilterResults = useCallback((results: TryOnResult[]): TryOnResult[] => {
    const seen = new Set<string>();
    const uniqueResults: TryOnResult[] = [];
    const imageMap = new Map<string, number>();
    let staleRecordsFiltered = 0;
    let dismissedResultsFiltered = 0;
    let emptyResultsFiltered = 0;

    for (const result of results) {
      // PRIMARY FILTER: Only show records that have actual results
      // This prevents empty results from ever appearing in the profile
      const hasActualResults = (result.result_image_url &&
                               result.result_image_url.length > 10 &&
                               result.result_image_url !== 'null' &&
                               result.result_image_url !== 'undefined') ||
                              (result.result_video_url &&
                               result.result_video_url.length > 10 &&
                               result.result_video_url !== 'null' &&
                               result.result_video_url !== 'undefined');

      if (!hasActualResults) {
        emptyResultsFiltered++;
        console.log('🚫 Filtering empty result (no actual image/video):', {
          id: result.id,
          status: result.processing_status,
          imageUrl: result.result_image_url ? result.result_image_url.substring(0, 50) + '...' : 'null',
          videoUrl: result.result_video_url ? result.result_video_url.substring(0, 50) + '...' : 'null'
        });
        continue;
      }

      // Note: Dismissed results are no longer permanently filtered from profile
      // Users can still dismiss them from the modal, but they remain visible in history

      // Filter out stale records
      const ageInHours = (Date.now() - new Date(result.created_at).getTime()) / (60 * 60 * 1000);

      // Remove stale pending records (>24 hours old with no image)
      const isStalePending = result.processing_status === 'pending' &&
                             !result.result_image_url &&
                             ageInHours > 24;

      // Remove stale processing records that have results but wrong status
      const isStaleProcessing = result.processing_status === 'processing' &&
                                (result.result_image_url || result.result_video_url) &&
                                ageInHours > 0.5; // Remove processing items with results older than 30 minutes

      // Remove very old processing records without results (>6 hours)
      const isAbandonedProcessing = result.processing_status === 'processing' &&
                                    !result.result_image_url &&
                                    !result.result_video_url &&
                                    ageInHours > 6;

      // Remove failed items without any usable results (cleanup X marks)
      const isFailedWithoutResults = result.processing_status === 'failed' &&
                                     !result.result_image_url &&
                                     !result.result_video_url;

      // Remove items with broken/invalid image URLs
      const hasBrokenImage = result.result_image_url &&
                            (result.result_image_url.length < 10 ||
                             result.result_image_url === 'null' ||
                             result.result_image_url === 'undefined');

      if (isStalePending || isStaleProcessing || isAbandonedProcessing || isFailedWithoutResults || hasBrokenImage) {
        staleRecordsFiltered++;
        console.log('🚫 Filtering stale record:', {
          id: result.id,
          status: result.processing_status,
          hasImage: !!result.result_image_url,
          hasVideo: !!result.result_video_url,
          ageHours: ageInHours.toFixed(1),
          reason: isStalePending ? 'stale_pending' :
                  isStaleProcessing ? 'stale_processing_with_results' :
                  'abandoned_processing'
        });
        continue;
      }

      const isDuplicateById = seen.has(result.id);
      if (isDuplicateById) {
        console.log('🚫 Filtering duplicate by ID:', result.id);
        continue;
      }

      const imageKey = result.result_image_url || `__no_image__${result.id}`;
      const existingIndex = imageMap.get(imageKey);

      if (existingIndex !== undefined) {
        const existingResult = uniqueResults[existingIndex];

        const getVariationCount = (item: TryOnResult | undefined) =>
          Array.isArray(item?.variations) ? item!.variations.length : 0;

        const shouldPreferIncoming = (() => {
          const incomingVariations = getVariationCount(result);
          const existingVariations = getVariationCount(existingResult);

          if (incomingVariations !== existingVariations) {
            return incomingVariations > existingVariations;
          }

          const incomingVideo = Boolean(result.result_video_url);
          const existingVideo = Boolean(existingResult.result_video_url);

          if (incomingVideo !== existingVideo) {
            return incomingVideo && !existingVideo;
          }

          const incomingCreated = new Date(result.created_at).getTime();
          const existingCreated = new Date(existingResult.created_at).getTime();
          return incomingCreated > existingCreated;
        })();

        if (shouldPreferIncoming) {
          console.log('🔁 Replacing duplicate with richer result:', {
            incomingId: result.id,
            replacedId: existingResult.id,
            variations: result.variations?.length ?? 0
          });
          uniqueResults[existingIndex] = result;
        } else {
          console.log('🚫 Keeping existing result for image and skipping incoming duplicate:', {
            incomingId: result.id,
            keptId: existingResult.id
          });
          continue;
        }
      } else {
        imageMap.set(imageKey, uniqueResults.length);
        uniqueResults.push(result);
      }

      seen.add(result.id);
    }

    console.log('📋 Enhanced deduplication results:', {
      original: results.length,
      emptyFiltered: emptyResultsFiltered,
      staleFiltered: staleRecordsFiltered,
      dismissedFiltered: dismissedResultsFiltered,
      unique: uniqueResults.length,
      duplicatesRemoved: results.length - emptyResultsFiltered - staleRecordsFiltered - dismissedResultsFiltered - uniqueResults.length
    });

    return uniqueResults;
  }, []);

  // Smart name generation utility for try-on results
  const generateTryOnResultName = useCallback((result: TryOnResult, index: number): string => {
    try {
      const clothingData = result.clothing_item_data;

      console.log('🔍 Debug clothing data for result:', result.id, clothingData);

      // Handle direct object access (most common case)
      if (clothingData && typeof clothingData === 'object') {
        // Check if it's an array
        if (Array.isArray(clothingData)) {
          if (clothingData.length > 1) {
            // Multiple items - create outfit name
            const firstItem = clothingData[0];
            const itemName = generateSingleItemName(firstItem);
            return `${itemName} + ${clothingData.length - 1} more`;
          } else if (clothingData.length === 1) {
            // Single item in array
            return generateSingleItemName(clothingData[0]);
          }
        } else {
          if (Array.isArray((clothingData as any).items)) {
            const items = (clothingData as any).items.filter(Boolean);
            if (items.length > 1) {
              const firstItemName = generateSingleItemName(items[0]);
              return `${firstItemName} + ${items.length - 1} more`;
            }
            if (items.length === 1) {
              return generateSingleItemName(items[0]);
            }
          }

          // Single object - direct access like TryOnHistory
          const itemName = generateSingleItemName(clothingData);
          if (itemName !== 'Virtual Try-On') {
            return itemName;
          }
        }
      }

      // Generate unique creative names when no clothing data available
      return generateCreativeFashionName(result, index);
    } catch (error) {
      console.log('Error generating name for result:', result.id, error);
      return generateCreativeFashionName(result, index);
    }
  }, []);

  // Helper function to generate name for a single clothing item
  const generateSingleItemName = (item: any): string => {
    if (!item) return 'Virtual Try-On';

    // Match the same logic as TryOnHistory - prioritize name field
    const name = item?.name || item?.title;
    const brand = item?.brand;
    const category = item?.category;

    // Simple and direct like TryOnHistory
    if (name) {
      return brand ? `${name} - ${brand}` : name;
    } else if (brand && category) {
      return `${category} - ${brand}`;
    } else if (category) {
      return category;
    } else if (brand) {
      return brand;
    } else {
      return 'Virtual Try-On';
    }
  };

  // Generate creative, unique fashion names using result metadata
  const generateCreativeFashionName = useCallback((result: TryOnResult, index: number): string => {
    // Fashion style descriptors
    const styles = [
      'Chic', 'Elegant', 'Casual', 'Urban', 'Classic', 'Modern', 'Vintage',
      'Trendy', 'Boho', 'Minimalist', 'Edgy', 'Sophisticated', 'Retro', 'Contemporary'
    ];

    const items = [
      'Ensemble', 'Look', 'Outfit', 'Style', 'Fit', 'Collection', 'Piece',
      'Creation', 'Design', 'Selection', 'Combination', 'Set', 'Look', 'Vibe'
    ];

    const seasons = ['Spring', 'Summer', 'Fall', 'Winter', 'Holiday', 'Weekend'];
    const occasions = ['Brunch', 'Date Night', 'Office', 'Evening', 'Casual', 'Formal'];

    // Use result ID to create consistent but unique combinations
    const resultHash = result.id.split('-').join('').slice(-8); // Get last 8 chars of ID
    const hashNumber = parseInt(resultHash, 16) || index + 1;

    // Create different name patterns based on index to ensure variety
    const nameType = index % 4;

    switch (nameType) {
      case 0:
        // Style + Item pattern: "Chic Ensemble"
        const styleIndex = hashNumber % styles.length;
        const itemIndex = (hashNumber + index) % items.length;
        return `${styles[styleIndex]} ${items[itemIndex]}`;

      case 1:
        // Season + Occasion pattern: "Summer Brunch Look"
        const seasonIndex = hashNumber % seasons.length;
        const occasionIndex = (hashNumber + index) % occasions.length;
        return `${seasons[seasonIndex]} ${occasions[occasionIndex]} Look`;

      case 2:
        // Creative combination: "Urban Minimalist Vibe"
        const style1Index = hashNumber % styles.length;
        const style2Index = (hashNumber + index + 3) % styles.length;
        const vibeIndex = (hashNumber + index) % items.length;
        if (style1Index !== style2Index) {
          return `${styles[style1Index]} ${styles[style2Index]} ${items[vibeIndex]}`;
        } else {
          return `${styles[style1Index]} ${items[vibeIndex]} #${index + 1}`;
        }

      default:
        // Time-based unique names: "Morning Inspiration", "Evening Creation"
        const timeOfDay = ['Morning', 'Afternoon', 'Evening', 'Midnight'];
        const inspiration = ['Inspiration', 'Creation', 'Vision', 'Expression', 'Statement'];
        const timeIndex = hashNumber % timeOfDay.length;
        const inspIndex = (hashNumber + index) % inspiration.length;
        return `${timeOfDay[timeIndex]} ${inspiration[inspIndex]}`;
    }
  }, []);

  // Comprehensive database cleanup for try-on results
  const cleanupTryOnDatabase = useCallback(async (results: TryOnResult[]) => {
    const itemsToFix: TryOnResult[] = [];
    const itemsToDelete: TryOnResult[] = [];
    let deletedCount = 0;
    let fixedCount = 0;

    console.log('🧹 Starting comprehensive database cleanup...');

    results.forEach(result => {
      const ageInHours = (Date.now() - new Date(result.created_at).getTime()) / (60 * 60 * 1000);
      const hasResults = result.result_image_url || result.result_video_url;

      // DELETE: Failed items without any results (removes empty entries)
      if (!hasResults &&
          (result.processing_status === 'failed' ||
           (result.processing_status === 'pending' && ageInHours > 1) ||
           (result.processing_status === 'processing' && ageInHours > 2))) {
        console.log(`🗑️ Marking for deletion: ${result.id} - Status: ${result.processing_status}, Age: ${ageInHours.toFixed(1)}h`);
        itemsToDelete.push(result);
        return;
      }

      // FIX: Items that have results but wrong status
      if (hasResults && result.processing_status !== 'completed' && ageInHours > 0.1) {
        console.log(`🔧 Marking for status fix: ${result.id} - Has results but status is ${result.processing_status}`);
        itemsToFix.push(result);
      }
    });

    // DELETE failed/empty records first
    if (itemsToDelete.length > 0) {
      console.log(`🗑️ Deleting ${itemsToDelete.length} failed/empty records`);

      for (const item of itemsToDelete) {
        try {
          const { error } = await supabase
            .from('virtual_tryon_results')
            .delete()
            .eq('id', item.id);

          if (error) {
            console.error('Failed to delete item:', item.id, error);
          } else {
            deletedCount++;
            console.log(`🗑️ Deleted empty record: ${item.id}`);
          }
        } catch (error) {
          console.error('Error deleting item:', item.id, error);
        }
      }
    }

    // FIX status for items with results
    if (itemsToFix.length > 0) {
      console.log(`🔧 Fixing status for ${itemsToFix.length} items with results`);

      for (const item of itemsToFix) {
        try {
          const { error } = await (supabase
            .from('virtual_tryon_results') as any)
            .update({
              processing_status: 'completed',
              updated_at: new Date().toISOString()
            })
            .eq('id', item.id);

          if (error) {
            console.error('Failed to fix status for item:', item.id, error);
          } else {
            fixedCount++;
            console.log(`✅ Fixed status: ${item.id} → completed`);
          }
        } catch (error) {
          console.error('Error fixing item status:', item.id, error);
        }
      }
    }

    console.log(`🧹 Cleanup complete: ${deletedCount} deleted, ${fixedCount} fixed`);
    return { deleted: deletedCount, fixed: fixedCount };
  }, []);

  // Enhanced loadTryOnResults with better filtering and deduplication
  const loadTryOnResults = useCallback(async () => {
    // Prevent duplicate calls
    if (loadingRef.current) {
      console.log('🚫 Prevented duplicate loadTryOnResults call');
      return;
    }

    console.log('🔄 Loading try-on results...');
    loadingRef.current = true;
    setLoadingTryOns(true);

    try {
      const groupedResults = await virtualTryOnService.getProfileTryOnResults();
      const cleanResults = deduplicateAndFilterResults(groupedResults);
      console.log('✅ Setting clean try-on results:', cleanResults.length);
      setTryOnResults(cleanResults);
    } catch (error) {
      console.error('❌ Failed to load try-on results:', error);
    } finally {
      setLoadingTryOns(false);
      loadingRef.current = false;
    }
  }, [deduplicateAndFilterResults]);

  useEffect(() => {
    const resultId = route.params?.tryOnResultId;
    if (!resultId || !isAuthenticated) return;
    if (openedDeepLinkResultRef.current === resultId) return;

    openedDeepLinkResultRef.current = resultId;
    setActiveTab('tryOn');
    setShowTryOnModal(true);
    setIsTryOnModalLoading(true);
    setSelectedTryOnResult(null);

    virtualTryOnService.getProfileTryOnResult(resultId)
      .then((result) => {
        if (result) {
          setSelectedTryOnResult(result);
          return;
        }
        setShowTryOnModal(false);
        showToast('We could not find that try-on result yet.', 'warning');
      })
      .catch(() => {
        setShowTryOnModal(false);
        showToast('We could not open that try-on result.', 'error');
      })
      .finally(() => {
        setIsTryOnModalLoading(false);
      });
  }, [isAuthenticated, route.params?.tryOnResultId, showToast]);

  // Price-drop notification tap: open the Liked tab on that product. The nonce
  // re-fires repeated taps; the ref guard ignores unrelated re-renders.
  useEffect(() => {
    const nonce = route.params?.priceWatchNonce;
    const watchId = route.params?.priceWatchId;
    if (!watchId || typeof nonce !== 'number' || !isAuthenticated) return;
    if (openedPriceWatchNonceRef.current === nonce) return;
    openedPriceWatchNonceRef.current = nonce;
    setActiveTab('liked');
    priceWatchService.getWatch(watchId)
      .then((watch) => {
        if (!watch) return;
        setSelectedLikedItem({
          id: watch.productId ?? watch.id,
          title: watch.title ?? 'Liked item',
          image: watch.imageUrl ?? undefined,
          url: watch.productUrl,
          price: watch.lastPrice ?? watch.baselinePrice,
          currency: watch.baselineCurrency ?? undefined,
          source: 'web',
        });
        setShowLikedItemModal(true);
      })
      .catch(() => showToast('We could not open that item.', 'error'));
  }, [isAuthenticated, route.params?.priceWatchId, route.params?.priceWatchNonce, showToast]);

  // Deep-link from other tabs: open the in-app subscription paywall.
  // The nonce changes on every request so repeated upgrade taps re-fire,
  // and the ref guard prevents re-opening on unrelated re-renders/refocus.
  useEffect(() => {
    const nonce = route.params?.openSubscription;
    if (typeof nonce !== 'number') return;
    if (openedSubscriptionNonceRef.current === nonce) return;

    openedSubscriptionNonceRef.current = nonce;

    if (!isAuthenticated) {
      setShowAuthModal(true);
      return;
    }

    setShowSettingsModal(true);
    setSubscriptionEntryRequest((prev) => prev + 1);
  }, [isAuthenticated, route.params?.openSubscription]);

  // Load liked items from favorites
  const loadLikedItems = useCallback(async () => {
    if (!authUser?.id) {
      console.log('⚠️ No user ID, skipping liked items load');
      return;
    }

    console.log('💖 Loading liked items for user:', authUser.id);
    setLoadingLiked(true);

    try {
      const [savedItems, result] = await Promise.all([
        savedItemsService.getSavedItems(),
        favoritesService.getUserFavorites(authUser.id, 'discovery'),
      ]);

      if (result.success) {
        void priceWatchService.listWatches()
          .then(watches => setWatchedPriceUrls(new Set(watches.map(watch => watch.productUrl))))
          .catch(error => console.warn('Price watches unavailable:', error?.message ?? error));
        const mergedItems = mergeLikedProfileItems(savedItems, result.favorites);
        console.log('✅ Loaded liked items:', mergedItems.length);
        setLikedItems(mergedItems);
      } else {
        console.error('❌ Error loading liked items:', result.error);
        setLikedItems(mergeLikedProfileItems(savedItems, []));
      }
    } catch (error) {
      console.error('❌ Exception loading liked items:', error);
      setLikedItems([]);
    } finally {
      setLoadingLiked(false);
    }
  }, [authUser?.id]);

  // Load liked items when liked tab is active
  useEffect(() => {
    if (isAuthenticated && activeTab === 'liked') {
      loadLikedItems();
    }
  }, [isAuthenticated, activeTab, loadLikedItems]);

  // Consolidated useEffect - eliminates race conditions between multiple effects
  useEffect(() => {
    const shouldLoad = isAuthenticated && activeTab === 'tryOn';

    console.log('🔄 ProfileScreen useEffect triggered:', {
      isAuthenticated,
      activeTab,
      hasNewResults,
      shouldLoad
    });

    if (shouldLoad) {
      if (hasNewResults) {
        console.log('🔔 New results detected - refreshing try-on results');
        // First get any pending results from context
        const pendingResults = getAndClearPendingResults();
        console.log('📥 Retrieved pending results from context:', pendingResults.length);

        loadTryOnResults().then(() => {
          markResultsAsRead();
          console.log('✅ Results refreshed and marked as read');
        });
      } else if (tryOnResults.length === 0) {
        // Only do regular load if we don't already have results
        console.log('📋 Initial load - no existing results');
        loadTryOnResults();
      }
    }
  }, [isAuthenticated, activeTab, hasNewResults, loadTryOnResults, markResultsAsRead, getAndClearPendingResults]); // Functions now stable with useCallback

  // Automatic cleanup with timer-based removal
  useEffect(() => {
    if (!isAuthenticated) return;

    // Run cleanup every 5 minutes to keep the profile clean
    const cleanupInterval = setInterval(async () => {
      console.log('🧹 Running automatic cleanup...');
      try {
        const currentResults = await virtualTryOnService.getTryOnResults();
        const cleanupStats = await cleanupTryOnDatabase(currentResults);

        if (cleanupStats.deleted > 0 || cleanupStats.fixed > 0) {
          console.log(`🧹 Automatic cleanup completed: ${cleanupStats.deleted} deleted, ${cleanupStats.fixed} fixed`);

          // Only reload results if we're currently on the try-on tab
          if (activeTab === 'tryOn') {
            const updatedResults = await virtualTryOnService.getProfileTryOnResults();
            const cleanResults = deduplicateAndFilterResults(updatedResults);
            setTryOnResults(cleanResults);
          }
        } else {
          console.log('🧹 Automatic cleanup: No cleanup needed');
        }
      } catch (error) {
        console.error('❌ Automatic cleanup failed:', error);
      }
    }, 5 * 60 * 1000); // 5 minutes

    // Run initial cleanup after 30 seconds (to allow app to settle)
    const initialCleanupTimer = setTimeout(async () => {
      console.log('🧹 Running initial cleanup...');
      try {
        const currentResults = await virtualTryOnService.getTryOnResults();
        const cleanupStats = await cleanupTryOnDatabase(currentResults);

        if (cleanupStats.deleted > 0 || cleanupStats.fixed > 0) {
          console.log(`🧹 Initial cleanup completed: ${cleanupStats.deleted} deleted, ${cleanupStats.fixed} fixed`);
        }
      } catch (error) {
        console.error('❌ Initial cleanup failed:', error);
      }
    }, 30 * 1000); // 30 seconds

    // Cleanup function
    return () => {
      clearInterval(cleanupInterval);
      clearTimeout(initialCleanupTimer);
      console.log('🧹 Cleanup timers cleared');
    };
  }, [isAuthenticated, activeTab, cleanupTryOnDatabase, deduplicateAndFilterResults]);

  // Enhanced video results filter with proper uniqueness
  const imageTryOnResults = useMemo(() => {
    return tryOnResults.filter(result => {
      if (!result) return false;
      if (result.result_image_url) {
        return true;
      }
      return Array.isArray(result.variations) && result.variations.length > 0;
    });
  }, [tryOnResults]);

  const videoResults = useMemo(() => {
    return tryOnResults.filter(result =>
      result.result_video_url || result.processing_status === 'processing'
    );
  }, [tryOnResults]);

  // Mock data for different tabs (empty for now)
  const contentData: Record<TabType, ContentItem[]> = {
    tryOn: [], // Will use real try-on results
    videos: [], // Will use filtered video results
    orders: [],
    liked: [],
  };

  // FIXED: Added keyExtractor for FlatList uniqueness
  const keyExtractor = useCallback((item: TryOnResult) => item.id, []);
  const contentKeyExtractor = useCallback((item: ContentItem) => item.id, []);


  const handleSettings = () => {
    setShowSettingsModal(true);
  };

  const handleUpgradePress = useCallback(() => {
    if (!isAuthenticated) {
      setShowAuthModal(true);
      return;
    }

    setShowSettingsModal(true);
    setSubscriptionEntryRequest((prev) => prev + 1);
  }, [isAuthenticated]);

  // Toggle credit dropdown
  const handleCrownPress = useCallback(() => {
    if (!isAuthenticated) {
      setShowAuthModal(true);
      return;
    }
    setShowCreditDropdown((prev) => !prev);
  }, [isAuthenticated]);

  const handleEditProfile = () => {
    console.log('🔥 handleEditProfile called - integrated within SettingsModal');
    // This is now handled within the SettingsModal's stack navigation
  };

  // handleEditProfileClose removed - now handled within SettingsModal stack navigation

  const handleEditProfileSave = () => {
    // Refresh the user data after profile update
    console.log('✅ Profile updated - refreshing user data');
    loadProfileData();
    console.log('✅ Profile saved - integrated within Settings modal');
  };

  const handleSettingsClose = () => {
    console.log('📱 ProfileScreen: Settings modal close requested');
    setShowSettingsModal(false);
    console.log('📱 ProfileScreen: Settings modal state set to false');
  };

  // Settings modal handlers
  const handleNotifications = useCallback(() => {
    if (!isAuthenticated) {
      setShowSettingsModal(false);
      setTimeout(() => {
        setShowAuthModal(true);
      }, 400);
    }
  }, [isAuthenticated]);

  const handleSubscription = useCallback(async () => {
    if (!isAuthenticated) {
      setShowSettingsModal(false);
      setTimeout(() => {
        setShowAuthModal(true);
      }, 400);
      return false;
    }

    await loadUsageSummary();
    return true;
  }, [isAuthenticated, loadUsageSummary]);

  const openExternalLink = useCallback(
    async (url: string, title: string, fallbackMessage: string) => {
      try {
        // Open inside the app as a sheet (SFSafariViewController on iOS,
        // Custom Tab on Android) so users never get bounced out to Safari.
        await WebBrowser.openBrowserAsync(url, {
          presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
          dismissButtonStyle: 'close',
          controlsColor: colors.text.primary,
          toolbarColor: colors.background.main,
          enableBarCollapsing: true,
        });
      } catch (error) {
        console.error(`Error opening ${title} link:`, error);
        Alert.alert(title, fallbackMessage);
      }
    },
    []
  );

  const handleSupport = useCallback(() => {
    void openExternalLink(
      'https://glook.store/contact.html',
      'Support',
      'Please email support@glook.store for help.'
    );
  }, [openExternalLink]);

  const handleAbout = useCallback(() => {
    void openExternalLink(
      'https://glook.store/',
      'About Glook',
      'Visit https://glook.store to learn more about us.'
    );
  }, [openExternalLink]);

  const handlePlanSelection = useCallback((targetTier: SubscriptionTierKey) => {
    const planUrl = `https://glook.store/pricing?plan=${targetTier}`;
    void openExternalLink(
      planUrl,
      'Manage subscription',
      'Visit https://glook.store/pricing to manage your plan.'
    );
  }, [openExternalLink]);

  const handleSubscriptionUpdated = useCallback(async () => {
    await Promise.all([loadProfileData(), loadUsageSummary()]);
  }, [loadProfileData, loadUsageSummary]);

  const handleReport = useCallback(() => {
    void openExternalLink(
      'https://glook.store/contact.html',
      'Report a Problem',
      'Please email support@glook.store with the details.'
    );
  }, [openExternalLink]);

  const handlePrivacy = useCallback(() => {
    void openExternalLink(
      'https://glook.store/privacy.html',
      'Privacy Policy',
      'Visit https://glook.store/privacy.html to review our policy.'
    );
  }, [openExternalLink]);

  const handleTerms = useCallback(() => {
    void openExternalLink(
      'https://glook.store/terms.html',
      'Terms of Use',
      'Visit https://glook.store/terms.html to review our terms.'
    );
  }, [openExternalLink]);

  const handleSignIn = () => {
    // First close the settings modal, then show auth modal
    console.log('🔄 ProfileScreen: Closing settings modal and opening auth modal');
    setShowSettingsModal(false);

    // Use a slightly longer delay to prevent state conflicts
    const timer = setTimeout(() => {
      console.log('🔄 ProfileScreen: Opening auth modal after delay');
      setShowAuthModal(true);
    }, 400); // Increased delay to prevent modal conflicts

    // Clean up timeout if component unmounts
    return () => clearTimeout(timer);
  };

  const handleAuthModalClose = () => {
    setShowAuthModal(false);
  };

  const handleGoogleSignIn = async () => {
    setShowAuthModal(false);
    try {
      // Note: Google sign-in requires additional setup
      Alert.alert(
        'Google Sign In',
        'Google sign-in is not yet configured. Please use email sign-in for now.',
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Google sign in error:', error);
    }
  };

  const handleEmailSignIn = () => {
    console.log('📧 ProfileScreen: Transitioning from auth modal to email modal');
    setShowAuthModal(false);

    const timer = setTimeout(() => {
      console.log('📧 ProfileScreen: Opening email modal after delay');
      setShowEmailModal(true);
    }, 400); // Consistent delay to prevent modal conflicts

    return () => clearTimeout(timer);
  };

  const handleEmailModalClose = () => {
    setShowEmailModal(false);
  };

  const handleEmailModalBack = () => {
    console.log('🔙 ProfileScreen: Going back from email modal to auth modal');
    setShowEmailModal(false);

    const timer = setTimeout(() => {
      console.log('🔙 ProfileScreen: Opening auth modal after back navigation');
      setShowAuthModal(true);
    }, 400); // Consistent delay to prevent modal conflicts

    return () => clearTimeout(timer);
  };

  const handleEmailPasswordSignIn = async (email: string, password: string) => {
    try {
      const result = await signIn(email, password);
      if (result.error) {
        Alert.alert('Error', result.error.message);
      } else {
        setShowEmailModal(false);
      }
    } catch (error) {
      console.error('Email sign in error:', error);
      Alert.alert('Error', 'Failed to sign in. Please try again.');
    }
  };

  const handleSignOut = async () => {
    Alert.alert(
      'Sign Out',
      signOutConfirmMessage(authUser),
      [
        { text: 'Cancel', style: 'cancel' as const },
        {
          text: 'Sign Out',
          style: 'destructive' as const,
          onPress: async () => {
            const result = await signOut();
            if (result.error) {
              Alert.alert('Error', result.error.message);
            }
          }
        }
      ]
    );
  };

  // Handle Account Deletion (App Store Requirement 5.1.1)
  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This action is permanent and cannot be undone. All your data including:\n\n• Profile information\n• Avatar images\n• Virtual try-on results\n• Chat history\n• Search history\n\nwill be permanently deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => promptForConfirmationAndDelete(),
        },
      ]
    );
  };

  const promptForConfirmationAndDelete = () => {
    Alert.prompt(
      'Confirm Account Deletion',
      'Type DELETE (in capital letters) to confirm:',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: async (confirmationText) => {
            if (!confirmationText || confirmationText !== 'DELETE') {
              Alert.alert(
                'Confirmation Failed',
                'You must type DELETE (in capital letters) to confirm account deletion.'
              );
              return;
            }

            // Show loading state
            Alert.alert(
              'Deleting Account',
              'Please wait while we delete your account...',
              [],
              { cancelable: false }
            );

            try {
              const result = await deleteAccount();

              if (result.success) {
                Alert.alert(
                  'Account Deleted',
                  'Your account has been successfully deleted. We\'re sorry to see you go.',
                  [
                    {
                      text: 'OK',
                      onPress: () => {
                        // User is automatically signed out by deleteAccount
                        console.log('Account deletion confirmed');
                      },
                    },
                  ]
                );
              } else {
                Alert.alert(
                  'Deletion Failed',
                  result.error || 'Failed to delete account. Please try again or contact support.'
                );
              }
            } catch (error: any) {
              Alert.alert(
                'Error',
                error.message || 'An unexpected error occurred. Please try again.'
              );
            }
          },
        },
      ],
      'plain-text'
    );
  };

  const renderContentItem = ({ item, index }: { item: ContentItem; index: number }) => (
    <TouchableOpacity
      style={[
        styles.contentItem,
        index % PROFILE_GRID_COLUMNS === PROFILE_GRID_COLUMNS - 1
          ? styles.gridItemEnd
          : styles.gridItemSpacing,
      ]}
    >
      <View style={styles.contentImageContainer}>
        <ImagePlaceholder
          style={styles.contentImage}
          showIcon={false}
        />
      </View>
      <AppText variant="small" style={styles.contentTitle} numberOfLines={2}>
        {item.title}
      </AppText>
    </TouchableOpacity>
  );

  const handleVideoGeneration = async (item: TryOnResult, event: any) => {
    event.stopPropagation(); // Prevent opening the modal

    if (item.result_video_url) {
      // Video already exists, just open modal
      handleTryOnItemPress(item);
      return;
    }

    if (item.processing_status === 'processing') {
      Alert.alert('Video Generation in Progress', 'Your video is already being generated. Please wait...');
      return;
    }

    Alert.alert(
      'Bring to Life',
      'Generate a 5-second reveal video for this try-on result?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate Video',
          onPress: async () => {
            try {
              const result = await virtualTryOnService.generateVideoForResult(item.id);
              if (result.success) {
                Alert.alert('Success', 'Video generation started! Check back in a few minutes.');
                // Reload try-on results to show updated status
                loadTryOnResults();
              } else {
                Alert.alert('Error', result.message);
              }
            } catch (error) {
              Alert.alert('Error', 'Failed to start video generation. Please try again.');
            }
          }
        }
      ]
    );
  };

  const renderTryOnItem = ({ item, index }: { item: TryOnResult; index: number }) => (
    <TouchableOpacity
      style={[
        styles.tryOnItem,
        index % PROFILE_GRID_COLUMNS === PROFILE_GRID_COLUMNS - 1
          ? styles.gridItemEnd
          : styles.gridItemSpacing,
      ]}
      onPress={() => handleTryOnItemPress(item)}
    >
      <View style={styles.tryOnImageContainer}>
        {item.result_image_url ? (
          <Image
            source={{ uri: toThumbnailUrl(item.result_image_url, 300, 400) ?? item.result_image_url }}
            style={styles.tryOnImage}
            contentFit="cover"
            cachePolicy="disk"
            transition={150}
          />
        ) : (
          <ImagePlaceholder
            style={styles.tryOnImage}
            showIcon={false}
          />
        )}

        {/* Video badge for results with videos */}
        {item.result_video_url && (
          <View style={styles.videoBadge}>
            <Video size={16} color="white" />
          </View>
        )}
      </View>

      {/* Try-on name removed for clean TikTok-style grid */}
    </TouchableOpacity>
  );

  const handleTryOnItemPress = useCallback(async (item: TryOnResult) => {
    if (item.result_image_url) {
      // expo-image cache: shared with the grid thumbnails and the modal's
      // ZoomableImage, so this warm-up actually reaches the viewer.
      Image.prefetch(item.result_image_url, { cachePolicy: 'memory-disk' }).catch((error) => {
        console.warn('Unable to prefetch selected try-on image:', error);
      });
    }

    // Show modal immediately with cached data - no loading state
    setSelectedTryOnResult(item);
    setShowTryOnModal(true);
    setIsTryOnModalLoading(false); // Show content immediately

    // Refresh data in background to get latest updates (video, variations, etc.)
    InteractionManager.runAfterInteractions(async () => {
      try {
        const latestResult = await virtualTryOnService.getProfileTryOnResult(item.id);
        if (latestResult) {
          setSelectedTryOnResult(current => {
            if (!current) {
              return current;
            }

            const isSameSession =
              current.id === item.id ||
              current.session_result_ids?.includes(item.id) ||
              item.session_result_ids?.includes(current.id);

            return isSameSession ? latestResult : current;
          });
        }
      } catch (error) {
        console.error('❌ Failed to refresh try-on result in background:', error);
        // Keep showing cached data even if refresh fails
      }
    });
  }, []);

  // The result modal can be opened from the Try On grid or the Videos grid;
  // vertical swipes inside it page through whichever list the user was browsing.
  const modalNavigationList = activeTab === 'videos' ? videoResults : imageTryOnResults;

  const selectedTryOnIndex = useMemo(() => {
    if (!selectedTryOnResult) return -1;
    return modalNavigationList.findIndex(result =>
      result.id === selectedTryOnResult.id ||
      result.session_result_ids?.includes(selectedTryOnResult.id) ||
      selectedTryOnResult.session_result_ids?.includes(result.id)
    );
  }, [modalNavigationList, selectedTryOnResult]);

  const handleNavigateLook = useCallback((direction: 1 | -1) => {
    if (selectedTryOnIndex < 0) return;
    const nextItem = modalNavigationList[selectedTryOnIndex + direction];
    if (!nextItem) return;
    handleTryOnItemPress(nextItem);
  }, [selectedTryOnIndex, modalNavigationList, handleTryOnItemPress]);

  // Best displayable image for a look's mid-swipe preview in the modal.
  const lookPreviewImage = useCallback((item?: TryOnResult): string | null => {
    if (!item) return null;
    return item.result_image_url
      ?? item.profile_gallery_variations?.find(variation => variation.image_url)?.image_url
      ?? item.variations?.find(variation => variation.image_url)?.image_url
      ?? null;
  }, []);

  // Warm the base image of the looks directly above/below the open one so a
  // vertical swipe lands on an already-cached image.
  useEffect(() => {
    if (!showTryOnModal || selectedTryOnIndex < 0) return;
    const neighborUrls = [
      modalNavigationList[selectedTryOnIndex - 1]?.result_image_url,
      modalNavigationList[selectedTryOnIndex + 1]?.result_image_url,
    ].filter((url): url is string => Boolean(url));
    if (neighborUrls.length > 0) {
      Image.prefetch(neighborUrls, { cachePolicy: 'memory-disk' }).catch(() => {});
    }
  }, [showTryOnModal, selectedTryOnIndex, modalNavigationList]);

  // Render liked item
  const handleUnlikeLikedItem = useCallback(async (item: LikedProfileItem, event?: any) => {
    event?.stopPropagation?.();
    setLikedItems(prev => removeLikedProfileItem(prev, item.id));

    if (selectedLikedItem?.id === item.id) {
      setShowLikedItemModal(false);
      setSelectedLikedItem(null);
    }

    try {
      await Promise.allSettled([
        savedItemsService.unsaveItem(item.id),
        authUser?.id && isDatabaseFavoriteItemId(item.id)
          ? favoritesService.removeFavorite(authUser.id, item.id)
          : Promise.resolve(),
        // Unliking also stops price alerts for it.
        item.url && watchedPriceUrls.has(item.url)
          ? priceWatchService.stopWatch(item.url)
          : Promise.resolve(),
      ]);
      if (item.url) {
        const url = item.url;
        setWatchedPriceUrls(prev => { if (!prev.has(url)) return prev; const next = new Set(prev); next.delete(url); return next; });
      }
    } catch (error) {
      console.error('❌ Failed to unlike item:', error);
    }
  }, [authUser?.id, selectedLikedItem?.id, watchedPriceUrls]);

  const handleTogglePriceWatch = useCallback(async (item: LikedProfileItem, event?: any) => {
    event?.stopPropagation?.();
    const url = item.url;
    if (!url || !authUser?.id || pendingPriceUrl) return;
    haptics.tap();
    setPendingPriceUrl(url);
    const watching = watchedPriceUrls.has(url);
    try {
      if (watching) {
        await priceWatchService.stopWatch(url);
        setWatchedPriceUrls(prev => { const next = new Set(prev); next.delete(url); return next; });
        showToast('Price alerts off for this item.', 'info');
        return;
      }
      const result = await priceWatchService.startWatch(item);
      if (!result.ok) {
        showToast(result.message ?? 'Could not start tracking this price.', result.code === 'unsupported_store' ? 'info' : 'error');
        return;
      }
      setWatchedPriceUrls(prev => new Set(prev).add(url));
      // Asks for notification permission the first time; registers this device.
      const push = await pushNotificationService.syncForAuthenticatedUser(authUser.id).catch(() => null);
      showToast(push && !push.permissionsGranted
        ? 'Watching the price. Turn on notifications in Settings to hear about drops.'
        : "Watching the price. We'll let you know if it drops.", push && !push.permissionsGranted ? 'warning' : 'success');
    } catch (error) {
      console.error('❌ Price watch toggle failed:', error);
      showToast('Could not update price alerts. Please try again.', 'error');
    } finally {
      setPendingPriceUrl(null);
    }
  }, [authUser?.id, pendingPriceUrl, showToast, watchedPriceUrls]);

  const renderLikedItem = ({ item, index }: { item: LikedProfileItem; index: number }) => {
    const priceWatchable = canWatchPrice(item);
    const priceWatched = !!item.url && watchedPriceUrls.has(item.url);
    return (
      <TouchableOpacity
        style={[
          styles.tryOnItem,
          index % PROFILE_GRID_COLUMNS === PROFILE_GRID_COLUMNS - 1
            ? styles.gridItemEnd
            : styles.gridItemSpacing,
        ]}
        onPress={() => handleLikedItemPress(item)}
      >
        <View style={styles.tryOnImageContainer}>
          {item.image ? (
            <Image
              source={{ uri: toThumbnailUrl(item.image, 300, 400) ?? item.image }}
              style={styles.tryOnImage}
              contentFit="cover"
              cachePolicy="disk"
              transition={150}
            />
          ) : (
            <ImagePlaceholder
              style={styles.tryOnImage}
              showIcon={false}
            />
          )}

          {/* Heart badge to indicate it's liked */}
          <TouchableOpacity
            style={styles.likedBadge}
            onPress={(event) => handleUnlikeLikedItem(item, event)}
            hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
            activeOpacity={0.8}
          >
            <Heart size={14} color="#FF3040" fill="#FF3040" />
          </TouchableOpacity>

          {priceWatchable && (
            <TouchableOpacity
              style={[styles.priceWatchBadge, priceWatched && styles.priceWatchBadgeActive]}
              onPress={(event) => handleTogglePriceWatch(item, event)}
              disabled={pendingPriceUrl === item.url}
              hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
              activeOpacity={0.8}
              accessibilityRole="switch"
              accessibilityState={{ checked: priceWatched, busy: pendingPriceUrl === item.url }}
              accessibilityLabel={priceWatched ? 'Stop price drop alerts' : 'Alert me when the price drops'}
            >
              {priceWatched
                ? <BellRing size={14} color="#FFFFFF" />
                : <Bell size={14} color={colors.text.primary} />}
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const handleLikedItemPress = (item: LikedProfileItem) => {
    setSelectedLikedItem({
      ...item,
      id: item.id,
      title: item.title,
      brand: item.brand,
      price: item.price,
      currency: item.currency,
      originalPrice: item.originalPrice,
      image: item.image,
      url: item.url,
      discount: item.discount,
    });
    setShowLikedItemModal(true);
  };

  const handleCloseLikedItemModal = () => {
    setShowLikedItemModal(false);
    setSelectedLikedItem(null);
  };

  const handleTryOnLikedItem = useCallback(() => {
    if (!selectedLikedItem?.image) return;

    const productTitle = selectedLikedItem.title || 'Liked item';
    haptics.tap();
    setShowLikedItemModal(false);
    (navigation as any).navigate('Main', {
      screen: 'TryOn',
      params: {
        preparation: buildFullImagePreparationRequest({
          sourceImageUrl: selectedLikedItem.image,
          sourceTitle: productTitle,
          sourceType: 'search',
          label: productTitle,
        }),
      },
    });
  }, [navigation, selectedLikedItem]);

  const handleCloseTryOnModal = () => {
    setShowTryOnModal(false);
    setSelectedTryOnResult(null);
  };

  // Enhanced video generation callback with deduplication
  const handleVideoGenerated = useCallback(async () => {
    console.log('🎬 Video generated callback - refreshing try-on results');
    await loadTryOnResults();

    if (selectedTryOnResult?.id) {
      try {
        const refreshed = await virtualTryOnService.getProfileTryOnResult(selectedTryOnResult.id);
        if (refreshed) {
          setSelectedTryOnResult(refreshed);
        }
      } catch (error) {
        console.error('❌ Failed to refresh selected try-on result after video generation:', error);
      }
    }
  }, [loadTryOnResults, selectedTryOnResult?.id]);

  // Pull-to-refresh handler
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      // Reload profile data and current tab data in parallel
      const promises = [loadProfileData()];
      promises.push(loadUsageSummary());

      if (activeTab === 'tryOn') {
        promises.push(loadTryOnResults());
      } else if (activeTab === 'liked') {
        promises.push(loadLikedItems());
      }

      await Promise.all(promises);
      console.log('✅ Profile data refreshed via pull-to-refresh');
    } catch (error) {
      console.error('❌ Error refreshing profile:', error);
    } finally {
      setRefreshing(false);
    }
  }, [loadProfileData, loadUsageSummary, loadTryOnResults, loadLikedItems, activeTab]);


  const handleSaveTryOnResult = async () => {
    if (!selectedTryOnResult) return;

    try {
      // Here you would call a service to save the try-on result to favorites
      console.log('Saving try-on result to favorites:', selectedTryOnResult.id);
      // await virtualTryOnService.saveTryOnResultToFavorites(selectedTryOnResult.id);
      Alert.alert('Success', 'Try-on result saved to favorites!');
    } catch (error) {
      console.error('Error saving result:', error);
      Alert.alert('Error', 'Failed to save result. Please try again.');
    }
  };

  const handleShopTheLook = () => {
    if (!selectedTryOnResult) return;

    // Here you would navigate to the shop screen with the items from this try-on
    console.log('Shopping the look for try-on result:', selectedTryOnResult.id);
    Alert.alert('Shop the Look', 'This would open the shop with similar items!');
  };

  // Delete try-on result handler
  const handleDeleteTryOnResult = useCallback((result: TryOnResult) => {
    Alert.alert(
      'Delete Try-On',
      'Are you sure you want to delete this try-on result? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              console.log('🗑️ Starting deletion for try-on result:', result.id);

              // Show loading state
              setLoadingTryOns(true);

              const deleteResult = await virtualTryOnService.deleteTryOnSession(
                result.session_root_result_id ?? result.id
              );

              if (deleteResult.success) {
                console.log('✅ Delete successful, updating UI immediately');

                // IMMEDIATELY update local state by filtering out the deleted item
                // This provides instant UI feedback without waiting for database refetch
                setTryOnResults(prev => {
                  const updated = prev.filter(item => item.id !== result.id);
                  console.log('📋 Updated tryOnResults:', {
                    before: prev.length,
                    after: updated.length,
                    deletedId: result.id
                  });
                  return updated;
                });

                // Close modal AFTER state update
                setShowTryOnModal(false);
                setSelectedTryOnResult(null);

                showToast('Try-on result deleted successfully', 'success');

                // Verify deletion by reloading from database after a short delay
                setTimeout(async () => {
                  console.log('🔄 Verifying deletion by reloading from database...');
                  try {
                    const updatedResults = await virtualTryOnService.getProfileTryOnResults();
                    const stillExists = updatedResults.some(item => item.id === result.id);

                    if (stillExists) {
                      console.error('🚨 CRITICAL: Item still exists in database after deletion!');
                      console.error('🚨 This indicates an RLS policy or permission issue');
                      // Reload the full list to show the item is back
                      await loadTryOnResults();
                      Alert.alert(
                        'Deletion Failed',
                        'The item was not permanently deleted. This may be a permissions issue. Please contact support.',
                        [{ text: 'OK' }]
                      );
                    } else {
                      console.log('✅ Deletion verified - item does not exist in database');
                    }
                  } catch (verifyError) {
                    console.error('❌ Error verifying deletion:', verifyError);
                  }
                }, 1000);

              } else {
                console.error('❌ Delete failed:', deleteResult.error);

                // Show specific error message to user
                const errorMessage = deleteResult.error || 'Failed to delete try-on result. Please try again.';

                // Check for RLS-specific error
                if (errorMessage.includes('RLS') || errorMessage.includes('Permission denied')) {
                  Alert.alert(
                    'Permission Error',
                    'Unable to delete this item due to security restrictions. Please contact support.\n\nTechnical details: ' + errorMessage,
                    [{ text: 'OK' }]
                  );
                } else {
                  Alert.alert(
                    'Deletion Failed',
                    errorMessage,
                    [{ text: 'OK' }]
                  );
                }
              }
            } catch (error: any) {
              console.error('❌ Unexpected error deleting try-on result:', error);
              Alert.alert(
                'Error',
                error?.message || 'An unexpected error occurred while deleting. Please try again.',
                [{ text: 'OK' }]
              );
            } finally {
              setLoadingTryOns(false);
            }
          }
        }
      ]
    );
  }, [loadTryOnResults, showToast]);

  // Navigate to chat with try-on context handler
  const handleEditInCanvas = useCallback((result: TryOnResult, selectedImageUrl?: string | null) => {
    // Close the result modal, then load the result onto the Try On canvas to
    // keep editing it (composite mode). editNonce makes repeated taps re-fire.
    // editVariationImageUrl carries the variation the user was viewing so the
    // canvas opens on that exact look (pose/scene/color/video) not the base.
    setShowTryOnModal(false);
    setSelectedTryOnResult(null);
    navigation.navigate('Main', {
      screen: 'TryOn',
      params: {
        editResult: result,
        editNonce: Date.now(),
        editVariationImageUrl: selectedImageUrl ?? undefined,
      },
    });
  }, [navigation]);

  const renderTabButton = (tab: TabType, label: string, icon: React.ReactNode) => (
    <TouchableOpacity
      style={[
        styles.tabButton,
        activeTab === tab && styles.activeTabButton
      ]}
      onPress={() => {
        if (activeTab !== tab) haptics.tick();
        setActiveTab(tab);
      }}
    >
      <View style={styles.tabContent}>
        {icon}
        <AppText
          variant="small"
          style={StyleSheet.flatten([
            styles.tabLabel,
            activeTab === tab ? styles.activeTabLabel : undefined
          ])}
        >
          {label}
        </AppText>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >

        {/* Simplified Profile Header */}
        <View style={styles.profileHeader}>
          <TouchableOpacity
            style={[styles.headerActionButton, styles.premiumActionButton, styles.premiumActionFloating]}
            onPress={handleCrownPress}
            activeOpacity={0.8}
          >
            <Crown color={colors.primary} size={20} />
          </TouchableOpacity>

          {/* Credit Dropdown */}
          <CreditDropdown
            visible={showCreditDropdown}
            onClose={() => setShowCreditDropdown(false)}
            onViewDetails={handleUpgradePress}
            tier={subscriptionTier}
            tierName={tierConfig.name}
            tryOns={{ remaining: tryOnCreditsRemaining, total: tryOnCreditsTotal }}
            variations={{ remaining: variationCreditsRemaining, total: variationCreditsTotal }}
            videos={{ remaining: videoCreditsRemaining, total: videoCreditsTotal }}
            resetDate={usageResetLabel}
            position={{ top: 60, left: 20 }}
          />
          {/* Header Actions - Top Right */}
          <View style={styles.headerActions}>
            <TouchableOpacity style={styles.headerActionButton} onPress={handleSettings}>
              <Settings color={colors.text.primary} size={24} />
            </TouchableOpacity>
          </View>

          {/* Centered Profile Image */}
          <View style={styles.profileImageContainer}>
            {user.profileImage ? (
              <Image
                source={{ uri: toThumbnailUrl(user.profileImage, 300, 300) ?? user.profileImage }}
                style={styles.profileImage}
                contentFit="cover"
                cachePolicy="disk"
              />
            ) : (
              <View style={styles.profileImagePlaceholder}>
                <User color={colors.text.secondary} size={48} />
              </View>
            )}
          </View>

        {/* Centered User Name */}
        <AppText variant="large" style={styles.userName}>
          {user.name}
        </AppText>

      </View>

        {/* Tabs */}
        <View style={styles.tabsContainer}>
          {renderTabButton('tryOn', 'Try On',
            <Shirt
                                color={activeTab === 'tryOn' ? colors.primary : colors.text.secondary}
              size={16}
            />
          )}
          {renderTabButton('videos', 'Videos',
            <Video
                                color={activeTab === 'videos' ? colors.primary : colors.text.secondary}
              size={16}
            />
          )}
          {renderTabButton('orders', 'Orders',
            <ShoppingBag
                                color={activeTab === 'orders' ? colors.primary : colors.text.secondary}
              size={16}
            />
          )}
          {renderTabButton('liked', 'Liked',
            <Heart
                                color={activeTab === 'liked' ? colors.primary : colors.text.secondary}
              size={16}
            />
          )}
        </View>

        {/* Content Grid */}
        <View style={styles.contentContainer}>
          {loadingTryOns && activeTab === 'tryOn' ? (
            <LoadingStateBlock message="Loading your looks...">
              <ProfileThumbnailGridSkeleton />
            </LoadingStateBlock>
          ) : (
            activeTab === 'tryOn' ? (
              <>

                <FlatList
                  data={imageTryOnResults}
                  renderItem={renderTryOnItem}
                  keyExtractor={keyExtractor}
                  numColumns={3}
                  scrollEnabled={false}
                  contentContainerStyle={styles.gridContainer}
                  columnWrapperStyle={styles.gridRow}
                  ItemSeparatorComponent={() => <View style={styles.gridSeparator} />}
                  showsVerticalScrollIndicator={false}
                ListEmptyComponent={
                  <View style={styles.emptyContainer}>
                    <Shirt size={48} color={colors.text.secondary} />
                    <AppText style={styles.emptyText}>No try-on results yet</AppText>
                    <AppText variant="small" style={styles.emptySubtext}>
                      Start trying on clothes to see your results here!
                    </AppText>
                  </View>
                }
              />
              </>
            ) : activeTab === 'videos' ? (
              <FlatList
                data={videoResults}
                renderItem={renderTryOnItem}
                keyExtractor={keyExtractor}
                numColumns={3}
                scrollEnabled={false}
                contentContainerStyle={styles.gridContainer}
                columnWrapperStyle={styles.gridRow}
                ItemSeparatorComponent={() => <View style={styles.gridSeparator} />}
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={
                  <View style={styles.emptyContainer}>
                    <Video size={48} color={colors.text.secondary} />
                    <AppText style={styles.emptyText}>No videos yet</AppText>
                    <AppText variant="small" style={styles.emptySubtext}>
                      Use "Bring to Life" on your try-on results to create videos!
                    </AppText>
                  </View>
                }
              />
            ) : activeTab === 'liked' ? (
              loadingLiked ? (
                <LoadingStateBlock message="Loading liked items...">
                  <ProfileThumbnailGridSkeleton />
                </LoadingStateBlock>
              ) : (
                <FlatList
                  data={likedItems}
                  renderItem={renderLikedItem}
                  keyExtractor={(item) => item.id}
                  numColumns={3}
                  scrollEnabled={false}
                  contentContainerStyle={styles.gridContainer}
                  columnWrapperStyle={styles.gridRow}
                  ItemSeparatorComponent={() => <View style={styles.gridSeparator} />}
                  showsVerticalScrollIndicator={false}
                  ListEmptyComponent={
                    <View style={styles.emptyContainer}>
                      <Heart size={48} color={colors.text.secondary} />
                      <AppText style={styles.emptyText}>No liked items yet</AppText>
                      <AppText variant="small" style={styles.emptySubtext}>
                        Like items from Discover or Search to see them here!
                      </AppText>
                    </View>
                  }
                />
              )
            ) : (
              <FlatList
                data={contentData[activeTab]}
                renderItem={renderContentItem}
                keyExtractor={contentKeyExtractor}
                numColumns={3}
                scrollEnabled={false}
                contentContainerStyle={styles.gridContainer}
                columnWrapperStyle={styles.gridRow}
                ItemSeparatorComponent={() => <View style={styles.gridSeparator} />}
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={null}
              />
            )
          )}
        </View>

        {/* Bottom padding */}
        <View style={{ height: tabBarHeight + 16 }} />
      </ScrollView>

      {/* Try-On Result Modal */}
      <TryOnResultModal
        visible={showTryOnModal}
        onClose={handleCloseTryOnModal}
        tryOnResult={selectedTryOnResult}
        isLoading={isTryOnModalLoading}
        onSave={handleSaveTryOnResult}
        onShopLook={handleShopTheLook}
        onVideoGenerated={handleVideoGenerated} // Uses enhanced callback with deduplication
        onDelete={handleDeleteTryOnResult}
        onReturnToCanvas={handleEditInCanvas}
        onUpgrade={handleUpgradePress}
        onNavigateLook={handleNavigateLook}
        lookPosition={selectedTryOnIndex >= 0
          ? { current: selectedTryOnIndex + 1, total: modalNavigationList.length }
          : null}
        previousLookImageUrl={selectedTryOnIndex > 0
          ? lookPreviewImage(modalNavigationList[selectedTryOnIndex - 1])
          : null}
        nextLookImageUrl={selectedTryOnIndex >= 0
          ? lookPreviewImage(modalNavigationList[selectedTryOnIndex + 1])
          : null}
      />

      {/* Settings Modal */}
      <SettingsModal
        visible={showSettingsModal}
        onClose={handleSettingsClose}
        onEditProfile={handleEditProfile}
        onEditProfileSave={handleEditProfileSave}
        onSubscription={handleSubscription}
        onNotifications={handleNotifications}
        onSupport={handleSupport}
        onAbout={handleAbout}
        onReport={handleReport}
        onPrivacy={handlePrivacy}
        onTerms={handleTerms}
        onLogOut={handleSignOut}
        onDeleteAccount={handleDeleteAccount}
        isAuthenticated={isAuthenticated}
        onSignIn={handleSignIn}
        user={authUser}
        getProfile={getProfile}
        updateProfile={updateProfile}
        subscriptionTier={subscriptionTier}
        subscriptionIntroActive={introPeriodActive}
        subscriptionUsage={{
          tryOnCreditsTotal,
          tryOnCreditsUsed,
          tryOnCreditsRemaining,
          videoCreditsTotal,
          videoCreditsUsed,
          videoCreditsRemaining,
          usageResetLabel,
        }}
        onSelectSubscriptionPlan={handlePlanSelection}
        onSubscriptionUpdated={handleSubscriptionUpdated}
        subscriptionEntryRequest={subscriptionEntryRequest}
      />

      {/* Auth Modal */}
      <AuthModal
        visible={showAuthModal}
        onClose={handleAuthModalClose}
        onGoogleSignIn={handleGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
      />

      {/* Email Sign In Modal */}
      <EmailSignInModal
        visible={showEmailModal}
        onClose={handleEmailModalClose}
        onBack={handleEmailModalBack}
        onSignIn={handleEmailPasswordSignIn}
      />

      {/* Liked Item Details Modal */}
      {selectedLikedItem && (
        <ProductDetailsModal
          visible={showLikedItemModal}
          onClose={handleCloseLikedItemModal}
          product={selectedLikedItem}
          onTryOn={handleTryOnLikedItem}
          onSelectSimilar={item => setSelectedLikedItem({ ...item, productSource: item.source })}
          isSaved={likedItems.some(item => item.id === selectedLikedItem.id)}
          onSave={async () => {
            if (likedItems.some(item => item.id === selectedLikedItem.id)) { await handleUnlikeLikedItem(selectedLikedItem); return; }
            const saved = await savedItemsService.toggleItemSaved({ ...selectedLikedItem, price: String(selectedLikedItem.price || ''), source: 'web', productSource: selectedLikedItem.productSource, savedAt: new Date().toISOString() });
            if (saved) await loadLikedItems();
          }}
          onAddToWardrobe={async () => {
            try {
              const result = await searchItemToWardrobeService.saveToWardrobe({
                id: selectedLikedItem.id, title: selectedLikedItem.title,
                brand: selectedLikedItem.brand, price: selectedLikedItem.priceLabel ?? String(selectedLikedItem.price || ''),
                image: selectedLikedItem.image, url: selectedLikedItem.url, source: 'web',
              });
              setToastMessage(result.message);
              setToastType(result.success ? 'success' : 'error');
              setToastVisible(true);
              if (result.success) handleCloseLikedItemModal();
            } catch {
              setToastMessage('Unable to add this item. Please try again.');
              setToastType('error');
              setToastVisible(true);
            }
          }}
        />
      )}

      {/* Edit Profile Modal removed - now integrated within SettingsModal */}
      <FeatureTip id="tip_profile_results" />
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
  scrollView: {
    flex: 1,
  },
  profileHeader: {
    backgroundColor: colors.background.main,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 20,
    alignItems: 'center',
    position: 'relative',
  },
  headerActions: {
    position: 'absolute',
    top: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerActionButton: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16,
    backgroundColor: colors.background.off,
  },
  premiumActionButton: {
    backgroundColor: colors.primaryLight,
  },
  premiumActionFloating: {
    position: 'absolute',
    top: 20,
    left: 20,
  },
  profileImageContainer: {
    marginTop: 20,
    marginBottom: 16,
  },
  profileImage: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.background.off,
  },
  profileImagePlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.primaryLight,
  },
  userName: {
    fontWeight: '700',
    color: colors.text.primary,
    fontSize: 24,
    textAlign: 'center',
    marginBottom: 20,
  },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: colors.background.main,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  activeTabButton: {
          borderBottomColor: colors.primary,
  },
  tabContent: {
    alignItems: 'center',
    gap: 4,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text.secondary,
  },
  activeTabLabel: {
          color: colors.primary,
  },
  contentContainer: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  gridContainer: {
    padding: PROFILE_GRID_HORIZONTAL_PADDING,
  },
  gridRow: {
    justifyContent: 'flex-start',
  },
  gridItemSpacing: {
    marginRight: PROFILE_GRID_GAP,
  },
  gridItemEnd: {
    marginRight: 0,
  },
  gridSeparator: {
    height: 4,
  },
  contentItem: {
    width: itemWidth,
    alignItems: 'center',
  },
  contentImageContainer: {
    width: itemWidth,
    height: itemWidth,
    marginBottom: 8,
  },
  contentImage: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
  },
  contentTitle: {
    textAlign: 'center',
    color: colors.text.primary,
  },

  // Try-on specific styles - TikTok-style clean look
  tryOnItem: {
    width: itemWidth,
    backgroundColor: colors.background.main,
    borderRadius: 4,
    overflow: 'hidden',
  },

  tryOnImageContainer: {
    position: 'relative',
    aspectRatio: 3/4,
    backgroundColor: colors.background.off,
  },

  tryOnImage: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  priceWatchBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },

  priceWatchBadgeActive: {
    backgroundColor: colors.text.primary,
  },

  likedBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  statusIndicator: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },

  statusText: {
    color: 'white',
    fontSize: 10,
    fontWeight: 'bold',
  },

  videoIndicator: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 12,
    padding: 4,
  },

  videoProcessingIndicator: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(255,152,0,0.8)',
    borderRadius: 12,
    padding: 4,
  },

  bringToLifeIndicator: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(121,40,202,0.8)', // Purple to match primary color
    borderRadius: 12,
    padding: 4,
  },

  tryOnName: {
    marginTop: 4,
    textAlign: 'center',
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '500',
  },

  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },

  loadingText: {
    marginTop: 12,
    color: colors.text.secondary,
  },

  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },

  emptyText: {
    marginTop: 16,
    fontWeight: '600',
    color: colors.text.primary,
  },

  emptySubtext: {
    marginTop: 8,
    textAlign: 'center',
    color: colors.text.secondary,
    paddingHorizontal: 20,
  },

});
