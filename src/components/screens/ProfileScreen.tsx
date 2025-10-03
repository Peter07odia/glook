import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  Dimensions,
  Alert,
  Image,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  User,
  Heart,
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
} from 'lucide-react-native';

import { Card, CardContent } from '../ui/Card';
import { Heading, AppText } from '../ui/Typography';
import { Button } from '../ui/Button';
import { colors } from '../../constants/colors';
import { ImagePlaceholder } from '../ui/ImagePlaceholder';
import { useAuth } from '../../contexts/AuthContext';
import { useTryOnContext } from '../../contexts/TryOnContext';
import { useUserStore } from '../../lib/store/userStore';
import { virtualTryOnService, TryOnResult } from '../../services/virtualTryOnService';
import { supabase } from '../../lib/supabase';
import { TryOnResultModal } from '../ui/TryOnResultModal';
import { SettingsModal } from '../ui/SettingsModal';
import { AuthModal } from '../ui/AuthModal';
import { EmailSignInModal } from '../ui/EmailSignInModal';
// EditProfileModal import removed - now integrated within SettingsModal
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../../types/navigation';

const { width: screenWidth } = Dimensions.get('window');
const itemWidth = (screenWidth - 20) / 3; // 3 columns with minimal padding for TikTok-style

type TabType = 'tryOn' | 'videos' | 'orders' | 'liked';

interface ContentItem {
  id: string;
  image?: string;
  title: string;
}

type ProfileScreenNavigationProp = StackNavigationProp<RootStackParamList>;

