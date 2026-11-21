import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Animated,
  TextInput,
  Alert,
  Image,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import {
  ChevronLeft,
  User,
  Bell,
  CreditCard,
  HelpCircle,
  Info,
  Flag,
  LogOut,
  Shield,
  FileText,
  Camera,
  Upload,
  X,
  Trash2,
  CheckCircle,
  Circle,
  RotateCcw,
  Mail,
} from 'lucide-react-native';
import { describeAccount } from '../../lib/accountIdentity';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Heading, AppText } from './Typography';
import { Button } from './Button';
import { SubscriptionPlansContent, UsageSnapshot } from './SubscriptionModal';
import { NotificationSettingsContent } from './NotificationSettingsContent';
import { SubscriptionTierKey } from '../../constants/subscriptions';
import { colors } from '../../constants/colors';
import { useUserStore } from '../../lib/store/userStore';
import { useAppFlowStore } from '../../lib/store/appFlowStore';
import {
  extractStylePreferences,
  extractClothingSizes,
  extractBodyMeasurements,
  extractPreferredBrands,
  hasCompletedOnboarding,
  normalizeProfileGender,
} from '../../services/profileService';
import { discoverFeedService } from '../../services/discoverFeedService';
import GenderSelection from '../onboarding/GenderSelection';
import SizeSelection from '../onboarding/SizeSelection';
import VisualJourney from '../onboarding/VisualJourney';
import { onboardingStyles } from '../onboarding/styleCatalog';
import BrandSelection from '../onboarding/BrandSelection';
import EdgeSwipeBack from '../navigation/EdgeSwipeBack';

type SettingsScreen = 'main' | 'editProfile' | 'preferences' | 'subscription' | 'notifications';

interface ProfileData {
  full_name: string | null;
  avatar_url: string | null;
}

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  onEditProfile: () => void;
  onEditProfileSave?: () => void;
  onSubscription: () => Promise<boolean>;
  onNotifications: () => void;
  onSupport: () => void;
  onAbout: () => void;
  onReport: () => void;
  onPrivacy: () => void;
  onTerms: () => void;
  onLogOut: () => void;
  isAuthenticated: boolean;
  onSignIn?: () => void;
  onDeleteAccount?: () => void;
  // For integrated edit profile
  user?: any;
  getProfile?: () => Promise<any>;
  updateProfile?: (data: any) => Promise<{ error?: Error }>;
  subscriptionTier: SubscriptionTierKey;
  subscriptionIntroActive: boolean;
  subscriptionUsage: UsageSnapshot;
  onSelectSubscriptionPlan: (tier: SubscriptionTierKey) => void;
  onSubscriptionUpdated?: () => void | Promise<void>;
  subscriptionEntryRequest: number;
}

interface SettingItemProps {
  icon: React.ReactNode;
  title: string;
  onPress: () => void;
  isLast?: boolean;
  showChevron?: boolean;
  textColor?: string;
}

const SettingItem: React.FC<SettingItemProps> = ({
  icon,
  title,
  onPress,
  isLast = false,
  showChevron = true,
  textColor = colors.text.primary,
}) => (
  <TouchableOpacity
    style={[styles.settingItem, isLast && styles.lastSettingItem]}
    onPress={onPress}
    activeOpacity={0.7}
  >
    <View style={styles.settingItemContent}>
      <View style={styles.settingItemLeft}>
        <View style={styles.iconContainer}>
          {icon}
        </View>
        <AppText style={StyleSheet.flatten([styles.settingItemText, { color: textColor }])}>
          {title}
        </AppText>
      </View>
      {showChevron && (
        <View style={styles.chevronContainer}>
          <ChevronLeft
            size={16}
            color={colors.text.tertiary}
            style={styles.chevronRight}
          />
        </View>
      )}
    </View>
  </TouchableOpacity>
);

interface SectionProps {
  title?: string;
  children: React.ReactNode;
  isLast?: boolean;
}

// Read-only "Signed in as" row so people know which account holds their data
// before they sign out.
const SignedInAccountRow: React.FC<{ user?: any }> = ({ user }) => {
  const { emailLabel, methodLabel } = describeAccount(user);
  if (!emailLabel) return null;
  return (
    <View
      style={styles.settingItem}
      accessible
      accessibilityLabel={`Signed in as ${emailLabel}${methodLabel ? `, with ${methodLabel}` : ''}`}
      testID="settings-signed-in-account"
    >
      <View style={styles.settingItemContent}>
        <View style={styles.settingItemLeft}>
          <View style={styles.iconContainer}>
            <Mail size={20} color={colors.text.secondary} />
          </View>
          <View style={styles.accountIdentityText}>
            <AppText variant="small" style={styles.accountIdentityLabel}>
              {methodLabel ? `Signed in with ${methodLabel}` : 'Signed in as'}
            </AppText>
            <AppText style={styles.accountIdentityEmail} numberOfLines={1}>
              {emailLabel}
            </AppText>
          </View>
        </View>
      </View>
    </View>
  );
};

const Section: React.FC<SectionProps> = ({ title, children, isLast = false }) => (
  <View style={[styles.section, isLast && styles.lastSection]}>
    {title && (
      <View style={styles.sectionHeader}>
        <AppText variant="small" style={styles.sectionTitle}>
          {title.toUpperCase()}
        </AppText>
      </View>
    )}
    <View style={styles.sectionContent}>
      {children}
    </View>
  </View>
);

type PreferenceStepId = 'gender' | 'sizes' | 'styles' | 'budget' | 'brands';

type GenderDraft = 'male' | 'female' | 'non-binary' | 'prefer-not-to-say' | '';
type FitDraft = 'tight' | 'regular' | 'relaxed' | 'oversized' | '';

interface PreferenceDraft {
  gender: GenderDraft;
  sizes: {
    tops: string;
    bottoms: string;
    shoes: string;
    bottomSizeMode: 'us' | 'waist' | '';
    fitScale: 'petite' | 'regular' | 'tall' | 'plus' | '';
    braBand: string;
    braCup: string;
  };
  measurements: {
    bust: string;
    waist: string;
    hips: string;
  };
  fitPreference: FitDraft;
  styles: string[];
  budgetRange: string;
  brandsText: string;
}

interface PreferenceSectionItem {
  id: PreferenceStepId;
  title: string;
  description: string;
  optional?: boolean;
}

const preferenceSections: Array<{ title: string; items: PreferenceSectionItem[] }> = [
  {
    title: 'Basic Info',
    items: [
      {
        id: 'gender',
        title: 'Gender',
        description: 'Used to personalize recommendations and avatars.',
      },
      {
        id: 'sizes',
        title: 'Size & Fit',
        description: 'Top, bottom, shoe, and fit preferences.',
      },
    ],
  },
  {
    title: 'Style Preferences',
    items: [
      {
        id: 'styles',
        title: 'Style Categories',
        description: 'Pick the looks that feel most like you.',
      },
      {
        id: 'brands',
        title: 'Brands',
        description: 'Choose labels you already love.',
      },
    ],
  },
  {
    title: 'Shopping Preferences',
    items: [
      {
        id: 'budget',
        title: 'Budget Range',
        description: 'Keep results inside your comfort zone.',
      },
    ],
  },
];

