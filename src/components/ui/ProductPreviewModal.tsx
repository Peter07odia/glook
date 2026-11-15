import React, { useState, useEffect, useReducer, useRef } from 'react';
import { WARDROBE_SHADES, wardrobeShade, isLightShade } from '../../constants/wardrobeColorPalette';
import { wardrobeSaveItemFrom } from '../../services/wardrobeSavePayload';
import { haptics } from '../../lib/haptics';
import { useNavigation } from '@react-navigation/native';
import HotspotImageView from './HotspotImageView';
import VisualResultCard from './VisualResultCard';
import ShoppingProductPreview from './ShoppingProductPreview';
import { hotspotService, type Hotspot, type HotspotDetectionSource } from '../../services/hotspotService';
import { getHotspotCapabilities } from '../../services/hotspotCapabilities';
import {
  buildFullImagePreparationRequest,
  buildHotspotPreparationRequest,
  type GarmentPreparationRequest,
} from '../../services/garmentPreparationModel';
import { googleCustomSearchService, type SearchResult } from '../../services/search';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { extractBrandFromText } from '../../services/brandExtraction';
import {
  buildSimilarResultRows,
  getInspectorPresentation,
  initialInspectorState,
  inspectorReducer,
  selectHotspotDetectionSource,
  selectInitialHotspot,
} from './inspectorState';
import {
  View,
  Modal,
  ScrollView,
  TouchableOpacity,
  Image,
  Dimensions,
  StyleSheet,
  Share,
  Linking,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  TextInput,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import {
  X,
  Heart,
  Share2,
  ExternalLink,
  ShoppingBag,
  Eye,
  Star,
  Plus,
  Bookmark,
  Camera,
  Search,
  Sparkles,
  ArrowLeft,
  Maximize2,
  ChevronLeft,
  Pencil,
  Check,
} from 'lucide-react-native';

import { Heading, AppText } from './Typography';
import { colors } from '../../constants/colors';
import { smartUrlService } from '../../services/smartUrlService';
import ZoomableImage from './ZoomableImage';
import EdgeSwipeBack from '../navigation/EdgeSwipeBack';
import { wardrobePalette } from '../../constants/wardrobePalette';
import { WardrobeDetailDrawer } from '../wardrobe/WardrobeDetailDrawer';
import {
  areWardrobeAttributesEqual,
  changedStylistOverrides,
  isWardrobeDetailsDirty,
  normalizeWardrobeDetails,
  STYLIST_GENDER_LABELS,
  STYLIST_LEVEL_LABELS,
  type StylistLevel,
  suggestBrands,
  toggleWardrobeAttribute,
  WARDROBE_ATTRIBUTE_OPTIONS,
  type WardrobeAttributeKey,
  type WardrobeAttributes,
  WARDROBE_ITEM_BRAND_MAX_LENGTH,
  WARDROBE_ITEM_NAME_MAX_LENGTH,
  type WardrobeDetailsUpdate,
  type WardrobeStylistOverrides,
} from '../../features/wardrobe/wardrobeItemDetails';
import { WARDROBE_CATEGORY_OPTIONS } from '../../constants/wardrobeCategories';
import type { CategoryType } from '../../services/itemCategorizationService';

const { width, height } = Dimensions.get('window');

const COLOR_CHIP_SWATCHES: Record<string, { fill: string; ink: string; border?: string }> = {
  black: { fill: '#111111', ink: '#FFFFFF' },
  white: { fill: '#FFFFFF', ink: '#111111', border: '#A9ADB4' },
  grey: { fill: '#6B7078', ink: '#FFFFFF' },
  beige: { fill: '#D9C5A6', ink: '#111111' },
  brown: { fill: '#79553D', ink: '#FFFFFF' },
  blue: { fill: '#2563EB', ink: '#FFFFFF' },
  green: { fill: '#287447', ink: '#FFFFFF' },
  red: { fill: '#B83232', ink: '#FFFFFF' },
  pink: { fill: '#F1B7CA', ink: '#111111' },
  yellow: { fill: '#F6D873', ink: '#111111' },
  orange: { fill: '#F0A260', ink: '#111111' },
  purple: { fill: '#75509B', ink: '#FFFFFF' },
  metallic: { fill: '#C5C7CC', ink: '#111111' },
};

const ATTRIBUTE_SECTIONS: Array<{ key: WardrobeAttributeKey; label: string; accessibilityName: string }> = [
  { key: 'colors', label: 'COLOR', accessibilityName: 'Color' },
  { key: 'seasons', label: 'SEASON', accessibilityName: 'Season' },
  { key: 'occasions', label: 'OCCASION', accessibilityName: 'Occasion' },
];

const STYLIST_LEVEL_SECTIONS: Array<{ key: 'formality' | 'warmth'; label: string; accessibilityName: string }> = [
  { key: 'formality', label: 'DRESSINESS', accessibilityName: 'Dressiness' },
  { key: 'warmth', label: 'WARMTH', accessibilityName: 'Warmth' },
];

interface ProductPreviewModalProps {
  visible: boolean;
  onClose: () => void;
  product: {
    id: string;
    title: string;
    brand?: string;
    price?: string;
    currency?: string;
    catalog?: Partial<NonNullable<SearchResult['catalog']>>;
    originalPrice?: string;
    image?: string;
    hotspotImage?: string;
    hotspotSource?: HotspotDetectionSource;
    originalImageUrl?: string;
    description?: string;
    url?: string;
    source?: string;
    rating?: number;
    reviewCount?: number;
    discount?: number;
    fashionRelevance?: number;
    qualityScore?: number;
    aiFiltered?: boolean;
    category?: string; // NEW: For building similar search terms
    categoryType?: CategoryType | null; // Wardrobe items: the stored category the edit form starts from
    attributes?: WardrobeAttributes; // Wardrobe items: colour/season/occasion tags the edit form starts from
    stylist?: WardrobeStylistOverrides; // Wardrobe items: resolved dressiness/warmth/gender the edit form starts from
    // Enriched data fields
    enriched?: boolean;
    enrichedData?: {
      images: string[];
      variants?: Array<{
        id?: string;
        name: string;
        price?: string;
        image?: string;
        attributes: Record<string, string>;
        availability?: string;
      }>;
      features?: string[];
      specifications?: Record<string, string>;
      availability?: string;
      sizes?: string[];
      colors?: string[];
    };
    scrapingStatus?: 'pending' | 'success' | 'failed' | 'skipped';
  };
  isSaved?: boolean;
  onSave?: () => void;
  onTryOn?: () => void;
  onAddToWardrobe?: () => void;
  onShare?: () => void;
  onSelectSimilar?: (product: SearchResult) => void;
  onViewMoreLikeThis?: (searchTerm: string) => void; // NEW: Trigger similar item search
  hideBuyNowButton?: boolean;
  hideAddToWardrobeButton?: boolean;
  hidePrice?: boolean;
  enableHotspotInspection?: boolean;
  onUpdateDetails?: (changes: WardrobeDetailsUpdate) => Promise<void>;
  // Brand names offered while typing in the wardrobe edit form.
  brandSuggestions?: string[];
}

export default function ProductPreviewModal({
  visible,
  onClose,
  product,
  isSaved = false,
  onSave,
  onTryOn,
  onAddToWardrobe,
  onShare,
  onViewMoreLikeThis,
  onSelectSimilar,
  hideBuyNowButton = false,
  hideAddToWardrobeButton = false,
  hidePrice = false,
  enableHotspotInspection = false,
  onUpdateDetails,
  brandSuggestions = [],
}: ProductPreviewModalProps) {
  const navigation = useNavigation();
  const safeAreaInsets = useSafeAreaInsets();
  const [imageError, setImageError] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [variantSizes, setVariantSizes] = useState<{[variantId: string]: number}>({});
  const [isZoomed, setIsZoomed] = useState(false);
  const [inspector, dispatchInspector] = useReducer(inspectorReducer, initialInspectorState);
  const [itemAction, setItemAction] = useState<'tryon' | 'wardrobe' | null>(null);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [expandedDetail, setExpandedDetail] = useState<string | null>(null);
  const contentRef = useRef<ScrollView>(null);
  const [detailsDraft, setDetailsDraft] = useState<WardrobeDetailsUpdate>({
    title: product.title,
    brand: product.brand && product.brand !== 'Unknown Brand' ? product.brand : null,
    category: product.categoryType ?? null,
    attributes: product.attributes,
    stylist: product.stylist,
  });
  const [isBrandFocused, setIsBrandFocused] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [savedSimilarIds, setSavedSimilarIds] = useState<Set<string>>(() => new Set());

  // Hotspot state — modal owns the entire dot interaction. Fetched lazily
  // when the modal opens; hidden when the user is zoomed in so dot
  // positions don't drift with the ZoomableImage's pan/scale transform.
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const selectedHotspot = inspector.hotspot;
  const images = product.enrichedData?.images || (product.image ? [product.image] : []);
  const currentImage = images[selectedImageIndex] || product.image;
  useEffect(() => { setImageError(false); }, [currentImage]);
  const hotspotDetectionSource = selectedImageIndex === 0
    ? selectHotspotDetectionSource(currentImage, product.hotspotSource)
    : selectHotspotDetectionSource(currentImage);
  // Lifestyle items (Discover feed, google_images source) arrive without
  // price or brand and with a page URL instead of a product URL. We hide
  // price/brand chips and the "Open product page" CTA in that case so the
  // modal doesn't render misleading empty rows. Hotspot inspection (which
  // is the whole point of opening this modal from Discover) is unaffected.
  const isLifestyleItem = product.source === 'google_images' || (!product.price && !product.brand);
  const canEditDetails = product.source === 'wardrobe' && Boolean(onUpdateDetails);
  const originalDetails: WardrobeDetailsUpdate = {
    title: product.title,
    brand: product.brand && product.brand !== 'Unknown Brand' ? product.brand : null,
    category: product.categoryType ?? null,
    attributes: product.attributes,
    stylist: product.stylist,
  };
  const visibleBrandSuggestions = isEditingDetails && isBrandFocused
    ? suggestBrands(detailsDraft.brand || '', brandSuggestions)
    : [];
  const detailsDirty = isWardrobeDetailsDirty(originalDetails, detailsDraft);
  let detailsValidationError: string | null = null;
  try {
    normalizeWardrobeDetails(detailsDraft);
  } catch (error) {
    detailsValidationError = error instanceof Error ? error.message : 'Check the item details';
  }
  const canSaveDetails = detailsDirty && !detailsValidationError && !isSavingDetails;
  const inspectorPresentation = getInspectorPresentation({
    hasSelection: Boolean(selectedHotspot),
    expanded: inspector.mode === 'expanded',
  });

  useEffect(() => {
    if (!visible) {
      setSelectedImageIndex(0);
      setImageError(false);
      setIsZoomed(false);
      setHotspots([]);
      dispatchInspector({ type: 'clear' });
      setItemAction(null);
      setSavedSimilarIds(new Set());
      setIsEditingDetails(false);
      setDetailsError(null);
      setIsSavingDetails(false);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || isEditingDetails) return;
    setDetailsDraft(originalDetails);
  }, [visible, isEditingDetails, product.id, product.title, product.brand, product.categoryType, product.attributes, product.stylist]);

  useEffect(() => {
    setExpandedDetail(null);
    if (isEditingDetails) contentRef.current?.scrollTo({ y: 0, animated: false });
  }, [isEditingDetails, product.id]);

  const toggleDetail = (key: string) => {
    Keyboard.dismiss();
    setExpandedDetail(current => current === key ? null : key);
  };

  // Load hotspots for the currently-displayed image. Re-runs when the
  // user navigates between product images via the modal's arrows.
  useEffect(() => {
    if (!visible || !enableHotspotInspection) {
      setHotspots([]);
      dispatchInspector({ type: 'clear' });
      return;
    }
    if (!hotspotDetectionSource) {
      setHotspots([]);
      dispatchInspector({ type: 'clear' });
      return;
    }
    setHotspots([]);
    dispatchInspector({ type: 'clear' });
    let cancelled = false;
    hotspotService.getHotspotsForImage(hotspotDetectionSource).then((hs) => {
      if (!cancelled) {
        setHotspots(hs);
        const initialHotspot = selectInitialHotspot(hs, product.title);
        if (initialHotspot) {
          dispatchInspector({ type: 'select', hotspot: initialHotspot });
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    visible,
    enableHotspotInspection,
    hotspotDetectionSource?.imageUrl,
    hotspotDetectionSource?.authorization?.expiresAt,
    hotspotDetectionSource?.authorization?.signature,
    product.title,
  ]);

  const clearSelection = () => {
    setItemAction(null);
    dispatchInspector({ type: 'clear' });
  };

  const confirmDiscard = (onDiscard: () => void) => {
    Alert.alert(
      'Discard changes?',
      'Your edits to this wardrobe item have not been saved.',
      [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: onDiscard },
      ],
    );
  };

  const stopEditingDetails = () => {
    setDetailsDraft(originalDetails);
    setDetailsError(null);
    setIsEditingDetails(false);
  };

  const handleCancelDetails = () => {
    if (detailsDirty) {
      confirmDiscard(stopEditingDetails);
      return;
    }
    stopEditingDetails();
  };

  const handleSaveDetails = async () => {
    if (!onUpdateDetails || !canSaveDetails) return;
    setIsSavingDetails(true);
    setDetailsError(null);
    try {
      const normalized = normalizeWardrobeDetails(detailsDraft);
      // Only send a category the user actually changed, so an untouched
      // auto-detected category is not pinned as a personal choice.
      const { category, attributes, stylist, ...nameAndBrand } = normalized;
      const categoryChanged = Boolean(category) && category !== (originalDetails.category ?? null);
      // Same for tags: untouched AI tags stay AI tags.
      const attributesChanged = Boolean(attributes)
        && !areWardrobeAttributesEqual(attributes, originalDetails.attributes);
      // And for stylist values: only a level the user picked becomes an override.
      const stylistChanges = changedStylistOverrides(originalDetails.stylist, stylist);
      const stylistChanged = Object.keys(stylistChanges).length > 0;
      await onUpdateDetails({
        ...nameAndBrand,
        ...(categoryChanged ? { category } : {}),
        ...(attributesChanged ? { attributes } : {}),
        ...(stylistChanged ? { stylist: stylistChanges } : {}),
      });
      setDetailsDraft(normalized);
      setIsEditingDetails(false);
    } catch (error) {
      setDetailsError(error instanceof Error ? error.message : 'Unable to save details. Try again.');
    } finally {
      setIsSavingDetails(false);
    }
  };

  const handleModalControl = () => {
    if (inspector.mode === 'expanded') {
      dispatchInspector({ type: 'closeExpanded' });
      return;
    }
    if (selectedHotspot) {
      clearSelection();
      return;
    }
    if (isEditingDetails && detailsDirty) {
      confirmDiscard(onClose);
      return;
    }
    onClose();
  };

  const getPreparationRequest = (h: Hotspot): GarmentPreparationRequest | null => {
    if (!currentImage) return null;
    return buildHotspotPreparationRequest(currentImage, product.title, h);
  };

  const handleHotspotTryOn = async (h: Hotspot) => {
    if (!currentImage || itemAction) return;
    const preparation = getPreparationRequest(h);
    if (!preparation) return;
    haptics.tap();
    clearSelection();
    onClose();
    (navigation as any).navigate('Main', {
      screen: 'TryOn',
      params: { preparation },
    });
  };

  const handleHotspotAddToWardrobe = async (h: Hotspot) => {
    if (!currentImage || itemAction) return;
    const preparation = getPreparationRequest(h);
    if (!preparation) return;
    setItemAction('wardrobe');
    try {
      const result = await searchItemToWardrobeService.saveDiscoverSelection(preparation);
      Alert.alert(
        result.success ? 'Added to Wardrobe' : 'Unable to Add Item',
        result.message,
      );
      if (result.success) {
        // Save in place — close the product modal but stay on the current
        // screen so the user doesn't lose their trending/feed position.
        onClose();
      }
    } catch (error) {
      Alert.alert('Unable to Add Item', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setItemAction(null);
    }
  };

  const handleHotspotShopSimilar = async (h: Hotspot) => {
    dispatchInspector({ type: 'similarLoading' });
    try {
      const matches = await googleCustomSearchService.searchFashionItems(
        h.description || h.label,
        { limit: 8, cacheEnabled: true, surface: 'similar' },
      );
      dispatchInspector({ type: 'similarResults', matches });
    } catch {
      dispatchInspector({
        type: 'similarError',
        error: 'Similar items could not be loaded. Try again.',
      });
    }
  };

  const handleSimilarWardrobe = async (match: SearchResult) => {
    setItemAction('wardrobe');
    try {
      const result = await searchItemToWardrobeService.saveToWardrobe(wardrobeSaveItemFrom(match));
      if (result.success) {
        // Mark as saved in the "similar items" list but stay in place — no
        // tab switch to Wardrobe, so the user keeps their current context.
        setSavedSimilarIds((previous) => new Set(previous).add(match.id));
      }
      Alert.alert(result.success ? 'Added to Wardrobe' : 'Unable to Add Item', result.message);
    } catch (error) {
      Alert.alert('Unable to Add Item', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setItemAction(null);
    }
  };

  const handleSimilarTryOn = (match: SearchResult) => {
    if (!match.image) return;
    haptics.tap();
    onClose();
    (navigation as any).navigate('Main', {
      screen: 'TryOn',
      params: {
        preparation: buildFullImagePreparationRequest({
          sourceImageUrl: match.image,
          sourceTitle: match.title,
          sourceType: 'search',
          label: match.title,
        }),
      },
    });
  };

  const handleShare = async () => {
    try {
      const message = `Check out this ${product.brand ? product.brand + ' ' : ''}item: ${product.title}`;
      const shareOptions = {
        message: product.url ? `${message}\n${product.url}` : message,
        url: product.url,
      };
      
      await Share.share(shareOptions);
      onShare?.();
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  const buildSearchFallbackUrl = (): string => {
    const terms = [product.brand, product.title].filter(Boolean).join(' ');
    return `https://www.google.com/search?q=${encodeURIComponent(terms + ' buy online')}`;
  };

  const openInAppBrowser = async (url: string) => {
    await WebBrowser.openBrowserAsync(url, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
      controlsColor: colors.primary,
    });
  };

  const handleOpenWebsite = async () => {
    setLoadingUrl(true);

    try {
      if (product.url) {
        const resolution = await smartUrlService.resolveProductUrl(
          product.url,
          product.title,
          product.description
        );

        const targetUrl = (resolution.success && resolution.url) ? resolution.url : product.url;
        await openInAppBrowser(targetUrl);
      } else {
        await openInAppBrowser(buildSearchFallbackUrl());
      }
    } catch {
      try {
        await openInAppBrowser(product.url || buildSearchFallbackUrl());
      } catch {
        Alert.alert(
          'Unable to Open',
          'We couldn\u2019t open the product page right now. Please try again later.',
          [{ text: 'OK' }]
        );
      }
    } finally {
      setLoadingUrl(false);
    }
  };

  const handleViewMoreLikeThis = () => {
    // Build search term from product details
    const category = product.category || 'fashion';
    const brand = product.brand || '';
    const searchTerm = `${category} ${brand} similar style`.trim();

    console.log('🔍 View More Like This triggered:', searchTerm);

    // Trigger callback to Emma chat screen
    onViewMoreLikeThis?.(searchTerm);

    // Close modal
    onClose();
  };

  const renderImageSection = () => {
    return (
      <View style={styles.imageSection}>
        {/* Look exits to Discover; an active inspection closes before the modal does. */}
        <TouchableOpacity
          style={[
            styles.closeButtonOverlay,
            !selectedHotspot && styles.backButtonOverlay,
          ]}
          onPress={handleModalControl}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={selectedHotspot ? 'Close selected item' : 'Back to Discover'}
        >
          {selectedHotspot ? (
            <X size={24} color={colors.text.primary} />
          ) : (
            <ArrowLeft size={23} color={colors.text.primary} />
          )}
        </TouchableOpacity>

        {inspectorPresentation.showExpandControl ? (
          <TouchableOpacity
            style={[styles.closeButtonOverlay, styles.backButtonOverlay]}
            activeOpacity={0.7}
            onPress={() => dispatchInspector({ type: 'expand' })}
            accessibilityRole="button"
            accessibilityLabel="View full picture"
          >
            <Maximize2 size={22} color={colors.text.primary} />
          </TouchableOpacity>
        ) : null}

        {currentImage && !imageError ? (
          <View>
            <ZoomableImage
              uri={currentImage}
              width={width}
              height={width * 1.2}
              resizeMode="contain"
              onZoomChange={setIsZoomed}
              resetKey={`${product.id}-${selectedImageIndex}-${visible ? 'open' : 'closed'}`}
              onError={() => setImageError(true)}
            />
            {/* Hotspot dots layered over the hero image. Hidden while the
                user is mid-zoom so dot positions don't drift with the
                ZoomableImage transform. HotspotImageView re-renders its own
                Image transparently underneath; we keep ZoomableImage as the
                visible image and use HotspotImageView purely for the
                positioned dot overlay (the Image inside it is invisible
                because the ZoomableImage above is opaque). */}
            {inspectorPresentation.showHotspotOverlay && !isZoomed && hotspots.length > 0 && (
              <View
                pointerEvents="box-none"
                style={[
                  StyleSheet.absoluteFillObject,
                  { width, height: width * 1.2 },
                ]}
              >
                <HotspotImageView
                  imageUrl={currentImage}
                  hotspots={hotspots}
                  selectedHotspot={selectedHotspot}
                  hideImage
                  onHotspotPress={(hotspot) => dispatchInspector({ type: 'select', hotspot })}
                  style={{ width, height: width * 1.2, backgroundColor: 'transparent' }}
                  aspectRatio={width / (width * 1.2)}
                />
              </View>
            )}
          </View>
        ) : (
          <View style={styles.imagePlaceholder}>
            <Camera size={48} color={colors.text.secondary} />
            <AppText variant="small" color="secondary" style={styles.placeholderText}>
              No image available
            </AppText>
          </View>
        )}

        {/* Navigation arrows for multiple images */}
        {images.length > 1 && (
          <>
            <TouchableOpacity
              style={styles.navArrowLeft}
              accessibilityRole="button"
              accessibilityLabel="Previous product photo"
              onPress={() => setSelectedImageIndex(selectedImageIndex > 0 ? selectedImageIndex - 1 : images.length - 1)}
              activeOpacity={0.7}
            >
              <View style={styles.navArrowCircle}>
                <AppText style={styles.navArrowText}>‹</AppText>
              </View>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={styles.navArrowRight}
              accessibilityRole="button"
              accessibilityLabel="Next product photo"
              onPress={() => setSelectedImageIndex(selectedImageIndex < images.length - 1 ? selectedImageIndex + 1 : 0)}
              activeOpacity={0.7}
            >
              <View style={styles.navArrowCircle}>
                <AppText style={styles.navArrowText}>›</AppText>
              </View>
            </TouchableOpacity>
          </>
        )}

        {/* Image gallery dots */}
        {images.length > 1 && (
          <View style={styles.imageDotsContainer}>
            <View style={styles.imageDots}>
              {images.map((_, index) => (
                <TouchableOpacity
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={`Show product photo ${index + 1} of ${images.length}`}
                  style={[
                    styles.imageDot,
                    selectedImageIndex === index && styles.imageDotActive
                  ]}
                  onPress={() => setSelectedImageIndex(index)}
                />
              ))}
            </View>
          </View>
        )}
      </View>
    );
  };

  const extractActualBrand = (brand?: string, title?: string) => {
    // Colors and descriptors that shouldn't be brands
    const colorDescriptors = [
      'black', 'white', 'red', 'blue', 'green', 'yellow', 'pink', 'purple',
      'orange', 'brown', 'gray', 'grey', 'navy', 'hunter', 'forest', 'royal',
      'light', 'dark', 'bright', 'pastel', 'neon', 'vintage', 'classic'
    ];
    
    // If we have a brand, check if it's a color/descriptor
    if (brand) {
      const brandLower = brand.toLowerCase();
      
      // If brand is a color/descriptor, try to extract real brand from title
      if (colorDescriptors.some(color => brandLower.includes(color))) {
        return extractBrandFromText(title || '') || 'Fashion Item';
      }
      
      return extractBrandFromText(brand) || brand;
    }
    
    return extractBrandFromText(title || '') || 'Fashion Item';
  };

  const renderSelectedPanel = () => {
    if (!selectedHotspot) return null;
    const capabilities = getHotspotCapabilities(selectedHotspot.label);
    const isSet = selectedHotspot.kind === 'set';
    const members = selectedHotspot.members?.join(' + ');
    const match = inspector.selectedMatch;

    if (match) {
      return (
        <View style={styles.detectedItemPanel}>
          <TouchableOpacity
            onPress={() => dispatchInspector({ type: 'backToSelection' })}
            style={styles.panelBackAction}
            activeOpacity={0.78}
          >
            <ChevronLeft size={16} color={colors.text.secondary} />
            <AppText style={styles.panelBackText}>Detected selection</AppText>
          </TouchableOpacity>
          <AppText style={styles.detectedItemKicker}>SIMILAR PRODUCT</AppText>
          <Heading level={3} style={styles.detectedItemTitle}>{match.title}</Heading>
          <View style={styles.productFacts}>
            {match.merchant ? <AppText style={styles.productFact}>{match.merchant}</AppText> : null}
            {match.price ? <AppText style={styles.productPrice}>{match.price}</AppText> : null}
            {typeof match.rating === 'number' ? (
              <AppText style={styles.productFact}>
                {match.rating.toFixed(1)} rating{typeof match.reviewCount === 'number' ? ` (${match.reviewCount} reviews)` : ''}
              </AppText>
            ) : null}
            {match.delivery ? <AppText style={styles.productFact}>{match.delivery}</AppText> : null}
          </View>
          <View style={styles.detectedItemActions}>
            <TouchableOpacity
              style={styles.detectedItemPrimaryAction}
              onPress={() => void openInAppBrowser(match.url)}
              activeOpacity={0.85}
            >
              <ExternalLink size={15} color="#FFFFFF" />
              <AppText style={styles.detectedItemPrimaryText}>Buy Now</AppText>
            </TouchableOpacity>
            {capabilities.tryOnSupported ? (
              <TouchableOpacity
                style={styles.detectedItemSecondaryAction}
                onPress={() => handleSimilarTryOn(match)}
                activeOpacity={0.85}
              >
                <Sparkles size={15} color={colors.text.primary} />
                <AppText style={styles.detectedItemSecondaryText}>Try On</AppText>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={styles.detectedItemSecondaryAction}
              onPress={() => void handleSimilarWardrobe(match)}
              activeOpacity={0.85}
              disabled={itemAction === 'wardrobe'}
            >
              {itemAction === 'wardrobe' ? (
                <ActivityIndicator size="small" color={colors.text.primary} />
              ) : (
                <Plus size={15} color={colors.text.primary} />
              )}
              <AppText style={styles.detectedItemSecondaryText}>Add to Wardrobe</AppText>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    return (
      <>
        <View style={styles.detectedItemPanel}>
          <AppText style={styles.detectedItemKicker}>
            {isSet ? 'COORDINATED SET DETECTED' : 'SELECTED FROM THIS LOOK'}
          </AppText>
          <Heading level={3} style={styles.detectedItemTitle}>
            {selectedHotspot.description || selectedHotspot.label}
          </Heading>
          {members ? (
            <AppText style={styles.detectedItemMessage}>Includes {members}.</AppText>
          ) : null}
          <AppText style={styles.detectedItemMessage}>
            {capabilities.tryOnSupported
              ? `${isSet ? 'This set' : 'This piece'} can be saved or tried on.`
              : capabilities.unsupportedTryOnMessage ||
                'This item can be saved or matched with shoppable products.'}
          </AppText>
          <View style={styles.detectedItemActions}>
          {capabilities.tryOnSupported ? (
            <TouchableOpacity
              style={styles.detectedItemPrimaryAction}
              activeOpacity={0.85}
              disabled={itemAction !== null}
              onPress={() => void handleHotspotTryOn(selectedHotspot)}
            >
              {itemAction === 'tryon' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Sparkles size={15} color="#FFFFFF" />
              )}
              <AppText style={styles.detectedItemPrimaryText}>Try On</AppText>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.detectedItemSecondaryAction}
            activeOpacity={0.85}
            disabled={itemAction !== null}
            onPress={() => void handleHotspotAddToWardrobe(selectedHotspot)}
          >
            {itemAction === 'wardrobe' ? (
              <ActivityIndicator size="small" color={colors.text.primary} />
            ) : (
              <Plus size={15} color={colors.text.primary} />
            )}
            <AppText style={styles.detectedItemSecondaryText}>Wardrobe</AppText>
          </TouchableOpacity>
          {capabilities.shopSimilarSupported ? (
            <TouchableOpacity
              style={styles.detectedItemSecondaryAction}
              activeOpacity={0.85}
              onPress={() => void handleHotspotShopSimilar(selectedHotspot)}
            >
              <Search size={15} color={colors.text.primary} />
              <AppText style={styles.detectedItemSecondaryText}>Shop Similar</AppText>
            </TouchableOpacity>
          ) : null}
          </View>
          {inspector.mode === 'similarLoading' ? (
            <View style={styles.similarStatus}>
              <ActivityIndicator color={colors.text.primary} />
              <AppText style={styles.similarStatusText}>Finding similar products...</AppText>
            </View>
          ) : null}
          {inspector.mode === 'similarResults' && inspector.similarError ? (
            <View style={styles.similarStatus}>
              <AppText style={styles.similarStatusText}>{inspector.similarError}</AppText>
              <TouchableOpacity onPress={() => void handleHotspotShopSimilar(selectedHotspot)}>
                <AppText style={styles.retryText}>Retry</AppText>
              </TouchableOpacity>
            </View>
          ) : null}
          {inspector.mode === 'similarResults' && !inspector.similarError && inspector.matches.length === 0 ? (
            <AppText style={styles.similarStatusText}>No close product matches found.</AppText>
          ) : null}
        </View>
        {inspector.matches.length > 0 ? (
          <View style={styles.similarResultsGrid}>
            {buildSimilarResultRows(inspector.matches).map((row, rowIndex) => (
              <View key={`similar-row-${rowIndex}`} style={styles.similarResultsRow}>
                {row.map((candidate) => (
                  <VisualResultCard
                    key={candidate.id}
                    id={candidate.id}
                    title={candidate.title}
                    brand={candidate.merchant || candidate.brand}
                    price={candidate.price}
                    image={candidate.image}
                    source="web"
                    isLiked={savedSimilarIds.has(candidate.id)}
                    url={candidate.url}
                    onPress={() => dispatchInspector({ type: 'selectMatch', match: candidate })}
                    onTryOn={capabilities.tryOnSupported ? () => handleSimilarTryOn(candidate) : undefined}
                    onWardrobe={() => void handleSimilarWardrobe(candidate)}
                    onLike={() => {
                      haptics.tap();
                      void handleSimilarWardrobe(candidate);
                    }}
                  />
                ))}
              </View>
            ))}
          </View>
        ) : null}
      </>
    );
  };

  const renderProductInfo = () => {
    const actualBrand = product.source === 'wardrobe'
      ? (product.brand?.trim() || 'Unknown Brand')
      : extractActualBrand(product.brand, product.title);

    const displayData = {
      brand: actualBrand,
      title: product.title,
      description: product.description,
      price: product.price,
      originalPrice: product.originalPrice,
      features: product.enrichedData?.features || [],
      variants: product.enrichedData?.variants || [],
      sizes: product.enrichedData?.sizes,
    };

    if (selectedHotspot) {
      return <View style={styles.productInfo}>{renderSelectedPanel()}</View>;
    }

    return (
      <View style={[styles.productInfo, canEditDetails && styles.wardrobeProductInfo, isEditingDetails && styles.wardrobeEditInfo]}>
        <View style={styles.identityRow}>
          <View style={styles.identityContent}>
            {isEditingDetails ? (
              <View style={styles.editFields}>
                <View>
                  <AppText style={styles.fieldLabel}>PRODUCT NAME</AppText>
                  <TextInput
                    value={detailsDraft.title}
                    onChangeText={title => {
                      setDetailsDraft(current => ({ ...current, title }));
                      setDetailsError(null);
                    }}
                    style={styles.detailsInput}
                    maxLength={WARDROBE_ITEM_NAME_MAX_LENGTH}
                    placeholder="Product name"
                    placeholderTextColor={wardrobePalette.subtle}
                    accessibilityLabel="Product name"
                    autoCapitalize="words"
                    returnKeyType="next"
                  />
                  <AppText style={styles.characterCount}>
                    {`${detailsDraft.title.length}/${WARDROBE_ITEM_NAME_MAX_LENGTH}`}
                  </AppText>
                </View>
                <View>
                  <AppText style={styles.fieldLabel}>BRAND</AppText>
                  <TextInput
                    value={detailsDraft.brand || ''}
                    onChangeText={brand => {
                      setDetailsDraft(current => ({ ...current, brand }));
                      setDetailsError(null);
                    }}
                    onFocus={() => setIsBrandFocused(true)}
                    onBlur={() => setIsBrandFocused(false)}
                    style={styles.detailsInput}
                    maxLength={WARDROBE_ITEM_BRAND_MAX_LENGTH}
                    placeholder="Start typing a brand"
                    placeholderTextColor={wardrobePalette.subtle}
                    accessibilityLabel="Brand name"
                    autoCapitalize="words"
                    autoCorrect={false}
                    returnKeyType="done"
                  />
                  {visibleBrandSuggestions.length > 0 ? (
                    <View style={styles.brandSuggestions} accessibilityLabel="Brand suggestions">
                      {visibleBrandSuggestions.map((brandName, index) => (
                        <TouchableOpacity
                          key={brandName}
                          style={[styles.brandSuggestion, index > 0 && styles.brandSuggestionDivider]}
                          onPress={() => {
                            setDetailsDraft(current => ({ ...current, brand: brandName }));
                            setDetailsError(null);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Use brand ${brandName}`}
                        >
                          <AppText style={styles.brandSuggestionText}>{brandName}</AppText>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                  <AppText style={styles.characterCount}>
                    {`${(detailsDraft.brand || '').length}/${WARDROBE_ITEM_BRAND_MAX_LENGTH}`}
                  </AppText>
                </View>
                <View style={styles.detailDrawers}>
                  <WardrobeDetailDrawer
                    title="Category"
                    summary={WARDROBE_CATEGORY_OPTIONS.find(option => option.type === detailsDraft.category)?.label || ''}
                    expanded={expandedDetail === 'category'}
                    onToggle={() => toggleDetail('category')}
                    disabled={isSavingDetails}
                  >
                    <View style={styles.categoryChips}>
                      {WARDROBE_CATEGORY_OPTIONS.map(option => {
                        const selected = detailsDraft.category === option.type;
                        return (
                          <TouchableOpacity
                            key={option.type}
                            style={[styles.categoryChip, selected && styles.categoryChipSelected]}
                            onPress={() => {
                              setDetailsDraft(current => ({ ...current, category: option.type }));
                              setDetailsError(null);
                              setExpandedDetail(null);
                            }}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            accessibilityLabel={`Category ${option.label}`}
                          >
                            <AppText style={[styles.categoryChipText, selected && styles.categoryChipTextSelected]}>
                              {option.label}
                            </AppText>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </WardrobeDetailDrawer>
                  {ATTRIBUTE_SECTIONS.map(section => (
                    <WardrobeDetailDrawer
                      key={section.key}
                      title={section.accessibilityName}
                      summary={(detailsDraft.attributes?.[section.key] || []).map(value => wardrobeShade(value)?.label ?? value.charAt(0).toUpperCase() + value.slice(1)).join(', ')}
                      expanded={expandedDetail === section.key}
                      onToggle={() => toggleDetail(section.key)}
                      disabled={isSavingDetails}
                    >
                      {section.key === 'colors' ? (
                        // One row of colour circles that scrolls sideways; the picked names show in the summary above.
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shadeRow}>
                          {WARDROBE_SHADES.map(shade => {
                            const selected = detailsDraft.attributes?.colors?.includes(shade.value) === true;
                            const light = isLightShade(shade.hex);
                            return (
                              <TouchableOpacity
                                key={shade.value}
                                style={[styles.shadeRing, selected && styles.shadeRingSelected]}
                                onPress={() => {
                                  haptics.tick();
                                  setDetailsDraft(current => ({
                                    ...current,
                                    attributes: toggleWardrobeAttribute(current.attributes, 'colors', shade.value),
                                  }));
                                  setDetailsError(null);
                                }}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: selected }}
                                accessibilityLabel={`Color ${shade.label}`}
                              >
                                <View style={[
                                  styles.shadeDot,
                                  { backgroundColor: shade.hex },
                                  light && styles.shadeDotLight,
                                  shade.value === 'multicolor' && styles.shadeDotMulti,
                                ]}>
                                  {shade.value === 'multicolor' ? (
                                    <View style={styles.multiQuads} pointerEvents="none">
                                      {['#E2544B', '#F4C443', '#3E8ED0', '#3FA36B'].map(fill => <View key={fill} style={[styles.multiQuad, { backgroundColor: fill }]} />)}
                                    </View>
                                  ) : null}
                                  {selected ? <Check size={14} strokeWidth={3} color={light ? '#111111' : '#FFFFFF'} accessible={false} /> : null}
                                </View>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      ) : (
                      <View style={styles.categoryChips}>
                        {WARDROBE_ATTRIBUTE_OPTIONS[section.key].map(value => {
                          const selected = detailsDraft.attributes?.[section.key]?.includes(value) === true;
                          const label = value.charAt(0).toUpperCase() + value.slice(1);
                          const swatch = section.key === 'colors' ? COLOR_CHIP_SWATCHES[value] : undefined;
                          return (
                            <TouchableOpacity
                              key={value}
                              style={[
                                styles.categoryChip,
                                swatch && styles.colorChip,
                                selected && styles.categoryChipSelected,
                                selected && swatch && { backgroundColor: swatch.fill, borderColor: swatch.border || swatch.fill },
                              ]}
                              onPress={() => {
                                setDetailsDraft(current => ({
                                  ...current,
                                  attributes: toggleWardrobeAttribute(current.attributes, section.key, value),
                                }));
                                setDetailsError(null);
                              }}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: selected }}
                              accessibilityLabel={`${section.accessibilityName} ${label}`}
                            >
                              {swatch ? <Check size={13} strokeWidth={2.5} color={selected ? swatch.ink : 'transparent'} accessible={false} /> : null}
                              <AppText style={[styles.categoryChipText, selected && styles.categoryChipTextSelected, selected && swatch && { color: swatch.ink }]}>
                                {label}
                              </AppText>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      )}
                    </WardrobeDetailDrawer>
                  ))}
                  {STYLIST_LEVEL_SECTIONS.map(section => (
                    <WardrobeDetailDrawer
                      key={section.key}
                      title={section.accessibilityName}
                      summary={STYLIST_LEVEL_LABELS[section.key][(detailsDraft.stylist?.[section.key] || 0) - 1] || ''}
                      expanded={expandedDetail === section.key}
                      onToggle={() => toggleDetail(section.key)}
                      disabled={isSavingDetails}
                    >
                      <View style={styles.categoryChips}>
                        {STYLIST_LEVEL_LABELS[section.key].map((label, index) => {
                          const level = (index + 1) as StylistLevel;
                          const selected = detailsDraft.stylist?.[section.key] === level;
                          return (
                            <TouchableOpacity
                              key={label}
                              style={[styles.categoryChip, selected && styles.categoryChipSelected]}
                              onPress={() => {
                                setDetailsDraft(current => ({
                                  ...current,
                                  stylist: { ...current.stylist, [section.key]: level },
                                }));
                                setDetailsError(null);
                                setExpandedDetail(null);
                              }}
                              accessibilityRole="radio"
                              accessibilityState={{ selected }}
                              accessibilityLabel={`${section.accessibilityName} ${label}`}
                            >
                              <AppText style={[styles.categoryChipText, selected && styles.categoryChipTextSelected]}>
                                {label}
                              </AppText>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </WardrobeDetailDrawer>
                  ))}
                  <WardrobeDetailDrawer
                    title="Made for"
                    summary={STYLIST_GENDER_LABELS.find(option => option.value === detailsDraft.stylist?.gender)?.label || ''}
                    expanded={expandedDetail === 'gender'}
                    onToggle={() => toggleDetail('gender')}
                    disabled={isSavingDetails}
                  >
                    <View style={styles.categoryChips}>
                      {STYLIST_GENDER_LABELS.map(option => {
                        const selected = detailsDraft.stylist?.gender === option.value;
                        return (
                          <TouchableOpacity
                            key={option.value}
                            style={[styles.categoryChip, selected && styles.categoryChipSelected]}
                            onPress={() => {
                              setDetailsDraft(current => ({
                                ...current,
                                stylist: { ...current.stylist, gender: option.value },
                              }));
                              setDetailsError(null);
                              setExpandedDetail(null);
                            }}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            accessibilityLabel={`Made for ${option.label}`}
                          >
                            <AppText style={[styles.categoryChipText, selected && styles.categoryChipTextSelected]}>
                              {option.label}
                            </AppText>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </WardrobeDetailDrawer>
                </View>
                {(detailsError || detailsValidationError) ? (
                  <View accessibilityRole="alert">
                    <AppText style={styles.detailsError}>
                      {detailsError || detailsValidationError}
                    </AppText>
                  </View>
                ) : null}
              </View>
            ) : (
              <>
                {!isLifestyleItem && displayData.brand && (
                  <AppText style={[styles.brandText, canEditDetails && styles.wardrobeBrandText]}>
                    {displayData.brand.toUpperCase()}
                  </AppText>
                )}
                <Heading level={2} style={[styles.productTitle, canEditDetails && styles.wardrobeProductTitle]}>
                  {displayData.title}
                </Heading>
              </>
            )}
          </View>
          {canEditDetails && !isEditingDetails ? (
            <TouchableOpacity
              style={styles.editDetailsButton}
              onPress={() => {
                setDetailsDraft(originalDetails);
                setDetailsError(null);
                setIsEditingDetails(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Edit product details"
            >
              <Pencil size={14} color={wardrobePalette.ink} />
              <AppText style={styles.editDetailsText}>Edit details</AppText>
            </TouchableOpacity>
          ) : null}
        </View>

        {!isEditingDetails && (
          <>
            {!isLifestyleItem && !hidePrice && (
              <View style={styles.priceSection}>
                {displayData.price && (
                  <AppText style={styles.priceText}>
                    {displayData.price}
                  </AppText>
                )}
                {displayData.originalPrice && displayData.originalPrice !== displayData.price && (
                  <AppText style={styles.originalPriceText}>
                    {displayData.originalPrice}
                  </AppText>
                )}
              </View>
            )}

            {/* Details Section */}
            {product.enriched && product.enrichedData?.colors?.length ? (
              <View style={styles.detailsSection}>
                <AppText style={styles.sectionHeader}>Colors</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {product.enrichedData.colors.map((color, index) => <View key={`${color}-${index}`} style={{ paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: '#dedede', borderRadius: 16 }}><AppText variant="small">{color}</AppText></View>)}
                </View>
                {product.enrichedData.specifications?.Color ? <AppText variant="small" color="secondary" style={{ marginTop: 8 }}>Pictured: {product.enrichedData.specifications.Color}. Photos and sizes are for this color.</AppText> : null}
              </View>
            ) : null}
            <View style={[styles.detailsSection, canEditDetails && styles.wardrobeDetailsSection]}>
              <AppText style={styles.sectionHeader}>Details</AppText>
              {displayData.description ? (
                <AppText style={styles.detailsText}>{displayData.description}</AppText>
              ) : (
                <AppText style={styles.detailsText}>No additional product details available.</AppText>
              )}
            </View>

            {displayData.features.length > 0 && (
              <View style={[styles.detailsSection, canEditDetails && styles.wardrobeDetailsSection]}>
                <AppText style={styles.sectionHeader}>Features</AppText>
                {displayData.features.map((feature: string, idx: number) => (
                  <View key={idx} style={styles.featureRow}>
                    <AppText style={styles.detailsText}>{'\u2022  '}{feature}</AppText>
                  </View>
                ))}
              </View>
            )}

            {/* Variants Section - Show color/style variants, filter out size-only variants */}
            {(() => {
              const colorVariants = displayData.variants.filter(v =>
                v.attributes &&
                (v.attributes.color || v.attributes.style || v.attributes.pattern) &&
                !v.attributes.size // Exclude size-only variants
              );

              return colorVariants.length > 0 && (
                <View style={styles.variantsSection}>
                  <AppText style={styles.sectionHeader}>Variants</AppText>
                  <View style={styles.variantGrid}>
                    {colorVariants.slice(0, 5).map((variant, index) => (
                      <TouchableOpacity
                        key={variant.id || index}
                        style={[
                          styles.variantItem,
                          selectedVariant === (variant.id || index.toString()) && styles.variantItemSelected,
                          variant.availability === 'out_of_stock' && styles.variantItemDisabled
                        ]}
                        onPress={() => {
                          if (variant.availability === 'out_of_stock') return;

                          const variantId = variant.id || index.toString();

                          // If clicking the same variant, cycle through sizes
                          if (selectedVariant === variantId) {
                            const currentSizeIndex = variantSizes[variantId] || 0;
                            const availableSizes = ['XS', 'S', 'M', 'L', 'XL'];
                            const nextSizeIndex = (currentSizeIndex + 1) % availableSizes.length;

                            setVariantSizes(prev => ({
                              ...prev,
                              [variantId]: nextSizeIndex
                            }));
                          } else {
                            // If clicking a different variant, select it
                            setSelectedVariant(variantId);
                            if (!variantSizes[variantId]) {
                              setVariantSizes(prev => ({
                                ...prev,
                                [variantId]: 0 // Start with first size (XS)
                              }));
                            }
                          }
                        }}
                        activeOpacity={variant.availability === 'out_of_stock' ? 1 : 0.7}
                        disabled={variant.availability === 'out_of_stock'}
                      >
                        {variant.image ? (
                          <Image
                            source={{ uri: variant.image }}
                            style={styles.variantImage}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={[
                            styles.variantPlaceholder,
                            variant.attributes?.color && { backgroundColor: variant.attributes.color.toLowerCase() }
                          ]}>
                            <AppText style={styles.variantText}>
                              {variant.attributes?.color || variant.attributes?.style || variant.attributes?.pattern || variant.name}
                            </AppText>
                          </View>
                        )}

                        {/* Size indicator for selected variant */}
                        {selectedVariant === (variant.id || index.toString()) && (
                          <View style={styles.sizeIndicator}>
                            <AppText style={styles.sizeIndicatorText}>
                              {['XS', 'S', 'M', 'L', 'XL'][variantSizes[variant.id || index.toString()] || 0]}
                            </AppText>
                          </View>
                        )}

                        {/* Availability indicator */}
                        {variant.availability === 'out_of_stock' && (
                          <View style={styles.outOfStockOverlay}>
                            <AppText style={styles.outOfStockText}>Out</AppText>
                          </View>
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              );
            })()}

            {/* Sizes Section */}
            {displayData.sizes && displayData.sizes.length > 0 && (
              <View style={styles.sizesSection}>
                <AppText style={styles.sectionHeader}>Sizes</AppText>
                <View style={styles.sizesGrid}>
                  {displayData.sizes.map((size, index) => (
                    <TouchableOpacity
                      key={index}
                      style={[
                        styles.sizeItem,
                        selectedVariant === `size_${index}` && styles.sizeItemSelected
                      ]}
                      onPress={() => setSelectedVariant(`size_${index}`)}
                      activeOpacity={0.7}
                    >
                      <AppText style={[
                        styles.sizeText,
                        selectedVariant === `size_${index}` && styles.sizeTextSelected
                      ]}>
                        {size}
                      </AppText>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

          </>
        )}
      </View>
    );
  };

  const renderActionButtons = () => (
    <View style={styles.actionButtonsNew}>
      <View style={styles.primaryActionRow}>
        {onTryOn && (
          <TouchableOpacity
            style={styles.tryOnPrimaryButton}
            onPress={() => {
              haptics.tap();
              onTryOn?.();
            }}
            activeOpacity={0.85}
          >
            <Sparkles size={17} color="#FFFFFF" style={styles.tryOnPrimaryIcon} />
            <AppText style={styles.tryOnPrimaryText}>
              Try On Look
            </AppText>
          </TouchableOpacity>
        )}

        {!isLifestyleItem && !hideBuyNowButton && (
          <TouchableOpacity
            style={onTryOn ? styles.buyNowButtonSecondary : styles.buyNowButton}
            onPress={handleOpenWebsite}
            activeOpacity={0.8}
          >
            <AppText style={onTryOn ? styles.buyNowTextSecondary : styles.buyNowText}>
              Buy Now
            </AppText>
            <ExternalLink
              size={16}
              color={onTryOn ? colors.text.primary : colors.background.main}
              style={styles.buyNowIcon}
            />
          </TouchableOpacity>
        )}
      </View>

      {!hideAddToWardrobeButton && onAddToWardrobe && (
        <TouchableOpacity
          style={styles.wardrobeButtonNew}
          onPress={onAddToWardrobe}
          activeOpacity={0.8}
        >
          <Plus size={18} color={colors.text.primary} />
          <AppText style={styles.wardrobeTextNew}>
            Add to Wardrobe
          </AppText>
        </TouchableOpacity>
      )}

      {/* View More Like This Button - NEW */}
      {onViewMoreLikeThis && (
        <TouchableOpacity
          style={styles.viewMoreButton}
          onPress={handleViewMoreLikeThis}
          activeOpacity={0.8}
        >
          <Eye size={18} color={colors.text.primary} />
          <AppText style={styles.viewMoreText}>
            View More Like This
          </AppText>
        </TouchableOpacity>
      )}
    </View>
  );

  const renderEditActionButtons = () => (
    <View style={styles.editFooter}>
      <View style={styles.editActionRow}>
        <TouchableOpacity
          style={styles.cancelEditButton}
          onPress={handleCancelDetails}
          disabled={isSavingDetails}
          accessibilityRole="button"
        >
          <AppText style={styles.cancelEditText}>Cancel</AppText>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.saveDetailsButton, !canSaveDetails && styles.saveDetailsButtonDisabled]}
          onPress={() => void handleSaveDetails()}
          disabled={!canSaveDetails}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSaveDetails, busy: isSavingDetails }}
        >
          {isSavingDetails ? (
            <ActivityIndicator size="small" color={wardrobePalette.white} />
          ) : (
            <AppText style={styles.saveDetailsText}>Save details</AppText>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderExpandedPhoto = () => {
    if (inspector.mode !== 'expanded' || !currentImage || !selectedHotspot) return null;

    return (
      <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={handleModalControl}>
        <EdgeSwipeBack onBack={() => dispatchInspector({ type: 'closeExpanded' })}>
        <SafeAreaView style={styles.expandedContainer}>
          <Image
            source={{ uri: currentImage }}
            style={styles.expandedImage}
            resizeMode="contain"
          />
          <TouchableOpacity
            style={styles.expandedClose}
            activeOpacity={0.82}
            onPress={() => dispatchInspector({ type: 'closeExpanded' })}
            accessibilityRole="button"
            accessibilityLabel="Close full picture"
          >
            <X size={24} color="#111827" />
          </TouchableOpacity>
        </SafeAreaView>
        </EdgeSwipeBack>
      </Modal>
    );
  };

  // Wardrobe items use the same clean layout as Discover (no similar items, a small cart
  // button for the shop link); editing their details switches to the editor below.
  const isWardrobeItem = product.source === 'wardrobe';
  if (!enableHotspotInspection && (!isWardrobeItem || !isEditingDetails)) {
    return <ShoppingProductPreview onSelectVariant={isWardrobeItem ? undefined : onSelectSimilar} onSelectSimilar={isWardrobeItem ? undefined : onSelectSimilar} visible={visible} product={product} onClose={onClose}
      onTryOn={onTryOn} onAddToWardrobe={onAddToWardrobe} onSave={onSave} isSaved={isSaved}
      hidePrice={hidePrice} hideBuyNowButton={isWardrobeItem ? false : hideBuyNowButton || isLifestyleItem}
      hideAddToWardrobeButton={hideAddToWardrobeButton}
      compactShop={isWardrobeItem}
      onEditDetails={isWardrobeItem && canEditDetails ? () => {
        setDetailsDraft(originalDetails);
        setDetailsError(null);
        setIsEditingDetails(true);
      } : undefined}
      onViewMoreLikeThis={!isWardrobeItem && onViewMoreLikeThis ? handleViewMoreLikeThis : undefined} />;
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleModalControl}
    >
      {/* Same steps as the back button: a selected piece clears first; unsaved detail edits ask first. */}
      <EdgeSwipeBack
        enabled={!isZoomed}
        onBack={selectedHotspot ? clearSelection : onClose}
        animateOut={!selectedHotspot}
        guard={!selectedHotspot && isEditingDetails && detailsDirty ? confirmDiscard : undefined}
      >
      <SafeAreaView
        edges={isEditingDetails ? ['left', 'right'] : undefined}
        style={[
          styles.containerNew,
          isEditingDetails && {
            paddingTop: Math.max(safeAreaInsets.top, Platform.OS === 'ios' ? 44 : 0),
            paddingBottom: safeAreaInsets.bottom,
          },
        ]}
      >
        <KeyboardAvoidingView
          style={styles.keyboardAvoidingView}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {isEditingDetails ? (
            <View style={styles.editHeader}>
              <View style={styles.editHeaderIdentity}>
                {currentImage ? <Image source={{ uri: currentImage }} style={styles.editThumbnail} resizeMode="contain" /> : null}
                <View>
                  <AppText style={styles.editEyebrow}>WARDROBE</AppText>
                  <Heading level={3} style={styles.editHeading}>Item details</Heading>
                </View>
              </View>
              <TouchableOpacity
                style={styles.editClose}
                onPress={handleCancelDetails}
                disabled={isSavingDetails}
                accessibilityRole="button"
                accessibilityLabel="Close item details"
              >
                <X size={21} strokeWidth={1.7} color={wardrobePalette.ink} />
              </TouchableOpacity>
            </View>
          ) : null}
          {/* Content */}
          <ScrollView
            ref={contentRef}
            style={styles.contentNew}
            contentContainerStyle={isEditingDetails ? styles.editScrollContent : styles.scrollContent}
            showsVerticalScrollIndicator={false}
            scrollEnabled={!isZoomed}
            bounces={true}
            alwaysBounceVertical={false}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="automatic"
          >
            {!isEditingDetails && renderImageSection()}
            {renderProductInfo()}
          </ScrollView>

          {/* Whole-look actions step aside during focused inspection. */}
          {!selectedHotspot && (isEditingDetails ? renderEditActionButtons() : renderActionButtons())}
        </KeyboardAvoidingView>
        {renderExpandedPhoto()}
      </SafeAreaView>
      </EdgeSwipeBack>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shadeRow: { gap: 10, paddingVertical: 6, paddingRight: 8 },
  shadeRing: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  shadeRingSelected: { borderColor: '#111111' },
  shadeDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  shadeDotLight: { borderWidth: 1, borderColor: '#C9CCD1' },
  shadeDotMulti: { borderWidth: 0 },
  multiQuads: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', flexWrap: 'wrap' },
  multiQuad: { width: '50%', height: '50%' },
  // New Zara-style design
  containerNew: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  keyboardAvoidingView: {
    flex: 1,
  },
  contentNew: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  scrollContent: {
    paddingBottom: 160, // Extra padding to ensure content doesn't hide behind buttons
  },
  imageSection: {
    position: 'relative',
    backgroundColor: '#F8F8F8',
    height: width * 1.2, // Taller aspect ratio like Zara
  },
  closeButtonOverlay: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  backButtonOverlay: {
    left: 16,
    right: undefined,
  },
  productImage: {
    width: width,
    height: width * 1.2,
  },
  navArrowLeft: {
    position: 'absolute',
    left: 16,
    top: '50%',
    marginTop: -25,
    zIndex: 5,
  },
  navArrowRight: {
    position: 'absolute',
    right: 16,
    top: '50%',
    marginTop: -25,
    zIndex: 5,
  },
  navArrowCircle: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 25,
    width: 50,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navArrowText: {
    color: colors.background.main,
    fontSize: 24,
    fontWeight: 'bold',
  },
  imageDotsContainer: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  imageDots: {
    flexDirection: 'row',
    gap: 8,
  },
  imageDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
  imageDotActive: {
    backgroundColor: colors.background.main,
  },
  productInfo: {
    padding: 20,
    paddingBottom: 132,
  },
  wardrobeProductInfo: {
    backgroundColor: wardrobePalette.canvas,
    borderColor: wardrobePalette.border,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    marginHorizontal: 12,
    marginTop: 14,
    paddingHorizontal: 22,
    paddingTop: 24,
    shadowColor: wardrobePalette.ink,
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 3,
  },
  identityRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
  },
  identityContent: {
    flex: 1,
  },
  editDetailsButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.surface,
    borderColor: wardrobePalette.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
  },
  editDetailsText: {
    color: wardrobePalette.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  editFields: {
    gap: 18,
    paddingBottom: 12,
  },
  editHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: wardrobePalette.border,
  },
  editHeaderIdentity: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  editThumbnail: { width: 46, height: 56, borderRadius: 10, backgroundColor: wardrobePalette.surface },
  editEyebrow: { color: wardrobePalette.muted, fontSize: 10, lineHeight: 16, fontWeight: '600', letterSpacing: 1.6 },
  editHeading: { color: wardrobePalette.ink, fontSize: 23, lineHeight: 30, fontWeight: '600', letterSpacing: -0.5, marginBottom: 0 },
  editClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: wardrobePalette.surface },
  editScrollContent: { paddingBottom: 24 },
  wardrobeEditInfo: {
    marginHorizontal: 0,
    marginTop: 0,
    paddingTop: 24,
    paddingHorizontal: 24,
    paddingBottom: 0,
    borderWidth: 0,
    borderRadius: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  detailDrawers: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: wardrobePalette.border, marginTop: 6 },
  editFooter: {
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 12,
    backgroundColor: wardrobePalette.canvas,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: wardrobePalette.border,
  },
  fieldLabel: {
    color: wardrobePalette.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 8,
  },
  detailsInput: {
    backgroundColor: wardrobePalette.surface,
    borderColor: wardrobePalette.border,
    borderRadius: 12,
    borderWidth: 1,
    color: wardrobePalette.ink,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  characterCount: {
    color: wardrobePalette.subtle,
    fontSize: 10,
    marginTop: 5,
    textAlign: 'right',
  },
  brandSuggestions: {
    backgroundColor: wardrobePalette.canvas,
    borderColor: wardrobePalette.border,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 6,
    overflow: 'hidden',
  },
  brandSuggestion: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  brandSuggestionDivider: {
    borderTopColor: wardrobePalette.surfaceMuted,
    borderTopWidth: 1,
  },
  brandSuggestionText: {
    color: wardrobePalette.ink,
    fontSize: 15,
    fontWeight: '500',
  },
  categoryChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    backgroundColor: wardrobePalette.surface,
    borderColor: wardrobePalette.border,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  categoryChipSelected: {
    backgroundColor: wardrobePalette.surfaceMuted,
    borderColor: wardrobePalette.ink,
  },
  colorChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  categoryChipText: {
    color: wardrobePalette.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  categoryChipTextSelected: {
    color: wardrobePalette.ink,
  },
  detailsError: {
    color: wardrobePalette.danger,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  detectedItemPanel: {
    backgroundColor: colors.background.off,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border.light,
    padding: 16,
    marginBottom: 20,
  },
  detectedItemKicker: {
    color: colors.text.secondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginBottom: 8,
  },
  detectedItemTitle: {
    color: colors.text.primary,
    fontSize: 20,
    lineHeight: 25,
    marginBottom: 7,
    textTransform: 'capitalize',
  },
  detectedItemMessage: {
    color: colors.text.secondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  detectedItemActions: {
    flexDirection: 'row',
    gap: 6,
  },
  panelBackAction: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: 14,
    marginLeft: -4,
  },
  panelBackText: {
    color: colors.text.secondary,
    fontSize: 13,
    fontWeight: '600',
  },
  detectedItemPrimaryAction: {
    backgroundColor: colors.primary,
    borderRadius: 22,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    minHeight: 44,
  },
  detectedItemPrimaryText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '600',
  },
  detectedItemSecondaryAction: {
    backgroundColor: colors.background.main,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border.light,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    minHeight: 44,
  },
  detectedItemSecondaryText: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  productFacts: {
    gap: 5,
    marginBottom: 16,
  },
  productFact: {
    color: colors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
  },
  productPrice: {
    color: colors.text.primary,
    fontSize: 18,
    fontWeight: '700',
  },
  similarStatus: {
    minHeight: 52,
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border.light,
    paddingTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  similarStatusText: {
    color: colors.text.secondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 13,
  },
  retryText: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 13,
  },
  similarResultsGrid: {
    marginHorizontal: -12,
  },
  similarResultsRow: {
    flexDirection: 'row',
  },
  originalItemKicker: {
    color: colors.text.tertiary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 12,
  },
  brandText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.secondary,
    marginBottom: 8,
    letterSpacing: 1,
  },
  wardrobeBrandText: {
    color: wardrobePalette.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  productTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 16,
    lineHeight: 30,
  },
  wardrobeProductTitle: {
    color: wardrobePalette.ink,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.7,
    lineHeight: 34,
    marginBottom: 26,
  },
  priceSection: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 32,
    gap: 12,
  },
  priceText: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text.primary,
  },
  originalPriceText: {
    fontSize: 16,
    color: colors.text.secondary,
    textDecorationLine: 'line-through',
  },
  detailsSection: {
    marginBottom: 32,
  },
  wardrobeDetailsSection: {
    borderTopColor: wardrobePalette.border,
    borderTopWidth: 1,
    paddingTop: 24,
  },
  sectionHeader: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 16,
  },
  detailsText: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.secondary,
  },
  featureRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  variantsSection: {
    marginBottom: 32,
  },
  variantGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  variantItem: {
    width: 60,
    height: 80,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.background.off,
  },
  variantImage: {
    width: '100%',
    height: '100%',
  },
  variantPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
  },
  variantText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
  },
  variantItemSelected: {
    borderWidth: 2,
    borderColor: '#111827',
  },
  variantItemDisabled: {
    opacity: 0.5,
  },
  sizeIndicator: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#111827',
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingVertical: 2,
    minWidth: 16,
    alignItems: 'center',
  },
  sizeIndicatorText: {
    color: colors.background.main,
    fontSize: 8,
    fontWeight: '700',
  },
  outOfStockOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  outOfStockText: {
    color: colors.background.main,
    fontSize: 8,
    fontWeight: '700',
  },
  sizesSection: {
    marginBottom: 32,
  },
  sizesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sizeItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.text.secondary,
    borderRadius: 8,
    backgroundColor: colors.background.main,
    minWidth: 44,
    alignItems: 'center',
  },
  sizeItemSelected: {
    borderColor: '#111827',
    backgroundColor: '#F3F0FF',
  },
  sizeText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
  },
  sizeTextSelected: {
    color: '#111827',
  },
  actionButtonsNew: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.background.main,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 22,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
  },
  editActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelEditButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.canvas,
    borderColor: wardrobePalette.borderStrong,
    borderRadius: 25,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 50,
  },
  cancelEditText: {
    color: wardrobePalette.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  saveDetailsButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.ink,
    borderRadius: 25,
    flex: 1.5,
    justifyContent: 'center',
    minHeight: 50,
  },
  saveDetailsButtonDisabled: {
    backgroundColor: wardrobePalette.silver,
  },
  saveDetailsText: {
    color: wardrobePalette.white,
    fontSize: 15,
    fontWeight: '800',
  },
  expandedContainer: {
    flex: 1,
    backgroundColor: '#111827',
    justifyContent: 'center',
  },
  expandedImage: {
    width,
    height: height - 40,
    backgroundColor: '#111827',
  },
  expandedClose: {
    position: 'absolute',
    top: 58,
    right: 16,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.96)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tryOnPrimaryButton: {
    backgroundColor: '#111827',
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    borderRadius: 25,
    gap: 8,
  },
  tryOnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  tryOnPrimaryIcon: {
    marginRight: 2,
  },
  buyNowButton: {
    backgroundColor: '#111827',
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    borderRadius: 25,
    gap: 8,
  },
  buyNowButtonSecondary: {
    backgroundColor: colors.background.main,
    flex: 1,
    borderWidth: 1,
    borderColor: colors.text.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    borderRadius: 25,
    gap: 8,
  },
  buyNowText: {
    color: colors.background.main,
    fontSize: 16,
    fontWeight: '700',
  },
  buyNowTextSecondary: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  buyNowIcon: {
    marginLeft: 4,
  },
  wardrobeButtonNew: {
    backgroundColor: colors.background.main,
    borderWidth: 1,
    borderColor: colors.text.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 8,
    gap: 8,
  },
  wardrobeTextNew: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  viewMoreButton: {
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 8,
    gap: 8,
  },
  viewMoreText: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '600',
  },

  // Legacy styles (keeping for compatibility)
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  content: {
    flex: 1,
  },
  imagePlaceholder: {
    width: width,
    height: width * 1.2,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background.off,
  },
  placeholderText: {
    marginTop: 8,
  },
  aiIndicators: {
    position: 'absolute',
    top: 16,
    left: 16,
    gap: 8,
  },
  qualityBadge: {
    backgroundColor: '#111827',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  qualityBadgeGreen: {
    backgroundColor: '#10B981',
  },
  qualityText: {
    color: colors.background.main,
    fontSize: 10,
    fontWeight: '600',
  },
  sourceIndicator: {
    position: 'absolute',
    top: 16,
    right: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  webSource: {
    backgroundColor: '#111827',
  },
  sourceText: {
    color: colors.background.main,
    fontSize: 10,
    fontWeight: '600',
  },
  discountBadge: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  discountText: {
    color: colors.background.main,
    fontWeight: '700',
  },
  brand: {
    marginBottom: 4,
    fontSize: 14,
    fontWeight: '500',
  },
  title: {
    marginBottom: 12,
    lineHeight: 28,
  },
  description: {
    marginBottom: 16,
    lineHeight: 20,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  starsContainer: {
    flexDirection: 'row',
    gap: 2,
  },
  ratingText: {
    fontWeight: '500',
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    gap: 8,
  },
  price: {
    color: '#111827',
  },
  originalPrice: {
    textDecorationLine: 'line-through',
    color: colors.text.secondary,
  },
  aiInsights: {
    backgroundColor: colors.background.off,
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
  },
  aiTitle: {
    fontWeight: '600',
    marginBottom: 12,
  },
  scoreContainer: {
    gap: 12,
  },
  scoreItem: {
    gap: 4,
  },
  scoreBar: {
    height: 6,
    backgroundColor: colors.background.main,
    borderRadius: 3,
    overflow: 'hidden',
  },
  scoreFill: {
    height: '100%',
    backgroundColor: '#111827',
    borderRadius: 3,
  },
  actionButtons: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    gap: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 6,
  },
  saveButton: {
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: '#111827',
  },
  savedButton: {
    backgroundColor: '#111827',
  },
  wardrobeButton: {
    backgroundColor: '#10B981',
  },
  tryOnButton: {
    backgroundColor: '#111827',
  },
  actionText: {
    fontWeight: '600',
    color: '#111827',
  },
  savedText: {
    color: colors.background.main,
  },
  actionTextWhite: {
    fontWeight: '600',
    color: colors.background.main,
  },
  // New styles for enrichment features
  imageNavigation: {
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  featuresSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontWeight: '600',
    marginBottom: 8,
    color: colors.text.primary,
  },
  featureItem: {
    marginBottom: 4,
  },
  featureText: {
    color: colors.text.secondary,
    lineHeight: 18,
  },
  optionsSection: {
    marginBottom: 16,
  },
  optionGroup: {
    marginBottom: 12,
  },
  optionLabel: {
    fontWeight: '600',
    marginBottom: 6,
    color: colors.text.primary,
  },
  optionItems: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  colorOption: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.background.off,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  sizeOption: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.background.off,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  optionText: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '500',
  },
});
