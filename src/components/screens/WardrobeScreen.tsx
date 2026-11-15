import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { haptics } from '../../lib/haptics';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  RouteProp,
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import { BlurView } from 'expo-blur';
import { AlertTriangle, Plus, RotateCcw, X } from 'lucide-react-native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';

import { wardrobePalette } from '../../constants/wardrobePalette';
import { useAuth } from '../../contexts/AuthContext';
import { useWardrobeImport } from '../../contexts/WardrobeImportContext';
import {
  countWardrobeFilters,
  createEmptyWardrobeFilters,
  deriveVisibleWardrobeItems,
  getWardrobeFilterOptions,
  normalizeWardrobeItem,
  applyWardrobeDetailsUpdate,
  type WardrobeFilters,
  type WardrobeItemViewModel,
  type WardrobeSort,
} from '../../features/wardrobe/wardrobeLibrary';
import type { WardrobeImportEntry } from '../../features/wardrobe/wardrobeImportQueue';
import { buildFullImagePreparationRequest } from '../../services/garmentPreparationModel';
import type { CategoryType } from '../../services/itemCategorizationService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { wardrobeBulkService } from '../../services/wardrobeBulkService';
import { wardrobeItemDetailsService } from '../../services/wardrobeItemDetailsService';
import {
  mergeBrandNames,
  type WardrobeDetailsUpdate,
} from '../../features/wardrobe/wardrobeItemDetails';
import { getBrandsCached } from '../../lib/services/brandsService';
import type { RootTabParamList } from '../../types/navigation';
import FeatureTip from '../tutorial/FeatureTip';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { WardrobeAddFlow } from '../wardrobe/WardrobeAddFlow';
import { WardrobeBulkActions } from '../wardrobe/WardrobeBulkActions';
import { WardrobeControls } from '../wardrobe/WardrobeControls';
import { WardrobeFilterSheet } from '../wardrobe/WardrobeFilterSheet';
import { WardrobeItemCard } from '../wardrobe/WardrobeItemCard';
import { stylistBackfillService } from '../../services/stylistBackfillService';
import { stylistEditorDefaults } from '../../features/stylist/attributes/editorDefaults';
import { needsStylistReview } from '../../features/wardrobe/needsReview';

const REVEAL_DURATION = 600;

const toVisibleCategory = (category: CategoryType): string => (
  category === 'footwear' ? 'shoes' : category
);