const genderOptions: Array<{ value: GenderDraft; label: string }> = [
  { value: 'male', label: 'Men' },
  { value: 'female', label: 'Women' },
  { value: 'non-binary', label: 'Non-binary' },
  { value: 'prefer-not-to-say', label: 'Prefer not to say' },
];

const topSizeOptions = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const bottomSizeOptions = ['0', '2', '4', '6', '8', '10', '12', '14', '24', '26', '28', '30', '32', '34', '36', '38'];
const shoeSizeOptions = ['5', '6', '7', '8', '9', '10', '11', '12', '13'];
const fitOptions: Array<{ value: FitDraft; label: string }> = [
  { value: 'tight', label: 'Tight' },
  { value: 'regular', label: 'Regular' },
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'oversized', label: 'Oversized' },
];
const styleOptions = onboardingStyles.map(({ id, label }) => ({ id, label }));
const budgetOptions = ['Under $100', '$100-$250', '$250-$500', '$500+'];

const emptyPreferenceDraft: PreferenceDraft = {
  gender: '',
  sizes: {
    tops: '',
    bottoms: '',
    shoes: '',
    bottomSizeMode: '',
    fitScale: '',
    braBand: '',
    braCup: '',
  },
  measurements: {
    bust: '',
    waist: '',
    hips: '',
  },
  fitPreference: '',
  styles: [],
  budgetRange: '',
  brandsText: '',
};

const parseBrandsText = (value: string): string[] =>
  value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

const styleLabelById = new Map(styleOptions.map(({ id, label }) => [id, label]));