export default function ProfileScreen() {
  const navigation = useNavigation<ProfileScreenNavigationProp>();
  const { shouldShowOnboarding, getOnboardingCompletionPercentage } = useUserStore();
  const { hasNewResults, markResultsAsRead, getAndClearPendingResults } = useTryOnContext();
  const [activeTab, setActiveTab] = useState<TabType>('tryOn');
  const [profileDescription, setProfileDescription] = useState('Fashion enthusiast & style explorer');
  const [tryOnResults, setTryOnResults] = useState<TryOnResult[]>([]);
  const [loadingTryOns, setLoadingTryOns] = useState(false);
  const [selectedTryOnResult, setSelectedTryOnResult] = useState<TryOnResult | null>(null);
  const [showTryOnModal, setShowTryOnModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  // showEditProfileModal removed - now integrated within SettingsModal
  const [profileData, setProfileData] = useState<any>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Get authentication state
  const { user: authUser, isAuthenticated, signIn, signOut, getProfile, updateProfile, deleteAccount } = useAuth();

  // Prevent duplicate API calls with ref
  const loadingRef = useRef(false);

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

  // Load profile data when user is authenticated
  useEffect(() => {
    if (isAuthenticated) {
      loadProfileData();
    }
  }, [isAuthenticated, loadProfileData]);

  const user = {
    username: profileData?.username ? `@${profileData.username}` : (authUser?.email ? `@${authUser.email.split('@')[0]}` : '@guest'),
    name: profileData?.full_name || authUser?.email?.split('@')[0] || 'Guest User',
    profileImage: profileData?.avatar_url || null,
    followers: 0,
    following: 0,
  };

  // Enhanced deduplication utility function with dismissed result filtering
  const deduplicateAndFilterResults = useCallback((results: TryOnResult[]): TryOnResult[] => {
    const seen = new Set<string>();
    const imageUrlsSeen = new Set<string>();
    const uniqueResults: TryOnResult[] = [];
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

      // Enhanced duplicate detection by ID and image URL
      const isDuplicateById = seen.has(result.id);
      const isDuplicateByImage = result.result_image_url && imageUrlsSeen.has(result.result_image_url);

      if (isDuplicateById || isDuplicateByImage) {
        console.log('🚫 Filtering duplicate result:', {
          id: result.id,
          duplicateById: isDuplicateById,
          duplicateByImage: isDuplicateByImage
        });
        continue;
      }

      // Mark as seen
      seen.add(result.id);
      if (result.result_image_url) {
        imageUrlsSeen.add(result.result_image_url);
      }
      uniqueResults.push(result);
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
          const { error } = await supabase
            .from('virtual_tryon_results')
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
      const results = await virtualTryOnService.getTryOnResults();
      console.log('📸 Raw try-on results loaded:', results.length);

      // Run comprehensive database cleanup first
      const cleanupStats = await cleanupTryOnDatabase(results);
      if (cleanupStats.deleted > 0 || cleanupStats.fixed > 0) {
        console.log(`🧹 Database cleanup: ${cleanupStats.deleted} deleted, ${cleanupStats.fixed} fixed`);
        // Reload results after cleanup
        const updatedResults = await virtualTryOnService.getTryOnResults();
        const cleanResults = deduplicateAndFilterResults(updatedResults);
        setTryOnResults(cleanResults);
      } else {
        // Apply enhanced deduplication and filtering
        const cleanResults = deduplicateAndFilterResults(results);
        console.log('✅ Setting clean try-on results:', cleanResults.length);
        setTryOnResults(cleanResults);
      }
    } catch (error) {
      console.error('❌ Failed to load try-on results:', error);
    } finally {
      setLoadingTryOns(false);
      loadingRef.current = false;
    }
  }, [deduplicateAndFilterResults, cleanupTryOnDatabase]);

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
            const updatedResults = await virtualTryOnService.getTryOnResults();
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
  const videoResults = tryOnResults.filter(result =>
    result.result_video_url || result.processing_status === 'processing'
  );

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
  const handleNotifications = () => {
    Alert.alert('Notifications', 'Notification settings coming soon!');
  };

  const handleSubscription = () => {
    Alert.alert('My Subscription', 'Subscription management coming soon!');
  };

  const handleSupport = () => {
    Alert.alert('Support', 'Support center coming soon!');
  };

  const handleAbout = () => {
    Alert.alert('About', 'About Colors of Life coming soon!');
  };

  const handleReport = () => {
    Alert.alert('Report a problem', 'Problem reporting coming soon!');
  };

  const handlePrivacy = () => {
    Alert.alert('Privacy Policy', 'Privacy policy coming soon!');
  };

  const handleTerms = () => {
    Alert.alert('Terms of Use', 'Terms of use coming soon!');
  };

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
      'Are you sure you want to sign out?',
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

  const renderContentItem = ({ item }: { item: ContentItem }) => (
    <TouchableOpacity style={styles.contentItem}>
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
      style={styles.tryOnItem}
      onPress={() => handleTryOnItemPress(item)}
    >
      <View style={styles.tryOnImageContainer}>
        {item.result_image_url ? (
          <Image
            source={{ uri: item.result_image_url }}
            style={styles.tryOnImage}
            resizeMode="cover"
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

  const handleTryOnItemPress = (item: TryOnResult) => {
    setSelectedTryOnResult(item);
    setShowTryOnModal(true);
  };

  const handleCloseTryOnModal = () => {
    setShowTryOnModal(false);
    setSelectedTryOnResult(null);
  };

  // Enhanced video generation callback with deduplication
  const handleVideoGenerated = useCallback(() => {
    console.log('🎬 Video generated callback - refreshing try-on results');
    loadTryOnResults();
  }, [loadTryOnResults]);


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

  const renderTabButton = (tab: TabType, label: string, icon: React.ReactNode) => (
    <TouchableOpacity
      style={[
        styles.tabButton,
        activeTab === tab && styles.activeTabButton
      ]}
      onPress={() => setActiveTab(tab)}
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
    <SafeAreaView style={styles.container}>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>

        {/* Simplified Profile Header */}
        <View style={styles.profileHeader}>
          {/* Header Actions - Top Right */}
          <View style={styles.headerActions}>
            {/* Settings Icon */}
            <TouchableOpacity style={styles.headerActionButton} onPress={handleSettings}>
              <Settings color={colors.text.primary} size={24} />
            </TouchableOpacity>
          </View>

          {/* Centered Profile Image */}
          <View style={styles.profileImageContainer}>
            {user.profileImage ? (
              <Image
                source={{ uri: user.profileImage }}
                style={styles.profileImage}
                resizeMode="cover"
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
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
              <AppText style={styles.loadingText}>Loading your try-ons...</AppText>
            </View>
          ) : (
            activeTab === 'tryOn' ? (
              <>

                <FlatList
                  data={tryOnResults}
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
        <View style={styles.bottomPadding} />
      </ScrollView>

      {/* Try-On Result Modal */}
      <TryOnResultModal
        visible={showTryOnModal}
        onClose={handleCloseTryOnModal}
        tryOnResult={selectedTryOnResult}
        onSave={handleSaveTryOnResult}
        onShopLook={handleShopTheLook}
        onVideoGenerated={handleVideoGenerated} // Uses enhanced callback with deduplication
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

      {/* Edit Profile Modal removed - now integrated within SettingsModal */}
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
    padding: 4,
  },
  gridRow: {
    justifyContent: 'space-between',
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
  bottomPadding: {
    height: 100, // Extra space for bottom navigation
  },

  // Try-on specific styles - TikTok-style clean look
  tryOnItem: {
    width: itemWidth,
    backgroundColor: colors.background.main,
    borderRadius: 4,
    overflow: 'hidden',
    marginHorizontal: 2,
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