function PendingItemCard({
  item,
  onRetry,
  onDismiss,
}: {
  item: WardrobeImportEntry;
  onRetry: (importId: string) => void;
  onDismiss: (importId: string) => void;
}) {
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const glowOpacity = useRef(new Animated.Value(0)).current;
  const isProcessing = ['queued', 'uploading', 'saving', 'identifying'].includes(item.status);
  const progressLabel = item.status === 'queued'
    ? 'Waiting to add'
    : item.status === 'identifying'
      ? 'Identifying item'
      : item.status === 'saving'
        ? 'Saving to wardrobe'
        : 'Uploading photo';

  useEffect(() => {
    if (item.status === 'completed') {
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: REVEAL_DURATION,
        useNativeDriver: true,
      }).start();
    }
  }, [item.status, overlayOpacity]);

  useEffect(() => {
    if (!isProcessing) return undefined;
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(glowOpacity, { toValue: 1, duration: 1100, useNativeDriver: true }),
      Animated.timing(glowOpacity, { toValue: 0, duration: 1100, useNativeDriver: true }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [glowOpacity, isProcessing]);

  const borderColor = glowOpacity.interpolate({
    inputRange: [0, 1],
    outputRange: [wardrobePalette.border, wardrobePalette.ink],
  });

  return (
    <Animated.View style={[styles.pendingCard, { borderColor }]}>
      <Image source={{ uri: item.asset.uri }} style={styles.pendingImage} resizeMode="contain" />
      <Animated.View style={[styles.pendingOverlay, { opacity: overlayOpacity }]}>
        <BlurView intensity={76} tint="dark" style={StyleSheet.absoluteFill} />
        {isProcessing ? (
          <View style={styles.pendingContent}>
            <ActivityIndicator color={wardrobePalette.white} />
            <Text style={styles.pendingText}>{progressLabel}</Text>
          </View>
        ) : null}
        {item.status === 'failed' ? (
          <View style={styles.pendingContent}>
            <AlertTriangle color={wardrobePalette.danger} size={20} />
            <Text style={styles.pendingText}>Could not add item</Text>
            <View style={styles.pendingActions}>
              <TouchableOpacity style={styles.retryButton} onPress={() => onRetry(item.importId)}>
                <RotateCcw color={wardrobePalette.white} size={13} />
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dismissButton}
                onPress={() => onDismiss(item.importId)}
                accessibilityLabel="Dismiss failed wardrobe item"
              >
                <X color={wardrobePalette.white} size={15} />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

function LoadingGrid() {
  return (
    <View style={styles.loadingGrid}>
      {[0, 1, 2, 3].map(index => (
        <View key={index} style={styles.skeletonCard}>
          <View style={styles.skeletonImage} />
          <View style={styles.skeletonLine} />
          <View style={styles.skeletonLineShort} />
        </View>
      ))}
    </View>
  );
}

export default function WardrobeScreen() {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootTabParamList, 'Wardrobe'>>();
  const { user: authUser } = useAuth();
  const {
    entries: pendingItems,
    batchSummaries,
    activeCount,
    persistenceRevision,
    enqueue,
    retry,
    dismiss,
    dismissBatchSummary,
  } = useWardrobeImport();

  const [wardrobeItems, setWardrobeItems] = useState<WardrobeItemViewModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [filters, setFilters] = useState<WardrobeFilters>(createEmptyWardrobeFilters);
  const [sort, setSort] = useState<WardrobeSort>('newest');
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busyAction, setBusyAction] = useState<'category' | 'favorite' | 'delete' | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const [addFlowVisible, setAddFlowVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [selectedDetailsItem, setSelectedDetailsItem] = useState<WardrobeItemViewModel | null>(null);
  const [catalogBrandNames, setCatalogBrandNames] = useState<string[]>([]);

  const pendingRemovalTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const importRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stylistBackfillStartedRef = useRef(false);

  const loadItems = useCallback(async () => {
    if (!authUser?.id) {
      setWardrobeItems([]);
      setLoadError(null);
      setLoading(false);
      return;
    }

    try {
      setLoadError(null);
      const loadedItems = await searchItemToWardrobeService.getWardrobeItems(authUser.id);
      setWardrobeItems(loadedItems.map(normalizeWardrobeItem));
      // Tag older items with stylist attributes (text-only, capped per run, each item once).
      if (!stylistBackfillStartedRef.current) {
        stylistBackfillStartedRef.current = true;
        void stylistBackfillService.run(loadedItems);
      }
    } catch {
      setLoadError('Unable to refresh your wardrobe. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [authUser?.id]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    void loadItems();
  }, [loadItems]));

  useEffect(() => {
    if (route.params?.refreshToken) void loadItems();
  }, [loadItems, route.params?.refreshToken]);

  useEffect(() => {
    const timers = pendingRemovalTimers.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
      if (importRefreshTimer.current) clearTimeout(importRefreshTimer.current);
    };
  }, []);

  // Items whose dressiness/warmth/gender Gem is unsure about.
  const [reviewOnly, setReviewOnly] = useState(false);
  const reviewCount = useMemo(
    () => wardrobeItems.filter(item => needsStylistReview(item.raw)).length,
    [wardrobeItems],
  );
  useEffect(() => {
    if (reviewOnly && reviewCount === 0) setReviewOnly(false);
  }, [reviewCount, reviewOnly]);

  const visibleItems = useMemo(() => {
    const derived = deriveVisibleWardrobeItems(wardrobeItems, {
      query,
      category: selectedCategory,
      filters,
      sort,
    });
    return reviewOnly ? derived.filter(item => needsStylistReview(item.raw)) : derived;
  }, [filters, query, reviewOnly, selectedCategory, sort, wardrobeItems]);

  const availableFilters = useMemo(
    () => getWardrobeFilterOptions(wardrobeItems),
    [wardrobeItems],
  );

  // Brand autocomplete only needs the list once an item is opened.
  useEffect(() => {
    if (!selectedProduct || catalogBrandNames.length > 0) return;
    let cancelled = false;
    getBrandsCached()
      .then(brands => {
        if (!cancelled) setCatalogBrandNames(mergeBrandNames(brands.map(brand => brand['Brand Name'])));
      })
      .catch(() => {
        // Suggestions still come from the wardrobe's own brands.
      });
    return () => {
      cancelled = true;
    };
  }, [catalogBrandNames.length, selectedProduct]);

  const brandSuggestions = useMemo(
    () => mergeBrandNames(catalogBrandNames, wardrobeItems.map(item => item.brand)),
    [catalogBrandNames, wardrobeItems],
  );
  const activeFilterCount = useMemo(() => countWardrobeFilters(filters), [filters]);
  const visibleIds = useMemo(() => new Set(visibleItems.map(item => item.id)), [visibleItems]);

  useEffect(() => {
    setSelectedIds(previous => {
      const next = new Set([...previous].filter(id => visibleIds.has(id)));
      if (next.size === previous.size && [...next].every(id => previous.has(id))) return previous;
      return next;
    });
  }, [filters, query, selectedCategory, visibleIds]);

  const selectedItems = useMemo(
    () => wardrobeItems.filter(item => selectedIds.has(item.id)),
    [selectedIds, wardrobeItems],
  );
  const allVisibleSelected = visibleItems.length > 0
    && visibleItems.every(item => selectedIds.has(item.id));
  const favoriteMode = selectedItems.length > 0 && selectedItems.every(item => item.isFavorite)
    ? 'unfavorite'
    : selectedItems.length > 0 && selectedItems.every(item => !item.isFavorite)
      ? 'favorite'
      : 'mixed';
  const activeSummaries = batchSummaries.filter(summary => !summary.settled);
  const activeTotal = activeSummaries.reduce((total, summary) => total + summary.total, 0);
  const activeCompleted = activeSummaries.reduce((total, summary) => total + summary.completed, 0);
  const latestSummary = [...batchSummaries]
    .reverse()
    .find(summary => summary.settled && !summary.dismissed);

  useEffect(() => {
    pendingItems.forEach(item => {
      if (item.status !== 'completed' || pendingRemovalTimers.current[item.importId]) return;
      pendingRemovalTimers.current[item.importId] = setTimeout(() => {
        dismiss(item.importId);
        delete pendingRemovalTimers.current[item.importId];
      }, REVEAL_DURATION + 200);
    });
  }, [dismiss, pendingItems]);

  useEffect(() => {
    if (persistenceRevision === 0) return;
    if (importRefreshTimer.current) clearTimeout(importRefreshTimer.current);
    if (activeCount === 0) {
      void loadItems();
      return;
    }
    importRefreshTimer.current = setTimeout(() => void loadItems(), 300);
  }, [activeCount, loadItems, persistenceRevision]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadItems();
    setRefreshing(false);
  }, [loadItems]);

  const cancelSelection = useCallback(() => {
    setSelecting(false);
    setSelectedIds(new Set());
    setBulkError(null);
  }, []);

  const toggleSelection = useCallback((itemId: string) => {
    setSelectedIds(previous => {
      const next = new Set(previous);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds(previous => allVisibleSelected
      ? new Set()
      : new Set(visibleItems.map(item => item.id)));
  }, [allVisibleSelected, visibleItems]);

  const handleItemPress = useCallback((item: WardrobeItemViewModel) => {
    const analysis = item.raw.ai_analysis;
    // Only multi-photo products get a gallery; a single-photo item keeps its one card photo.
    const stored = item.raw.image_urls ?? [];
    const extraPhotos = stored.length > 1 ? stored.filter(url => url !== item.imageUri) : [];
    setSelectedDetailsItem(item);
    setSelectedProduct({
      id: item.id,
      title: item.name,
      brand: item.brand,
      price: item.raw.price != null ? `$${item.raw.price.toFixed(2)}` : undefined,
      image: item.imageUri,
      originalImageUrl: item.originalImageUri || undefined,
      description: item.raw.description || analysis?.description || '',
      url: item.raw.original_url || undefined,
      source: 'wardrobe' as const,
      category: item.category,
      categoryType: item.raw.category_type ?? null,
      attributes: { colors: item.colors, seasons: item.seasons, occasions: item.occasions },
      stylist: stylistEditorDefaults(item.raw),
      enriched: Boolean(analysis) || extraPhotos.length > 0,
      enrichedData: analysis || extraPhotos.length > 0 ? {
        // The card's photo first, then the product's other angles.
        images: [item.imageUri, ...extraPhotos].filter(Boolean),
        features: [
          analysis?.materials?.join(', '),
          analysis?.patterns?.join(', '),
          analysis?.fitType,
          analysis?.seasons?.join(', '),
        ].filter(Boolean) as string[],
        colors: item.colors,
        sizes: [],
      } : undefined,
    });
  }, []);

  const handleRetryStoredPreparation = useCallback(async (item: WardrobeItemViewModel) => {
    if (item.safetyStatus === 'blocked') return;
    await searchItemToWardrobeService.retryWardrobePreparation(item.raw);
    await loadItems();
  }, [loadItems]);

  const handleItemTryOn = useCallback(() => {
    if (!selectedDetailsItem?.imageUri) return;
    const sourceType = selectedDetailsItem.sourceType === 'search' ? 'search' : 'user_upload';
    const preparation = buildFullImagePreparationRequest({
      sourceImageUrl: selectedDetailsItem.originalImageUri || selectedDetailsItem.imageUri,
      sourceTitle: selectedDetailsItem.name,
      sourceType,
      label: selectedDetailsItem.name,
    });
    // Wardrobe items prepared on import already have a completed flat-lay —
    // reuse it so Try On doesn't run (and bill) another conversion job.
    if (selectedDetailsItem.flatLayStatus === 'completed' && selectedDetailsItem.flatLayImageUri) {
      preparation.preparedFlatLayUrl = selectedDetailsItem.flatLayImageUri;
    }
    haptics.tap();
    (navigation as any).navigate('TryOn', { preparation });
    setSelectedProduct(null);
    setSelectedDetailsItem(null);
  }, [navigation, selectedDetailsItem]);

  const handleIndividualFavorite = useCallback(async () => {
    if (!authUser?.id || !selectedDetailsItem) return;
    const nextValue = !selectedDetailsItem.isFavorite;
    const result = await wardrobeBulkService.setFavorite(authUser.id, [selectedDetailsItem.id], nextValue);
    if (result.succeededIds.includes(selectedDetailsItem.id)) {
      setWardrobeItems(previous => previous.map(item => item.id === selectedDetailsItem.id
        ? { ...item, isFavorite: nextValue }
        : item));
      setSelectedDetailsItem(current => current ? { ...current, isFavorite: nextValue } : current);
    }
  }, [authUser?.id, selectedDetailsItem]);

  const handleUpdateItemDetails = useCallback(async (changes: WardrobeDetailsUpdate) => {
    if (!authUser?.id || !selectedDetailsItem) {
      throw new Error('Wardrobe item is no longer available');
    }

    const normalized = await wardrobeItemDetailsService.updateDetails(
      authUser.id,
      selectedDetailsItem.id,
      changes,
    );
    const applyUpdate = (item: WardrobeItemViewModel) => applyWardrobeDetailsUpdate(item, normalized);

    setWardrobeItems(previous => previous.map(item => (
      item.id === selectedDetailsItem.id ? applyUpdate(item) : item
    )));
    setSelectedDetailsItem(current => current ? applyUpdate(current) : current);
    setSelectedProduct((current: any) => current ? {
      ...current,
      title: normalized.title,
      brand: normalized.brand || 'Unknown Brand',
      ...(normalized.category ? {
        category: toVisibleCategory(normalized.category),
        categoryType: normalized.category,
      } : {}),
      ...(normalized.attributes ? { attributes: normalized.attributes } : {}),
      ...(normalized.stylist ? { stylist: { ...current.stylist, ...normalized.stylist } } : {}),
    } : current);

    void loadItems();
  }, [authUser?.id, loadItems, selectedDetailsItem]);

  const handleMoveCategory = useCallback(async (category: CategoryType) => {
    if (!authUser?.id || selectedIds.size === 0) return;
    const ids = [...selectedIds];
    const snapshots = new Map(wardrobeItems.map(item => [item.id, item]));
    const visibleCategory = toVisibleCategory(category);
    setBusyAction('category');
    setBulkError(null);
    setWardrobeItems(previous => previous.map(item => selectedIds.has(item.id)
      ? { ...item, category: visibleCategory, raw: { ...item.raw, category_type: category, category_override: category } }
      : item));

    const result = await wardrobeBulkService.moveCategory(authUser.id, ids, category);
    if (result.failedIds.length > 0) {
      const failed = new Set(result.failedIds);
      setWardrobeItems(previous => previous.map(item => failed.has(item.id)
        ? (snapshots.get(item.id) || item)
        : item));
      setSelectedIds(failed);
      setBulkError(`Could not move ${result.failedIds.length} items. Try again.`);
    } else {
      cancelSelection();
    }
    setBusyAction(null);
  }, [authUser?.id, cancelSelection, selectedIds, wardrobeItems]);

  const handleSetFavorite = useCallback(async (value: boolean) => {
    if (!authUser?.id || selectedIds.size === 0) return;
    const ids = [...selectedIds];
    const snapshots = new Map(wardrobeItems.map(item => [item.id, item.isFavorite]));
    setBusyAction('favorite');
    setBulkError(null);
    setWardrobeItems(previous => previous.map(item => selectedIds.has(item.id)
      ? { ...item, isFavorite: value }
      : item));

    const result = await wardrobeBulkService.setFavorite(authUser.id, ids, value);
    if (result.failedIds.length > 0) {
      const failed = new Set(result.failedIds);
      setWardrobeItems(previous => previous.map(item => failed.has(item.id)
        ? { ...item, isFavorite: snapshots.get(item.id) ?? item.isFavorite }
        : item));
      setSelectedIds(failed);
      setBulkError(`Could not update ${result.failedIds.length} favorites. Try again.`);
    } else {
      cancelSelection();
    }
    setBusyAction(null);
  }, [authUser?.id, cancelSelection, selectedIds, wardrobeItems]);

  const handleBulkDelete = useCallback(async () => {
    if (!authUser?.id || selectedIds.size === 0) return;
    const ids = [...selectedIds];
    setBusyAction('delete');
    setBulkError(null);
    const result = await wardrobeBulkService.removeMemberships(authUser.id, ids);
    const succeeded = new Set(result.succeededIds);
    setWardrobeItems(previous => previous.filter(item => !succeeded.has(item.id)));

    if (result.failedIds.length > 0) {
      setSelectedIds(new Set(result.failedIds));
      setBulkError(`Could not remove ${result.failedIds.length} items. Try again.`);
    } else {
      cancelSelection();
    }
    setBusyAction(null);
  }, [authUser?.id, cancelSelection, selectedIds]);

  const appliedFilterChips = useMemo(() => {
    const chips: Array<{ key: keyof WardrobeFilters; value: string; label: string }> = [];
    filters.categories.forEach(value => chips.push({ key: 'categories', value, label: value }));
    filters.colors.forEach(value => chips.push({ key: 'colors', value, label: value }));
    filters.brands.forEach(value => chips.push({ key: 'brands', value, label: value }));
    filters.seasons.forEach(value => chips.push({ key: 'seasons', value, label: value }));
    filters.occasions.forEach(value => chips.push({ key: 'occasions', value, label: value }));
    if (filters.favoritesOnly) chips.push({ key: 'favoritesOnly', value: 'true', label: 'Favorites' });
    return chips;
  }, [filters]);

  const removeFilterChip = useCallback((key: keyof WardrobeFilters, value: string) => {
    setFilters(current => key === 'favoritesOnly'
      ? { ...current, favoritesOnly: false }
      : { ...current, [key]: (current[key] as string[]).filter(entry => entry !== value) });
  }, []);

  const listHeader = (
    <>
      {loadError ? (
        <View style={styles.loadErrorBanner}>
          <AlertTriangle size={16} color={wardrobePalette.danger} />
          <Text style={styles.loadErrorText}>{loadError}</Text>
          <TouchableOpacity style={styles.loadErrorRetry} onPress={onRefresh}>
            <Text style={styles.loadErrorRetryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {appliedFilterChips.length > 0 ? (
        <View style={styles.appliedFilters}>
          <FlatList
            horizontal
            data={appliedFilterChips}
            keyExtractor={chip => `${chip.key}:${chip.value}`}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.appliedFiltersContent}
            renderItem={({ item: chip }) => (
              <TouchableOpacity
                style={styles.appliedFilterChip}
                onPress={() => removeFilterChip(chip.key, chip.value)}
                accessibilityLabel={`Remove ${chip.label} filter`}
              >
                <Text style={styles.appliedFilterLabel}>{chip.label}</Text>
                <X size={12} color={wardrobePalette.muted} />
              </TouchableOpacity>
            )}
          />
          <TouchableOpacity onPress={() => setFilters(createEmptyWardrobeFilters())} style={styles.clearFiltersButton}>
            <Text style={styles.clearFiltersText}>Clear</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {activeTotal > 0 ? (
        <View style={styles.importProgressBanner}>
          <ActivityIndicator size="small" color={wardrobePalette.ink} />
          <View style={styles.importBannerCopy}>
            <Text style={styles.importBannerTitle}>{`Adding ${activeCompleted} of ${activeTotal}`}</Text>
            <Text style={styles.importBannerBody}>You can keep using Glook while uploads continue.</Text>
          </View>
        </View>
      ) : null}

      {latestSummary ? (
        <View style={styles.importSummaryBanner}>
          <View style={styles.importBannerCopy}>
            <Text style={styles.importBannerTitle}>{`${latestSummary.completed} items added`}</Text>
            {latestSummary.failed > 0 ? (
              <Text style={styles.importBannerBody}>{`${latestSummary.failed} need attention`}</Text>
            ) : (
              <Text style={styles.importBannerBody}>Your wardrobe is up to date.</Text>
            )}
          </View>
          <TouchableOpacity
            style={styles.importBannerDismiss}
            onPress={() => dismissBatchSummary(latestSummary.batchId)}
            accessibilityLabel="Dismiss import summary"
          >
            <X size={16} color={wardrobePalette.ink} />
          </TouchableOpacity>
        </View>
      ) : null}

      {reviewCount > 0 ? (
        <TouchableOpacity
          style={styles.importSummaryBanner}
          onPress={() => setReviewOnly(current => !current)}
          accessibilityRole="button"
          accessibilityState={{ selected: reviewOnly }}
          accessibilityLabel={reviewOnly ? 'Show the whole wardrobe' : 'Show items that need a quick check'}
        >
          <View style={styles.importBannerCopy}>
            <Text style={styles.importBannerTitle}>
              {reviewOnly
                ? 'Showing items to check'
                : reviewCount === 1 ? '1 item needs a quick check' : `${reviewCount} items need a quick check`}
            </Text>
            <Text style={styles.importBannerBody}>
              {reviewOnly
                ? 'Tap an item to confirm it, or tap here to see everything.'
                : 'Confirm dressiness and warmth so Gem styles them correctly.'}
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}

      {pendingItems.length > 0 ? (
        <View style={styles.pendingGrid}>
          {pendingItems.map(item => (
            <PendingItemCard
              key={item.importId}
              item={item}
              onRetry={() => retry(item.importId)}
              onDismiss={() => dismiss(item.importId)}
            />
          ))}
        </View>
      ) : null}
    </>
  );

  const renderEmpty = () => {
    if (loading) return <LoadingGrid />;
    if (wardrobeItems.length === 0) {
      return (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEyebrow}>YOUR COLLECTION STARTS HERE</Text>
          <Text style={styles.emptyTitle}>Build a wardrobe you can actually find.</Text>
          <Text style={styles.emptyBody}>Add your first garment to unlock categories, filters, and styling.</Text>
          <TouchableOpacity style={styles.emptyButton} onPress={() => setAddFlowVisible(true)}>
            <Text style={styles.emptyButtonText}>Add your first item</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.emptyState}>
        <Text style={styles.emptyEyebrow}>NO MATCHES</Text>
        <Text style={styles.emptyTitle}>Nothing fits this view.</Text>
        <Text style={styles.emptyBody}>Clear part of your search or filters to bring garments back.</Text>
        <View style={styles.emptyActions}>
          {query ? (
            <TouchableOpacity style={styles.secondaryEmptyButton} onPress={() => setQuery('')}>
              <Text style={styles.secondaryEmptyText}>Clear Search</Text>
            </TouchableOpacity>
          ) : null}
          {activeFilterCount > 0 || selectedCategory !== 'all' ? (
            <TouchableOpacity
              style={styles.emptyButton}
              onPress={() => {
                setFilters(createEmptyWardrobeFilters());
                setSelectedCategory('all');
              }}
            >
              <Text style={styles.emptyButtonText}>Clear Filters</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <WardrobeControls
        totalCount={wardrobeItems.length}
        query={query}
        category={selectedCategory}
        activeFilterCount={activeFilterCount}
        sort={sort}
        selecting={selecting}
        allVisibleSelected={allVisibleSelected}
        onQueryChange={setQuery}
        onCategoryChange={(next: string) => {
          if (next !== selectedCategory) haptics.tick();
          setSelectedCategory(next);
        }}
        onSortChange={setSort}
        onOpenFilters={() => setFilterSheetVisible(true)}
        onStartSelection={() => setSelecting(true)}
        onCancelSelection={cancelSelection}
        onToggleSelectAll={toggleSelectAll}
      />

      <FlatList
        data={visibleItems}
        keyExtractor={item => item.id}
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.gridContent}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={<View style={{ height: Math.max(insets.bottom, 16) + 100 }} />}
        refreshControl={(
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={wardrobePalette.ink}
            colors={[wardrobePalette.ink]}
          />
        )}
        renderItem={({ item }) => (
          <WardrobeItemCard
            item={item}
            selecting={selecting}
            selected={selectedIds.has(item.id)}
            onPress={handleItemPress}
            onLongPress={selectedItem => {
              setSelecting(true);
              setSelectedIds(new Set([selectedItem.id]));
            }}
            onToggleSelection={toggleSelection}
            onRetryPreparation={handleRetryStoredPreparation}
          />
        )}
        showsVerticalScrollIndicator={false}
        extraData={selectedIds}
      />

      {/* Floating Add: stays put over the grid while it scrolls; hidden while selecting (the bulk bar takes the bottom). */}
      {!selecting ? (
        <TouchableOpacity
          style={[styles.addFab, { bottom: tabBarHeight + 16 }]}
          onPress={() => {
            haptics.tap();
            setAddFlowVisible(true);
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Add item"
        >
          <Plus size={26} color={wardrobePalette.white} strokeWidth={2.5} />
        </TouchableOpacity>
      ) : null}

      <WardrobeAddFlow
        visible={addFlowVisible}
        onClose={() => setAddFlowVisible(false)}
        onEnqueue={enqueue}
      />

      <WardrobeFilterSheet
        visible={filterSheetVisible}
        applied={filters}
        available={availableFilters}
        onClose={() => setFilterSheetVisible(false)}
        onApply={setFilters}
      />

      <WardrobeBulkActions
        selectedCount={selectedIds.size}
        favoriteMode={favoriteMode}
        busyAction={busyAction}
        error={bulkError}
        onMoveCategory={handleMoveCategory}
        onSetFavorite={handleSetFavorite}
        onDelete={handleBulkDelete}
        onDismissError={() => setBulkError(null)}
      />

      {selectedProduct ? (
        <ProductPreviewModal
          visible
          onClose={() => {
            setSelectedProduct(null);
            setSelectedDetailsItem(null);
          }}
          product={selectedProduct}
          isSaved={selectedDetailsItem?.isFavorite === true}
          onSave={handleIndividualFavorite}
          onUpdateDetails={handleUpdateItemDetails}
          brandSuggestions={brandSuggestions}
          onTryOn={selectedDetailsItem?.imageUri ? handleItemTryOn : undefined}
          onShare={() => undefined}
          hideBuyNowButton
          hideAddToWardrobeButton
          hidePrice
        />
      ) : null}

      <FeatureTip id="tip_wardrobe_add" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: wardrobePalette.canvas, flex: 1 },
  gridContent: { paddingHorizontal: 14, paddingTop: 12 },
  gridRow: { gap: 10, marginBottom: 14 },
  pendingGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  pendingCard: { aspectRatio: 0.75, backgroundColor: wardrobePalette.surface, borderRadius: 14, borderWidth: 2, maxWidth: '49%', overflow: 'hidden', width: '48.5%' },
  pendingImage: { height: '100%', width: '100%' },
  pendingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  pendingContent: { alignItems: 'center', gap: 8, padding: 10 },
  pendingText: { color: wardrobePalette.white, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  pendingActions: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  retryButton: { alignItems: 'center', backgroundColor: wardrobePalette.ink, borderRadius: 14, flexDirection: 'row', gap: 4, minHeight: 32, paddingHorizontal: 11 },
  retryText: { color: wardrobePalette.white, fontSize: 10, fontWeight: '800' },
  dismissButton: { alignItems: 'center', borderColor: wardrobePalette.silver, borderRadius: 14, borderWidth: 1, height: 32, justifyContent: 'center', width: 32 },
  importProgressBanner: { alignItems: 'center', backgroundColor: wardrobePalette.surface, borderColor: wardrobePalette.border, borderRadius: 13, borderWidth: 1, flexDirection: 'row', gap: 10, marginBottom: 10, minHeight: 54, paddingHorizontal: 13 },
  importSummaryBanner: { alignItems: 'center', backgroundColor: wardrobePalette.surfaceMuted, borderColor: wardrobePalette.borderStrong, borderRadius: 13, borderWidth: 1, flexDirection: 'row', gap: 10, marginBottom: 10, minHeight: 54, paddingHorizontal: 13 },
  importBannerCopy: { flex: 1 },
  importBannerTitle: { color: wardrobePalette.ink, fontSize: 12, fontWeight: '800' },
  importBannerBody: { color: wardrobePalette.muted, fontSize: 10, marginTop: 2 },
  importBannerDismiss: { alignItems: 'center', height: 40, justifyContent: 'center', width: 40 },
  loadErrorBanner: { alignItems: 'center', backgroundColor: wardrobePalette.dangerSurface, borderColor: wardrobePalette.dangerBorder, borderRadius: 13, borderWidth: 1, flexDirection: 'row', gap: 7, marginBottom: 10, minHeight: 46, paddingHorizontal: 11 },
  loadErrorText: { color: wardrobePalette.dangerDark, flex: 1, fontSize: 10, fontWeight: '600' },
  loadErrorRetry: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 5 },
  loadErrorRetryText: { color: wardrobePalette.dangerDark, fontSize: 11, fontWeight: '800' },
  appliedFilters: { alignItems: 'center', flexDirection: 'row', marginBottom: 10, marginHorizontal: -14 },
  appliedFiltersContent: { gap: 7, paddingLeft: 14 },
  appliedFilterChip: { alignItems: 'center', backgroundColor: wardrobePalette.surfaceMuted, borderRadius: 15, flexDirection: 'row', gap: 5, minHeight: 32, paddingHorizontal: 11 },
  appliedFilterLabel: { color: wardrobePalette.muted, fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  clearFiltersButton: { justifyContent: 'center', minHeight: 36, paddingHorizontal: 14 },
  clearFiltersText: { color: wardrobePalette.ink, fontSize: 11, fontWeight: '800' },
  loadingGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  skeletonCard: { backgroundColor: wardrobePalette.white, borderRadius: 14, minHeight: 255, paddingBottom: 12, width: '48.5%' },
  skeletonImage: { backgroundColor: wardrobePalette.surfaceMuted, borderTopLeftRadius: 14, borderTopRightRadius: 14, height: 178 },
  skeletonLine: { backgroundColor: wardrobePalette.surfaceMuted, borderRadius: 4, height: 10, marginLeft: 11, marginTop: 12, width: '68%' },
  skeletonLineShort: { backgroundColor: wardrobePalette.surfaceMuted, borderRadius: 4, height: 8, marginLeft: 11, marginTop: 7, width: '45%' },
  emptyState: { alignItems: 'center', paddingHorizontal: 30, paddingTop: 64 },
  emptyEyebrow: { color: wardrobePalette.subtle, fontSize: 9, fontWeight: '800', letterSpacing: 1.3 },
  emptyTitle: { color: wardrobePalette.ink, fontSize: 24, fontWeight: '700', letterSpacing: -0.6, lineHeight: 29, marginTop: 8, textAlign: 'center' },
  emptyBody: { color: wardrobePalette.muted, fontSize: 13, lineHeight: 19, marginTop: 9, textAlign: 'center' },
  emptyActions: { flexDirection: 'row', gap: 9, marginTop: 20 },
  emptyButton: { alignItems: 'center', backgroundColor: wardrobePalette.ink, borderRadius: 15, justifyContent: 'center', marginTop: 20, minHeight: 48, paddingHorizontal: 18 },
  emptyButtonText: { color: wardrobePalette.white, fontSize: 13, fontWeight: '800' },
  secondaryEmptyButton: { alignItems: 'center', borderColor: wardrobePalette.border, borderRadius: 15, borderWidth: 1, justifyContent: 'center', marginTop: 20, minHeight: 48, paddingHorizontal: 18 },
  secondaryEmptyText: { color: wardrobePalette.muted, fontSize: 13, fontWeight: '700' },
  addFab: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.ink,
    borderRadius: 28,
    elevation: 6,
    height: 56,
    justifyContent: 'center',
    position: 'absolute',
    right: 20,
    shadowColor: wardrobePalette.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    width: 56,
  },
});