// One-line, read-only recap of what the user has saved for a preference step.
const formatPreferenceSummary = (step: PreferenceStepId, saved: PreferenceDraft): string => {
  switch (step) {
    case 'gender':
      return genderOptions.find((option) => option.value === saved.gender)?.label ?? '';
    case 'sizes': {
      const fitLabel = fitOptions.find((option) => option.value === saved.fitPreference)?.label;
      return [
        saved.sizes.tops && `Top ${saved.sizes.tops}`,
        saved.sizes.bottoms && `Bottom ${saved.sizes.bottoms}`,
        saved.sizes.shoes && `Shoe ${saved.sizes.shoes}`,
        fitLabel && `${fitLabel} fit`,
      ]
        .filter(Boolean)
        .join(' · ');
    }
    case 'styles':
      return saved.styles.map((id) => styleLabelById.get(id) ?? id).join(', ');
    case 'brands':
      return parseBrandsText(saved.brandsText).join(', ');
    case 'budget':
      return saved.budgetRange;
    default:
      return '';
  }
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  onClose,
  onEditProfile,
  onEditProfileSave,
  onSubscription,
  onNotifications,
  onSupport,
  onAbout,
  onReport,
  onPrivacy,
  onTerms,
  onLogOut,
  isAuthenticated,
  onSignIn,
  onDeleteAccount,
  user,
  getProfile,
  updateProfile,
  subscriptionTier,
  subscriptionIntroActive,
  subscriptionUsage,
  onSelectSubscriptionPlan,
  onSubscriptionUpdated,
  subscriptionEntryRequest,
}) => {
  const [currentScreen, setCurrentScreen] = useState<SettingsScreen>('main');
  const [slideAnim] = useState(new Animated.Value(0));
  const screenWidth = Dimensions.get('window').width;
  const completionPercentage = useUserStore((state) => state.getOnboardingCompletionPercentage());
  const updateOnboardingProgressStore = useUserStore((state) => state.updateOnboardingProgress);
  const resetOnboardingProgress = useUserStore((state) => state.resetOnboardingProgress);
  const requestOnboardingRestart = useAppFlowStore((state) => state.requestOnboardingRestart);
  const totalPreferenceSteps = preferenceSections.reduce((sum, section) => sum + section.items.length, 0);

  // Profile editing state
  const [loading, setLoading] = useState(false);
  const [profileData, setProfileData] = useState<ProfileData>({
    full_name: '',
    avatar_url: null,
  });
  const [originalData, setOriginalData] = useState<ProfileData>({
    full_name: '',
    avatar_url: null,
  });
  const [imagePickerLoading, setImagePickerLoading] = useState(false);
  const [preferencesLoading, setPreferencesLoading] = useState(false);
  const [activePreferenceStep, setActivePreferenceStep] = useState<PreferenceStepId | null>(null);
  const [savingPreferenceStep, setSavingPreferenceStep] = useState<PreferenceStepId | null>(null);
  const [preferenceDraft, setPreferenceDraft] = useState<PreferenceDraft>(emptyPreferenceDraft);
  const [savedPreferences, setSavedPreferences] = useState<PreferenceDraft>(emptyPreferenceDraft);
  const [preferenceStatus, setPreferenceStatus] = useState<Record<PreferenceStepId, boolean>>({
    gender: false,
    sizes: false,
    styles: false,
    budget: false,
    brands: false,
  });
  const [completedPreferences, setCompletedPreferences] = useState(0);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [pendingSubscriptionNav, setPendingSubscriptionNav] = useState(false);
  const subscriptionTriggerRef = useRef(subscriptionEntryRequest);
  const screenPositions: Record<SettingsScreen, number> = {
    main: 0,
    editProfile: 1,
    preferences: 2,
    subscription: 3,
    notifications: 4,
  };

  async function loadProfileData() {
    if (!getProfile) {
      console.log('❌ No getProfile function available');
      return;
    }

    console.log('🔄 Starting profile data load...');
    setLoading(true);
    try {
      const profile = await getProfile();
      console.log('📄 Profile data received:', profile);
      if (profile) {
        const data = {
          full_name: profile.full_name || '',
          avatar_url: profile.avatar_url || null,
        };
        console.log('✅ Setting profile data:', data);
        setProfileData(data);
        setOriginalData(data);
      }
    } catch (error) {
      console.error('❌ Error loading profile:', error);
      Alert.alert('Error', 'Failed to load profile data');
    } finally {
      setLoading(false);
    }
  }

  async function loadPreferencesSummary() {
    if (!getProfile) {
      return;
    }

    setPreferencesLoading(true);
    try {
      const profile = await getProfile();

      if (!profile) {
        resetOnboardingProgress();
        setSavedPreferences(emptyPreferenceDraft);
        setPreferenceStatus({
          gender: false,
          sizes: false,
          styles: false,
          budget: false,
          brands: false,
        });
        setCompletedPreferences(0);
        updateOnboardingProgressStore({
          gender: false,
          sizes: false,
          styles: false,
          budget: false,
          brands: false,
          welcome: false,
          completed: false,
        });
        return;
      }

      const stylePrefs = extractStylePreferences(profile);
      const sizes = extractClothingSizes(profile);
      const measurements = extractBodyMeasurements(profile);
      const brands = extractPreferredBrands(profile);
      const normalizedGender = normalizeProfileGender(profile.gender);

      const loadedPreferences: PreferenceDraft = {
        gender:
          normalizedGender === 'male' ||
          normalizedGender === 'female' ||
          normalizedGender === 'non-binary' ||
          normalizedGender === 'prefer-not-to-say'
            ? normalizedGender
            : '',
            sizes: {
              tops: sizes.tops ?? '',
              bottoms: sizes.bottoms ?? '',
              shoes: sizes.shoes ?? '',
              bottomSizeMode:
                sizes.bottomSizeMode === 'us' || sizes.bottomSizeMode === 'waist'
                  ? sizes.bottomSizeMode
                  : '',
              fitScale:
                sizes.fitScale === 'petite' ||
                sizes.fitScale === 'regular' ||
                sizes.fitScale === 'tall' ||
                sizes.fitScale === 'plus'
                  ? sizes.fitScale
                  : '',
              braBand: sizes.braBand ? String(sizes.braBand) : '',
              braCup: sizes.braCup ? String(sizes.braCup) : '',
            },
        measurements: {
          bust: measurements.bust ? String(measurements.bust) : '',
          waist: measurements.waist ? String(measurements.waist) : '',
          hips: measurements.hips ? String(measurements.hips) : '',
        },
        fitPreference:
          stylePrefs.fitPreference === 'tight' ||
          stylePrefs.fitPreference === 'regular' ||
          stylePrefs.fitPreference === 'relaxed' ||
          stylePrefs.fitPreference === 'oversized'
            ? stylePrefs.fitPreference
            : '',
        styles: Array.isArray(stylePrefs.styles) ? stylePrefs.styles : [],
        budgetRange: stylePrefs.budgetRange ?? '',
        brandsText: brands.join(', '),
      };
      setPreferenceDraft(loadedPreferences);
      setSavedPreferences(loadedPreferences);

      const status: Record<PreferenceStepId, boolean> = {
        gender: Boolean(profile.gender && profile.gender !== 'prefer-not-to-say'),
        sizes: Boolean(
          (sizes.tops || sizes.bottoms || sizes.shoes) &&
          stylePrefs.fitPreference
        ),
        styles: Array.isArray(stylePrefs.styles) && stylePrefs.styles.length > 0,
        budget: Boolean(stylePrefs.budgetRange),
        brands: brands.length > 0,
      };

      setPreferenceStatus(status);
      const completedCount = Object.values(status).filter(Boolean).length;
      setCompletedPreferences(completedCount);

      const completedFlag = hasCompletedOnboarding(profile);
      updateOnboardingProgressStore({
        ...status,
        welcome: completedFlag,
        completed: completedFlag,
      });
    } catch (error) {
      console.error('Error loading preferences summary:', error);
    } finally {
      setPreferencesLoading(false);
    }
  }

  const animateToScreen = useCallback((screen: SettingsScreen) => {
    const targetValue = screenPositions[screen];
    setCurrentScreen(screen);
    Animated.timing(slideAnim, {
      toValue: targetValue,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [slideAnim]);

  const handleEditProfilePress = () => {
    console.log('🔥 Edit profile pressed - animating to edit screen');
    console.log('📊 Current user:', user ? 'Available' : 'Not available');
    console.log('📊 getProfile function:', getProfile ? 'Available' : 'Not available');
    animateToScreen('editProfile');
    onEditProfile(); // Still call the original callback if needed
  };

  const handleBackToSettings = () => {
    animateToScreen('main');
  };

  const handlePreferencesPress = () => {
    setActivePreferenceStep(null);
    loadPreferencesSummary();
    animateToScreen('preferences');
  };

  const handleBackToEditProfile = () => {
    if (activePreferenceStep) {
      setActivePreferenceStep(null);
      return;
    }
    animateToScreen('editProfile');
  };

  const handleBackToMainFromSubscription = () => {
    setSubscriptionLoading(false);
    animateToScreen('main');
  };

  const handleNotificationsPress = () => {
    animateToScreen('notifications');
    onNotifications();
  };

  const handleBackToMainFromNotifications = () => {
    animateToScreen('main');
  };

  async function handleSubscriptionPress() {
    if (subscriptionLoading) {
      return;
    }

    try {
      setSubscriptionLoading(true);
      const result = await onSubscription();
      if (result !== false) {
        animateToScreen('subscription');
      }
    } catch (error) {
      console.error('Error opening subscription screen:', error);
    } finally {
      setSubscriptionLoading(false);
    }
  }

  // Reset to main screen when modal closes
  useEffect(() => {
    if (!visible) {
      setCurrentScreen('main');
      slideAnim.setValue(0);
      setSubscriptionLoading(false);
      setPendingSubscriptionNav(false);
    }
  }, [visible, slideAnim]);

  useEffect(() => {
    if (subscriptionEntryRequest === subscriptionTriggerRef.current) {
      return;
    }

    subscriptionTriggerRef.current = subscriptionEntryRequest;

    if (!visible) {
      setPendingSubscriptionNav(true);
      return;
    }

    void handleSubscriptionPress();
  }, [subscriptionEntryRequest, visible, subscriptionLoading, onSubscription, animateToScreen]);

  useEffect(() => {
    if (visible && pendingSubscriptionNav) {
      setPendingSubscriptionNav(false);
      void handleSubscriptionPress();
    }
  }, [visible, pendingSubscriptionNav, subscriptionLoading, onSubscription, animateToScreen]);

  // Load profile data when entering edit profile screen
  useEffect(() => {
    if (currentScreen === 'editProfile' && user && getProfile) {
      console.log('🔄 Loading profile data for edit screen...');
      void loadProfileData();
    }
  }, [currentScreen, user, getProfile]);

  useEffect(() => {
    if (currentScreen === 'preferences') {
      void loadPreferencesSummary();
    }
  }, [
    currentScreen,
    getProfile,
    resetOnboardingProgress,
    updateOnboardingProgressStore,
  ]);

  const handlePreferenceRowPress = (item: PreferenceSectionItem) => {
    setActivePreferenceStep(item.id);
  };

  const finishPreferenceSave = async () => {
    await discoverFeedService.invalidateCache();
    await useUserStore.getState().refreshProfile();
    await loadPreferencesSummary();
    setActivePreferenceStep(null);
    onEditProfileSave?.();
  };

  const savePreferencePayload = async (step: PreferenceStepId, payload: Record<string, any>) => {
    if (!updateProfile || savingPreferenceStep) {
      return;
    }

    setSavingPreferenceStep(step);
    try {
      const result = await updateProfile(payload);
      if (result?.error) {
        throw result.error;
      }

      await finishPreferenceSave();
    } catch (error) {
      console.error('Error saving preferences:', error);
      Alert.alert('Error', 'We could not save your preferences. Please try again.');
    } finally {
      setSavingPreferenceStep(null);
    }
  };

  const savePreferenceStep = async (step: PreferenceStepId) => {
    let payload: Record<string, any>;

    switch (step) {
      case 'gender':
        payload = { gender: preferenceDraft.gender || null };
        break;
      case 'sizes':
        payload = {
          clothingSizes: {
            tops: preferenceDraft.sizes.tops || null,
            bottoms: preferenceDraft.sizes.bottoms || null,
              shoes: preferenceDraft.sizes.shoes || null,
              bottomSizeMode: preferenceDraft.sizes.bottomSizeMode || null,
              fitScale: preferenceDraft.sizes.fitScale || null,
              braBand: preferenceDraft.sizes.braBand || null,
              braCup: preferenceDraft.sizes.braCup || null,
            },
          bodyMeasurements: {
            bust: preferenceDraft.measurements.bust || null,
            waist: preferenceDraft.measurements.waist || null,
            hips: preferenceDraft.measurements.hips || null,
          },
          stylePreferences: {
            fitPreference: preferenceDraft.fitPreference || null,
          },
        };
        break;
      case 'styles':
        payload = {
          stylePreferences: {
            styles: preferenceDraft.styles,
          },
        };
        break;
      case 'budget':
        payload = {
          stylePreferences: {
            budgetRange: preferenceDraft.budgetRange || null,
          },
        };
        break;
      case 'brands':
        payload = {
          preferredBrands: parseBrandsText(preferenceDraft.brandsText),
        };
        break;
      default:
        payload = {};
    }

    await savePreferencePayload(step, payload);
  };

  const handleResetPreferences = () => {
    Alert.alert(
      'Reset preferences',
      'This will clear your onboarding selections and reopen the questionnaire right away.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            try {
              if (updateProfile) {
                const result = await updateProfile({
                  gender: null,
                  stylePreferences: {
                    styles: [],
                    fitPreference: null,
                    budgetRange: null,
                  },
                  clothingSizes: {
                    tops: null,
                    bottoms: null,
                    shoes: null,
                    bottomSizeMode: null,
                    fitScale: null,
                    braBand: null,
                    braCup: null,
                  },
                  bodyMeasurements: {
                    bust: null,
                    waist: null,
                    hips: null,
                  },
                  preferredBrands: [],
                  onboardingCompleted: false,
                });

                if (result?.error) {
                  throw result.error;
                }
              }

              await AsyncStorage.removeItem('userPreferences');
              await AsyncStorage.setItem('hasCompletedOnboarding', 'false');
              await discoverFeedService.invalidateCache();
              await useUserStore.getState().refreshProfile();

              resetOnboardingProgress();
              updateOnboardingProgressStore({
                gender: false,
                sizes: false,
                styles: false,
                budget: false,
                brands: false,
                welcome: false,
                completed: false,
              });
              setPreferenceStatus({
                gender: false,
                sizes: false,
                styles: false,
                budget: false,
                brands: false,
              });
              setCompletedPreferences(0);
              onClose();
              requestOnboardingRestart();
            } catch (error) {
              console.error('Error resetting preferences:', error);
              Alert.alert('Error', 'We could not reset your preferences. Please try again.');
            }
          },
        },
      ]
    );
  };

  const clampedCompletion = Math.max(0, Math.min(100, completionPercentage));
  const completionSummary = `${completedPreferences} of ${totalPreferenceSteps} preferences set`;

  const handleImagePicker = async () => {
    Alert.alert(
      'Profile Picture',
      'Choose how you want to update your profile picture',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Take Photo', onPress: () => openImagePicker('camera') },
        { text: 'Choose from Library', onPress: () => openImagePicker('library') },
        ...(profileData.avatar_url ? [{
          text: 'Remove Photo',
          style: 'destructive' as const,
          onPress: () => setProfileData(prev => ({ ...prev, avatar_url: null }))
        }] : [])
      ]
    );
  };

  const openImagePicker = async (type: 'camera' | 'library') => {
    setImagePickerLoading(true);
    try {
      // Request permissions first
      if (type === 'camera') {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission Required', 'Camera permission is required to take photos.');
          return;
        }
      }

      let result;
      if (type === 'camera') {
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        });
      }

      console.log('Image picker result:', result);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const selectedImage = result.assets[0];
        console.log('Selected image URI:', selectedImage.uri);
        setProfileData(prev => ({
          ...prev,
          avatar_url: selectedImage.uri
        }));
      }
    } catch (error: any) {
      console.error('Error picking image:', error);
      Alert.alert('Error', 'Failed to pick image: ' + (error?.message || 'Unknown error'));
    } finally {
      setImagePickerLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!updateProfile) return;

    setLoading(true);
    try {
      const result = await updateProfile(profileData);
      if (result.error) {
        console.error('Error updating profile:', result.error);
        Alert.alert('Error', 'Failed to update profile');
      } else {
        Alert.alert('Success', 'Profile updated successfully');
        animateToScreen('main');
        if (onEditProfileSave) {
          onEditProfileSave();
        }
      }
    } catch (error) {
      console.error('Error updating profile:', error);
      Alert.alert('Error', 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  const mapDraftGenderToOnboarding = (): 'male' | 'female' | 'other' => {
    if (preferenceDraft.gender === 'male' || preferenceDraft.gender === 'female') {
      return preferenceDraft.gender;
    }

    return 'other';
  };

  const renderPreferenceSavingOverlay = (message = 'Saving preferences...') => (
    <View style={styles.preferenceSavingOverlay} pointerEvents="auto">
      <View style={styles.preferenceSavingCard}>
        <ActivityIndicator size="small" color={colors.primary} />
        <AppText style={styles.preferenceSavingText}>{message}</AppText>
      </View>
    </View>
  );

  const renderOnboardingPreferenceScreen = () => {
    if (!activePreferenceStep) {
      return null;
    }

    const saving = savingPreferenceStep === activePreferenceStep;
    const onboardingGender = mapDraftGenderToOnboarding();
    const closeEditor = () => setActivePreferenceStep(null);

    switch (activePreferenceStep) {
      case 'gender':
        return (
          <View style={styles.onboardingPreferenceSurface}>
            <GenderSelection
              initialValue={onboardingGender}
              submitLabel="Save"
              autoSubmitOnSelect={false}
              onGenderSelect={(gender) => {
                const nextGender: GenderDraft = gender === 'other' ? 'non-binary' : gender;
                setPreferenceDraft(prev => ({ ...prev, gender: nextGender }));
                void savePreferencePayload('gender', { gender: nextGender });
              }}
              onSkip={() => {
                setPreferenceDraft(prev => ({ ...prev, gender: 'prefer-not-to-say' }));
                void savePreferencePayload('gender', { gender: 'prefer-not-to-say' });
              }}
            />
            {saving ? renderPreferenceSavingOverlay() : null}
          </View>
        );
      case 'sizes':
        return (
          <View style={styles.onboardingPreferenceSurface}>
            <SizeSelection
              gender={onboardingGender}
              submitLabel="Save"
              initialValues={{
                tops: preferenceDraft.sizes.tops,
                bottoms: preferenceDraft.sizes.bottoms,
                shoes: preferenceDraft.sizes.shoes,
                fitPreference: preferenceDraft.fitPreference || undefined,
                bottomSizeMode: preferenceDraft.sizes.bottomSizeMode || undefined,
                fitScale: preferenceDraft.sizes.fitScale || undefined,
                braBand: preferenceDraft.sizes.braBand || undefined,
                braCup: preferenceDraft.sizes.braCup || undefined,
              }}
              onBack={closeEditor}
              onSkip={() => {
                setPreferenceDraft(prev => ({
                  ...prev,
                  sizes: {
                    tops: '',
                    bottoms: '',
                    shoes: '',
                    bottomSizeMode: '',
                    fitScale: '',
                    braBand: '',
                    braCup: '',
                  },
                  measurements: { bust: '', waist: '', hips: '' },
                  fitPreference: '',
                }));
                void savePreferencePayload('sizes', {
                  clothingSizes: {
                    tops: null,
                    bottoms: null,
                    shoes: null,
                    bottomSizeMode: null,
                    fitScale: null,
                    braBand: null,
                    braCup: null,
                  },
                  bodyMeasurements: { bust: null, waist: null, hips: null },
                  stylePreferences: { fitPreference: null },
                });
              }}
              onSubmit={(values) => {
                setPreferenceDraft(prev => ({
                  ...prev,
                  sizes: {
                    tops: values.tops,
                    bottoms: values.bottoms,
                    shoes: values.shoes,
                    bottomSizeMode: values.bottomSizeMode ?? '',
                    fitScale: values.fitScale ?? '',
                    braBand: values.braBand ?? '',
                    braCup: values.braCup ?? '',
                  },
                  measurements: {
                    bust: values.bust ?? '',
                    waist: values.waist ?? '',
                    hips: values.hips ?? '',
                  },
                  fitPreference: values.fitPreference,
                }));
                void savePreferencePayload('sizes', {
                  clothingSizes: {
                    tops: values.tops,
                    bottoms: values.bottoms,
                    shoes: values.shoes,
                    bottomSizeMode: values.bottomSizeMode ?? null,
                    fitScale: values.fitScale ?? null,
                    braBand: values.braBand ?? null,
                    braCup: values.braCup ?? null,
                  },
                  bodyMeasurements: {
                    bust: values.bust ?? null,
                    waist: values.waist ?? null,
                    hips: values.hips ?? null,
                  },
                  stylePreferences: {
                    fitPreference: values.fitPreference,
                  },
                });
              }}
            />
            {saving ? renderPreferenceSavingOverlay() : null}
          </View>
        );
      case 'styles':
        return (
          <View style={styles.onboardingPreferenceSurface}>
            <VisualJourney
              gender={onboardingGender}
              submitLabel="Save"
              initialSelectedStyles={preferenceDraft.styles}
              onBack={closeEditor}
              onSkip={() => {
                setPreferenceDraft(prev => ({ ...prev, styles: [] }));
                void savePreferencePayload('styles', { stylePreferences: { styles: [] } });
              }}
              onStylesSelect={(styles) => {
                setPreferenceDraft(prev => ({ ...prev, styles }));
                void savePreferencePayload('styles', { stylePreferences: { styles } });
              }}
            />
            {saving ? renderPreferenceSavingOverlay() : null}
          </View>
        );
      case 'brands':
        return (
          <View style={styles.onboardingPreferenceSurface}>
            <BrandSelection
              submitLabel="Save"
              initialSelectedBrands={parseBrandsText(preferenceDraft.brandsText)}
              onBack={closeEditor}
              onSkip={() => {
                setPreferenceDraft(prev => ({ ...prev, brandsText: '' }));
                void savePreferencePayload('brands', { preferredBrands: [] });
              }}
              onBrandsSelect={(brands) => {
                setPreferenceDraft(prev => ({ ...prev, brandsText: brands.join(', ') }));
                void savePreferencePayload('brands', { preferredBrands: brands });
              }}
            />
            {saving ? renderPreferenceSavingOverlay() : null}
          </View>
        );
      default:
        return null;
    }
  };

  const renderChoiceChip = (
    label: string,
    selected: boolean,
    onPress: () => void,
  ) => (
    <TouchableOpacity
      key={label}
      style={[styles.preferenceChip, selected && styles.preferenceChipSelected]}
      onPress={onPress}
      activeOpacity={0.82}
    >
      <AppText style={[
        styles.preferenceChipText,
        selected && styles.preferenceChipTextSelected,
      ]}>
        {label}
      </AppText>
    </TouchableOpacity>
  );

  const renderPreferenceEditor = () => {
    if (!activePreferenceStep) {
      return null;
    }

    const saving = savingPreferenceStep === activePreferenceStep;

    const renderEditorBody = () => {
      switch (activePreferenceStep) {
        case 'gender':
          return (
            <View style={styles.preferenceChipGrid}>
              {genderOptions.map((option) =>
                renderChoiceChip(
                  option.label,
                  preferenceDraft.gender === option.value,
                  () => setPreferenceDraft(prev => ({ ...prev, gender: option.value })),
                )
              )}
            </View>
          );
        case 'sizes':
          return (
            <>
              <AppText style={styles.editorFieldLabel}>Top size</AppText>
              <View style={styles.preferenceChipGrid}>
                {topSizeOptions.map((size) =>
                  renderChoiceChip(size, preferenceDraft.sizes.tops === size, () =>
                    setPreferenceDraft(prev => ({
                      ...prev,
                      sizes: { ...prev.sizes, tops: size },
                    }))
                  )
                )}
              </View>

              <AppText style={styles.editorFieldLabel}>Bottom size</AppText>
              <View style={styles.preferenceChipGrid}>
                {bottomSizeOptions.map((size) =>
                  renderChoiceChip(size, preferenceDraft.sizes.bottoms === size, () =>
                    setPreferenceDraft(prev => ({
                      ...prev,
                      sizes: { ...prev.sizes, bottoms: size },
                    }))
                  )
                )}
              </View>

              <AppText style={styles.editorFieldLabel}>Shoe size</AppText>
              <View style={styles.preferenceChipGrid}>
                {shoeSizeOptions.map((size) =>
                  renderChoiceChip(size, preferenceDraft.sizes.shoes === size, () =>
                    setPreferenceDraft(prev => ({
                      ...prev,
                      sizes: { ...prev.sizes, shoes: size },
                    }))
                  )
                )}
              </View>

              <AppText style={styles.editorFieldLabel}>Fit preference</AppText>
              <View style={styles.preferenceChipGrid}>
                {fitOptions.map((option) =>
                  renderChoiceChip(option.label, preferenceDraft.fitPreference === option.value, () =>
                    setPreferenceDraft(prev => ({ ...prev, fitPreference: option.value }))
                  )
                )}
              </View>

              <AppText style={styles.editorFieldLabel}>Optional measurements</AppText>
              <View style={styles.measurementRow}>
                {(['bust', 'waist', 'hips'] as const).map((key) => (
                  <TextInput
                    key={key}
                    style={[styles.textInput, styles.measurementInput]}
                    value={preferenceDraft.measurements[key]}
                    onChangeText={(text) =>
                      setPreferenceDraft(prev => ({
                        ...prev,
                        measurements: { ...prev.measurements, [key]: text },
                      }))
                    }
                    placeholder={key[0].toUpperCase() + key.slice(1)}
                    placeholderTextColor={colors.text.tertiary}
                    keyboardType="numeric"
                  />
                ))}
              </View>
            </>
          );
        case 'styles':
          return (
            <View style={styles.preferenceChipGrid}>
              {styleOptions.map((option) =>
                renderChoiceChip(
                  option.label,
                  preferenceDraft.styles.includes(option.id),
                  () => setPreferenceDraft(prev => ({
                    ...prev,
                    styles: prev.styles.includes(option.id)
                      ? prev.styles.filter((id) => id !== option.id)
                      : [...prev.styles, option.id],
                  })),
                )
              )}
            </View>
          );
        case 'budget':
          return (
            <View style={styles.preferenceChipGrid}>
              {budgetOptions.map((option) =>
                renderChoiceChip(option, preferenceDraft.budgetRange === option, () =>
                  setPreferenceDraft(prev => ({ ...prev, budgetRange: option }))
                )
              )}
            </View>
          );
        case 'brands':
          return (
            <View style={styles.inputSection}>
              <AppText style={styles.inputLabel}>Preferred brands</AppText>
              <TextInput
                style={[styles.textInput, styles.brandTextInput]}
                value={preferenceDraft.brandsText}
                onChangeText={(text) => setPreferenceDraft(prev => ({ ...prev, brandsText: text }))}
                placeholder="Nike, Zara, Uniqlo"
                placeholderTextColor={colors.text.tertiary}
                multiline
              />
            </View>
          );
        default:
          return null;
      }
    };

    const activeItem = preferenceSections
      .flatMap(section => section.items)
      .find(item => item.id === activePreferenceStep);

    return (
      <View style={styles.preferenceEditorCard}>
        <AppText style={styles.preferenceEditorTitle}>{activeItem?.title}</AppText>
        <AppText style={styles.preferenceEditorSubtitle}>{activeItem?.description}</AppText>
        {renderEditorBody()}
        <View style={styles.preferenceEditorActions}>
          <TouchableOpacity
            style={styles.preferenceCancelButton}
            onPress={() => setActivePreferenceStep(null)}
            activeOpacity={0.8}
            disabled={saving}
          >
            <AppText style={styles.preferenceCancelText}>Cancel</AppText>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.preferenceSaveButton, saving && styles.preferenceSaveButtonDisabled]}
            onPress={() => void savePreferenceStep(activePreferenceStep)}
            activeOpacity={0.82}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color={colors.background.main} />
            ) : (
              <AppText style={styles.preferenceSaveText}>Save</AppText>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const hasChanges = JSON.stringify(profileData) !== JSON.stringify(originalData);

  const handleClose = () => {
    console.log('🔙 Settings Modal: Back button pressed');
    if (onClose) {
      onClose();
    } else {
      console.warn('⚠️ Settings Modal: onClose function not provided');
    }
  };

  // Swipe back mirrors each page's back button: sub-pages step back, the main page closes.
  const swipeBackActions: Record<SettingsScreen, () => void> = {
    main: handleClose,
    editProfile: handleBackToSettings,
    preferences: handleBackToEditProfile,
    subscription: handleBackToMainFromSubscription,
    notifications: handleBackToMainFromNotifications,
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent={false}
      onRequestClose={handleClose}
    >
      {/* Off on the onboarding preference steps (brand swipe deck etc.), like onboarding itself. */}
      <EdgeSwipeBack
        enabled={!(currentScreen === 'preferences' && activePreferenceStep)}
        onBack={swipeBackActions[currentScreen]}
        animateOut={currentScreen === 'main'}
      >
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.background.main} translucent={false} />
        
        <View style={styles.screenContainer}>
          {/* Settings Main Screen */}
          <Animated.View
            style={[
              styles.screen,
              {
                transform: [{
                  translateX: slideAnim.interpolate({
                    inputRange: [0, 1, 2, 3, 4],
                    outputRange: [0, -screenWidth, -screenWidth * 2, -screenWidth * 3, -screenWidth * 4],
                  })
                }]
              }
            ]}
          >
            {/* Settings Header */}
            <View style={styles.header}>
              <TouchableOpacity
                style={styles.backButton}
                onPress={handleClose}
                activeOpacity={0.7}
                hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
              >
                <ChevronLeft size={28} color={colors.text.primary} strokeWidth={2} />
              </TouchableOpacity>

              <View style={styles.headerCenter}>
                <Heading level={4} style={styles.headerTitle}>
                  Settings
                </Heading>
              </View>

              <View style={styles.headerRight} />
            </View>

            <ScrollView style={styles.contentView} showsVerticalScrollIndicator={false}>
              {/* Account Section */}
              <Section title="Account">
                {isAuthenticated && <SignedInAccountRow user={user} />}
                <SettingItem
                  icon={<User size={20} color={colors.text.secondary} />}
                  title="Edit profile"
                  onPress={() => {
                    console.log('🔥 Edit profile button pressed in SettingsModal');
                    handleEditProfilePress();
                  }}
                />
                <SettingItem
                  icon={<CreditCard size={20} color={colors.text.secondary} />}
                  title="My subscription"
                  onPress={handleSubscriptionPress}
                />
                <SettingItem
                  icon={<Bell size={20} color={colors.text.secondary} />}
                  title="Notifications"
                  onPress={handleNotificationsPress}
                  isLast
                />
              </Section>

              {/* Get Help Section */}
              <Section title="Get Help">
                <SettingItem
                  icon={<HelpCircle size={20} color={colors.text.secondary} />}
                  title="Support"
                  onPress={onSupport}
                />
                <SettingItem
                  icon={<Info size={20} color={colors.text.secondary} />}
                  title="About"
                  onPress={onAbout}
                />
                <SettingItem
                  icon={<Flag size={20} color={colors.text.secondary} />}
                  title="Report a problem"
                  onPress={onReport}
                  isLast
                />
              </Section>

              {/* Legal Section */}
              <Section title="Legal">
                <SettingItem
                  icon={<Shield size={20} color={colors.text.secondary} />}
                  title="Privacy policy"
                  onPress={onPrivacy}
                />
                <SettingItem
                  icon={<FileText size={20} color={colors.text.secondary} />}
                  title="Terms of use"
                  onPress={onTerms}
                  isLast
                />
              </Section>

              {/* Authentication Section */}
              <Section>
                {isAuthenticated ? (
                  <SettingItem
                    icon={<LogOut size={20} color={colors.error} />}
                    title="Log out"
                    onPress={onLogOut}
                    textColor={colors.error}
                    showChevron={false}
                    isLast
                  />
                ) : (
                  <SettingItem
                    icon={<LogOut size={20} color={colors.primary} />}
                    title="Sign in"
                    onPress={onSignIn || (() => {})}
                    textColor={colors.primary}
                    showChevron={false}
                    isLast
                  />
                )}
              </Section>

              {/* Danger Zone - Account Deletion (App Store Requirement 5.1.1) */}
              {isAuthenticated && (
                <Section title="Danger Zone" isLast>
                  <SettingItem
                    icon={<Trash2 size={20} color={colors.error} />}
                    title="Delete Account"
                    onPress={onDeleteAccount || (() => {})}
                    textColor={colors.error}
                    showChevron={false}
                    isLast
                  />
                </Section>
              )}
            </ScrollView>
          </Animated.View>

          {/* Edit Profile Screen - Always rendered for animation */}
          <Animated.View
            style={[
              styles.screen,
              styles.editProfileScreen,
              {
                transform: [{
                  translateX: slideAnim.interpolate({
                    inputRange: [0, 1, 2, 3, 4],
                    outputRange: [screenWidth, 0, -screenWidth, -screenWidth * 2, -screenWidth * 3], // Slide edit screen between screens
                  })
                }]
              }
            ]}
          >
            <View style={styles.editHeader}>
              <TouchableOpacity
                style={styles.backButton}
                onPress={handleBackToSettings}
                activeOpacity={0.7}
              >
                <ChevronLeft size={28} color={colors.text.primary} strokeWidth={2} />
              </TouchableOpacity>

              <View style={styles.headerCenter}>
                <Heading level={4} style={styles.headerTitle}>
                  Edit Profile
                </Heading>
              </View>

              <View style={styles.headerRight} />
            </View>

            <ScrollView style={styles.editContent} showsVerticalScrollIndicator={false}>
              {loading ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <AppText style={styles.loadingText}>Loading profile...</AppText>
                </View>
              ) : (
                <View style={styles.editForm}>
                  {/* Profile Picture */}
                  <View style={styles.profilePictureSection}>
                    <TouchableOpacity
                      style={styles.profilePictureContainer}
                      onPress={handleImagePicker}
                      disabled={imagePickerLoading}
                    >
                      {profileData.avatar_url ? (
                        <Image
                          source={{ uri: profileData.avatar_url }}
                          style={styles.profilePicture}
                        />
                      ) : (
                        <View style={styles.profilePicturePlaceholder}>
                          <User size={40} color={colors.text.tertiary} />
                        </View>
                      )}

                      <View style={styles.cameraIconContainer}>
                        {imagePickerLoading ? (
                          <ActivityIndicator size="small" color={colors.background.main} />
                        ) : (
                          <Camera size={16} color={colors.background.main} />
                        )}
                      </View>
                    </TouchableOpacity>

                    <AppText style={styles.profilePictureText}>
                      Tap to change profile picture
                    </AppText>
                  </View>

                  {/* Name */}
                  <View style={styles.inputSection}>
                    <AppText style={styles.inputLabel}>Name</AppText>
                    <TextInput
                      style={styles.textInput}
                      value={profileData.full_name || ''}
                      onChangeText={(text) => setProfileData(prev => ({ ...prev, full_name: text }))}
                      placeholder="Enter your name"
                      placeholderTextColor={colors.text.tertiary}
                    />
                  </View>

                  {/* Preferences Shortcut */}
                  <View style={styles.preferencesSection}>
                    <TouchableOpacity
                      style={styles.preferenceButton}
                      activeOpacity={0.8}
                      onPress={handlePreferencesPress}
                    >
                      <View style={styles.preferenceButtonLeft}>
                        <AppText style={styles.preferenceButtonText}>Style & Preferences</AppText>
                        <AppText style={styles.preferenceButtonSubtext}>
                          {completionPercentage}% complete
                        </AppText>
                      </View>
                      <ChevronLeft
                        size={16}
                        color={colors.text.tertiary}
                        style={styles.chevronRight}
                      />
                    </TouchableOpacity>
                  </View>

                  {/* Save Button */}
                  <View style={styles.buttonContainer}>
                    <Button
                      title={loading ? 'Saving...' : 'Save Changes'}
                      onPress={handleSaveProfile}
                      disabled={loading || !hasChanges}
                      style={styles.saveButton}
                    />
                  </View>
                </View>
              )}
            </ScrollView>
          </Animated.View>

          <Animated.View
            style={[
              styles.screen,
              styles.preferencesScreen,
              {
                transform: [{
                  translateX: slideAnim.interpolate({
                    inputRange: [0, 1, 2, 3, 4],
                    outputRange: [screenWidth * 2, screenWidth, 0, -screenWidth, -screenWidth * 2],
                  })
                }],
              },
            ]}
          >
            {activePreferenceStep && activePreferenceStep !== 'budget' ? (
              renderOnboardingPreferenceScreen()
            ) : (
              <>
                <View style={styles.editHeader}>
                  <TouchableOpacity
                    style={styles.backButton}
                    onPress={handleBackToEditProfile}
                    activeOpacity={0.7}
                  >
                    <ChevronLeft size={28} color={colors.text.primary} strokeWidth={2} />
                  </TouchableOpacity>

                  <View style={styles.headerCenter}>
                    <Heading level={4} style={styles.headerTitle}>
                      Style & Preferences
                    </Heading>
                  </View>

                  <View style={styles.headerRight} />
                </View>

                <ScrollView style={styles.preferencesScroll} showsVerticalScrollIndicator={false}>
                  {preferencesLoading ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <AppText style={styles.loadingText}>Checking preferences...</AppText>
                </View>
                  ) : (
                <View style={styles.preferencesContent}>
                  {activePreferenceStep ? (
                    renderPreferenceEditor()
                  ) : (
                    <>
                      <View style={styles.preferencesCard}>
                        <AppText style={styles.preferencesCardTitle}>Onboarding progress</AppText>
                        <AppText style={styles.preferencesCardSubtitle}>{completionSummary}</AppText>
                        <View style={styles.preferencesProgressBar}>
                          <View style={[styles.preferencesProgressFill, { width: `${clampedCompletion}%` }]} />
                        </View>
                        <AppText style={styles.preferencesCardPercentage}>{clampedCompletion}% complete</AppText>
                      </View>

                      {preferenceSections.map((section) => (
                        <View key={section.title} style={styles.preferenceCategory}>
                          <AppText style={styles.preferenceCategoryTitle}>{section.title}</AppText>
                          <View style={styles.preferenceList}>
                            {section.items.map((item) => {
                              const isComplete = preferenceStatus[item.id];
                              const savedSummary = isComplete
                                ? formatPreferenceSummary(item.id, savedPreferences)
                                : '';
                              return (
                                <TouchableOpacity
                                  key={item.id}
                                  style={styles.preferenceRow}
                                  onPress={() => handlePreferenceRowPress(item)}
                                  activeOpacity={0.8}
                                >
                                  <View style={styles.preferenceRowLeft}>
                                    <View style={styles.preferenceStatusIcon}>
                                      {isComplete ? (
                                        <CheckCircle size={20} color={colors.success} />
                                      ) : (
                                        <Circle size={20} color={colors.text.tertiary} />
                                      )}
                                    </View>
                                    <View style={styles.preferenceTextWrap}>
                                      <AppText style={styles.preferenceRowTitle}>{item.title}</AppText>
                                      <AppText
                                        style={styles.preferenceRowSubtitle}
                                        numberOfLines={2}
                                      >
                                        {isComplete ? savedSummary || 'Tap to edit' : item.description}
                                      </AppText>
                                    </View>
                                  </View>
                                  <ChevronLeft
                                    size={16}
                                    color={colors.text.tertiary}
                                    style={styles.chevronRight}
                                  />
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      ))}

                      <TouchableOpacity
                        style={styles.resetButton}
                        onPress={handleResetPreferences}
                        activeOpacity={0.8}
                      >
                        <View style={styles.resetIcon}>
                          <RotateCcw size={18} color={colors.error} />
                        </View>
                        <AppText style={styles.resetButtonText}>Reset all preferences</AppText>
                      </TouchableOpacity>
                    </>
                  )}
                </View>
                  )}
                </ScrollView>
              </>
            )}
          </Animated.View>

          <Animated.View
            style={[
              styles.screen,
              styles.subscriptionScreen,
              {
                transform: [{
                  translateX: slideAnim.interpolate({
                    inputRange: [0, 1, 2, 3, 4],
                    outputRange: [screenWidth * 3, screenWidth * 2, screenWidth, 0, -screenWidth],
                  })
                }],
              },
            ]}
          >
            <View style={styles.editHeader}>
              <TouchableOpacity
                style={styles.backButton}
                onPress={handleBackToMainFromSubscription}
                activeOpacity={0.7}
              >
                <ChevronLeft size={28} color={colors.text.primary} strokeWidth={2} />
              </TouchableOpacity>

              <View style={styles.headerCenter} />

              <View style={styles.headerRight} />
            </View>

            {subscriptionLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.primary} />
                <AppText style={styles.loadingText}>Loading plans…</AppText>
              </View>
            ) : (
              <SubscriptionPlansContent
                variant="embedded"
                currentTier={subscriptionTier}
                introPeriodActive={subscriptionIntroActive}
                usage={subscriptionUsage}
                onSelectPlan={onSelectSubscriptionPlan}
                onSubscriptionUpdated={onSubscriptionUpdated}
                onDismiss={handleBackToMainFromSubscription}
              />
            )}
          </Animated.View>

          <Animated.View
            style={[
              styles.screen,
              {
                transform: [{
                  translateX: slideAnim.interpolate({
                    inputRange: [0, 1, 2, 3, 4],
                    outputRange: [screenWidth * 4, screenWidth * 3, screenWidth * 2, screenWidth, 0],
                  })
                }],
              },
            ]}
          >
            <View style={styles.header}>
              <TouchableOpacity
                style={styles.backButton}
                onPress={handleBackToMainFromNotifications}
                activeOpacity={0.7}
                hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
              >
                <ChevronLeft size={28} color={colors.text.primary} strokeWidth={2} />
              </TouchableOpacity>

              <View style={styles.headerCenter}>
                <Heading level={4} style={styles.headerTitle}>
                  Notifications
                </Heading>
              </View>

              <View style={styles.headerRight} />
            </View>

            <ScrollView style={styles.contentView} showsVerticalScrollIndicator={false}>
              <NotificationSettingsContent userId={user?.id ?? null} />
            </ScrollView>
          </Animated.View>
        </View>
      </View>
      </EdgeSwipeBack>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingTop: 60, // Fixed top padding to account for status bar
    backgroundColor: colors.background.main,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.light,
    minHeight: 100,
  },
  backButton: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 24,
    backgroundColor: 'transparent',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 16,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
  },
  headerRight: {
    width: 44,
    height: 44,
  },
  contentView: {
    flex: 1,
    paddingVertical: 12,
  },
  section: {
    marginBottom: 20,
  },
  lastSection: {
    marginBottom: 8,
  },
  sectionHeader: {
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
    letterSpacing: 0.4,
  },
  sectionContent: {
    backgroundColor: colors.background.card,
    marginHorizontal: 16,
    borderRadius: 12,
    overflow: 'hidden',
  },
  settingItem: {
    backgroundColor: colors.background.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.light,
  },
  lastSettingItem: {
    borderBottomWidth: 0,
  },
  settingItemContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 48,
  },
  settingItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconContainer: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  settingItemText: {
    fontSize: 16,
    fontWeight: '400',
    flex: 1,
  },
  accountIdentityText: {
    flex: 1,
  },
  accountIdentityLabel: {
    color: colors.text.secondary,
    marginBottom: 2,
  },
  accountIdentityEmail: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.text.primary,
  },
  chevronContainer: {
    marginLeft: 8,
  },
  chevronRight: {
    transform: [{ rotate: '180deg' }],
  },
  screenContainer: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  screen: {
    flex: 1,
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.background.main,
    width: '100%',
  },
  editProfileScreen: {
    // Remove left positioning - will be handled by transform
  },
  editHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingTop: 60, // Fixed top padding to account for status bar
    backgroundColor: colors.background.main,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.light,
    minHeight: 100,
  },
  editContent: {
    flex: 1,
    paddingVertical: 20,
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
  editForm: {
    paddingHorizontal: 20,
  },
  profilePictureSection: {
    alignItems: 'center',
    marginBottom: 32,
  },
  profilePictureContainer: {
    position: 'relative',
    marginBottom: 12,
  },
  profilePicture: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.background.card,
  },
  profilePicturePlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.background.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.border.light,
    borderStyle: 'dashed',
  },
  cameraIconContainer: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.background.main,
  },
  profilePictureText: {
    color: colors.text.secondary,
    fontSize: 14,
  },
  inputSection: {
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 8,
  },
  textInput: {
    backgroundColor: colors.background.card,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text.primary,
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  buttonContainer: {
    marginTop: 20,
  },
  saveButton: {
    marginTop: 8,
  },
  preferencesSection: {
    marginBottom: 24,
  },
  preferenceButton: {
    backgroundColor: colors.background.card,
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  preferenceButtonLeft: {
    flex: 1,
  },
  preferenceButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
  },
  preferenceButtonSubtext: {
    marginTop: 4,
    fontSize: 14,
    color: colors.text.secondary,
  },
  preferencesScreen: {
    // Additional styling handled by animated transforms
  },
  onboardingPreferenceSurface: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  preferenceSavingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.42)',
  },
  preferenceSavingCard: {
    minWidth: 180,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 16,
    backgroundColor: colors.background.card,
    borderWidth: 1,
    borderColor: colors.border.light,
    alignItems: 'center',
    gap: 10,
  },
  preferenceSavingText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  subscriptionScreen: {
    // Additional styling handled by animated transforms
  },
  preferencesScroll: {
    flex: 1,
    paddingVertical: 24,
  },
  preferencesContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  preferencesCard: {
    backgroundColor: colors.background.card,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border.light,
    marginBottom: 24,
  },
  preferencesCardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.secondary,
    marginBottom: 4,
  },
  preferencesCardSubtitle: {
    fontSize: 16,
    color: colors.text.primary,
    marginBottom: 16,
  },
  preferencesProgressBar: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.border.light,
    overflow: 'hidden',
    marginBottom: 12,
  },
  preferencesProgressFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  preferencesCardPercentage: {
    fontSize: 14,
    color: colors.text.secondary,
  },
  preferenceCategory: {
    backgroundColor: colors.background.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border.light,
    overflow: 'hidden',
    marginBottom: 20,
  },
  preferenceCategoryTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
    letterSpacing: 0.4,
  },
  preferenceList: {
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  preferenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderColor: colors.border.light,
  },
  preferenceRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  preferenceTextWrap: {
    flex: 1,
  },
  preferenceRowTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
  },
  preferenceRowSubtitle: {
    fontSize: 13,
    color: colors.text.secondary,
    marginTop: 4,
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.error,
    backgroundColor: 'rgba(255, 59, 48, 0.05)',
  },
  resetButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.error,
  },
  preferenceStatusIcon: {
    marginRight: 12,
  },
  resetIcon: {
    marginRight: 8,
  },
  preferenceEditorCard: {
    backgroundColor: colors.background.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border.light,
    padding: 18,
  },
  preferenceEditorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text.primary,
  },
  preferenceEditorSubtitle: {
    marginTop: 6,
    marginBottom: 18,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.secondary,
  },
  preferenceChipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 18,
  },
  preferenceChip: {
    minHeight: 42,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  preferenceChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  preferenceChipText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
  },
  preferenceChipTextSelected: {
    color: colors.background.main,
  },
  editorFieldLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 10,
  },
  measurementRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  measurementInput: {
    flex: 1,
    fontSize: 14,
    paddingHorizontal: 10,
  },
  brandTextInput: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  preferenceEditorActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  preferenceCancelButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  preferenceCancelText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text.primary,
  },
  preferenceSaveButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  preferenceSaveButtonDisabled: {
    opacity: 0.65,
  },
  preferenceSaveText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.background.main,
  },
});
