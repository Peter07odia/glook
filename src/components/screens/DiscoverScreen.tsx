import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { wardrobeSaveItemFrom } from '../../services/wardrobeSavePayload';
import { haptics } from '../../lib/haptics';
import {
  Dimensions,
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { Heart, Search as SearchIcon, Sparkles, SlidersHorizontal } from 'lucide-react-native';

import HotspotImageView from '../ui/HotspotImageView';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import ProductBrand from '../ui/ProductBrand';
import { formatProductPrice, getProductBrand } from '../ui/productPresentation';
import { shouldEnableHotspotInspection } from '../ui/inspectorState';
import Toast from '../ui/Toast';
import { AppText, Heading } from '../ui/Typography';
import { DiscoverMasonrySkeleton, LoadingStateBlock } from '../ui/FashionLoader';
import { colors } from '../../constants/colors';
import { getDiscoverCategories, DiscoverCategory } from '../../services/discoverFeedService';
import { useUserStore } from '../../lib/store/userStore';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { savedItemsService } from '../../services/savedItemsService';
import type { SearchResult } from '../../services/search';
import {
  DEFAULT_MASONRY_ASPECT_RATIO,
  resolveMasonryAspectRatio,
  splitMasonryColumns,
} from './discoverMasonryLayout';
import { useCatalogDiscovery } from './useCatalogDiscovery';
import { getVisibleDiscoverTabs, getDiscoverTabLabel } from '../../lib/discoverPresentation';
import { EMPTY_CATALOG_FILTERS, type CatalogFilters } from '../../lib/catalogDiscovery';
import CatalogFilterSheet from '../ui/CatalogFilterSheet';
import { catalogBrowseService } from '../../services/catalogBrowseService';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const COLUMN_GAP = 10;
const SIDE_PADDING = 16;

const SCROLL_REVEAL_THRESHOLD = 400;
const CARD_WIDTH = (SCREEN_WIDTH - SIDE_PADDING * 2 - COLUMN_GAP) / 2;


type FeedItem = SearchResult;
type DiscoverTab = DiscoverCategory | 'new arrivals' | 'accessories';

export default function DiscoverScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const topInset = insets.top || initialWindowMetrics?.insets.top || 0;
  const isFocused = useIsFocused();
  const tabBarHeight = useBottomTabBarHeight();

  const [activeCategory, setActiveCategory] = useState<DiscoverTab>('new arrivals');
  const [refreshing, setRefreshing] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const profile = useUserStore((state) => state.user);
  const defaultDepartment = profile?.gender === 'female' ? 'women' : profile?.gender === 'male' ? 'men' : 'all';
  const [departmentOverride, setDepartmentOverride] = useState(false);
  const [filters, setFilters] = useState<CatalogFilters>(() => ({ ...EMPTY_CATALOG_FILTERS, department: defaultDepartment }));
  useEffect(() => {
    if (!departmentOverride) setFilters(current => current.department === defaultDepartment ? current : {...current, department: defaultDepartment});
  }, [defaultDepartment, departmentOverride]);
  const changeFilters = useCallback((next: CatalogFilters) => {
    if (next.department !== filters.department) setDepartmentOverride(true);
    setFilters(next);
  }, [filters.department]);
  const categories = useMemo<DiscoverTab[]>(() => getVisibleDiscoverTabs(getDiscoverCategories(null)), []);
  const arrivals = useCatalogDiscovery(activeCategory, filters, profile?.brands, {active:isFocused, userKey:profile?.id || 'guest'});

  // Keep navigation on a supported catalog category if the rail changes.
  useEffect(() => {
    if (!categories.includes(activeCategory)) {
      setActiveCategory('trending');
    }
  }, [categories, activeCategory]);

  const [previewProduct, setPreviewProduct] = useState<FeedItem | null>(null);
  const [likedItemIds, setLikedItemIds] = useState<Set<string>>(() => new Set());
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<'success' | 'error' | 'warning' | 'info'>('success');

  const showToast = useCallback((
    message: string,
    type: 'success' | 'error' | 'warning' | 'info' = 'success',
  ) => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  }, []);

  // Hydrate the liked set from the local favorites store so hearts render
  // filled for items the user already liked (across sessions/screens).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const items = await savedItemsService.getSavedItems();
        if (!cancelled) setLikedItemIds(new Set(items.map((i) => i.id)));
      } catch (err) {
        console.warn('DiscoverScreen: liked items load failed', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await arrivals.refresh(); } finally { setRefreshing(false); }
  }, [arrivals.refresh]);
  const activeItems = arrivals.items;
  const masonryColumns = useMemo(() => splitMasonryColumns(activeItems), [activeItems]);
  const handleFeedScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentSize.height - contentOffset.y - layoutMeasurement.height < SCROLL_REVEAL_THRESHOLD && arrivals.hasMore) arrivals.loadMore();
  }, [arrivals.hasMore, arrivals.loadMore]);
  const handleImagePress = useCallback((item: FeedItem) => {
    setPreviewProduct(item);
    void catalogBrowseService.getFullProduct(item).then(full => setPreviewProduct(current => current?.id === item.id ? full : current))
      .catch(() => showToast('Additional photos could not load. Please try again.', 'warning'));
  }, [showToast]);

  const handleTryOnPress = useCallback((item: FeedItem) => {
    haptics.tap();
    (navigation as any).navigate('Main', {
      screen: 'TryOn',
      params: {
        product: {
          id: item.id,
          title: item.title,
          image: item.image,
          brand: item.brand,
          price: item.price,
          url: item.url,
          description: item.description,
          enrichedData: item.enrichedData,
        },
      },
    });
  }, [navigation]);

  const handleLikePress = useCallback(async (item: FeedItem) => {
    haptics.tap();
    // Optimistically flip the heart, then persist. Toggling in place keeps the
    // user on the feed — no navigation, matching add-to-wardrobe behavior.
    setLikedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });

    try {
      const fullItem = await catalogBrowseService.getFullProduct(item);
      const persisted = await savedItemsService.toggleItemSaved({
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        currency: item.catalog?.currency || item.currency,
        catalog: fullItem.catalog,
        image: item.image,
        source: 'web',
        productSource: item.source,
        url: item.url,
        description: fullItem.description,
        enriched: fullItem.enriched,
        enrichedData: fullItem.enrichedData,
        savedAt: new Date().toISOString(),
      });
      if (!persisted) throw new Error('Unable to save Discover like');
    } catch (err) {
      console.warn('DiscoverScreen: like toggle failed', err);
      // Revert the optimistic change if persistence failed.
      setLikedItemIds((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) {
          next.delete(item.id);
        } else {
          next.add(item.id);
        }
        return next;
      });
    }
  }, []);

  const handleAddToWardrobePress = useCallback(async (item: FeedItem) => {
    try {
      // The full product carries every photo; the feed card may hold only the first.
      const full = await catalogBrowseService.getFullProduct(item).catch(() => item);
      const result = await searchItemToWardrobeService.saveToWardrobe(wardrobeSaveItemFrom(full));

      if (result.success) {
        // Close only the preview. Discover itself stays mounted, preserving
        // the active category and the user's exact feed position.
        setPreviewProduct(null);
        showToast('✓ added to wardrobe.', 'success');
        return;
      }

      if (result.message.toLowerCase().includes('already in wardrobe')) {
        setPreviewProduct(null);
        showToast(`“${item.title}” is already in your Wardrobe`, 'info');
        return;
      }

      showToast(result.message || 'Unable to add this item to Wardrobe', 'error');
    } catch (error) {
      console.warn('DiscoverScreen: add to wardrobe failed', error);
      showToast('Unable to add this item to Wardrobe. Please try again.', 'error');
    }
  }, [showToast]);

  const openSearchModal = useCallback(() => {
    (navigation as any).navigate('SearchScreen', { mode: 'search' });
  }, [navigation]);

  return (
    <View style={[styles.container, { paddingTop: topInset }]}>
      {/* "Search styles and pieces" bar */}
      <View style={styles.headerRow}>
        <View style={styles.searchBar}>
          <TouchableOpacity style={styles.searchTrigger} activeOpacity={0.85} onPress={openSearchModal} accessibilityRole="button" accessibilityLabel="Search styles and pieces">
            <SearchIcon size={18} color={colors.text.secondary} />
            <AppText variant="body" color="secondary" style={styles.searchPlaceholder}>Search styles and pieces</AppText>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open product filters" onPress={() => setFiltersOpen(true)} style={styles.searchFilter}>
            <SlidersHorizontal size={18} color={filters.brands.length || filters.colors.length || filters.styles.length || filters.shoeTypes?.length || filters.priceBracket !== 'all' || filters.department !== 'all' ? colors.text.primary : colors.text.secondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Category chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={styles.chipRow}
      >
        {categories.map((cat) => {
          const isActive = cat === activeCategory;
          return (
            <TouchableOpacity
              key={cat}
              accessibilityRole="button"
              accessibilityLabel={getDiscoverTabLabel(cat)}
              accessibilityState={{ selected: isActive }}
              activeOpacity={0.85}
              onPress={() => { if (cat !== activeCategory) haptics.tick(); setActiveCategory(cat); if(cat !== 'shoes')setFilters(current => current.shoeTypes?.length ? {...current,shoeTypes:[]} : current); }}
              style={[styles.chip, isActive && styles.chipActive]}
            >
              {/* Plain Text avoids AppText's fixed lineHeight (20) which
                  was clipping descenders. */}
              <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                {getDiscoverTabLabel(cat)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {activeCategory === 'trending' ? <Text style={styles.trendCaption}>Retailer bestsellers & trending picks</Text> : null}
      <CatalogFilterSheet visible={filtersOpen} value={filters} defaultDepartment={defaultDepartment} facets={arrivals.facets} count={arrivals.total} onChange={changeFilters} onClose={() => setFiltersOpen(false)} />

      {/* Feed */}
      <ScrollView
        key={`${activeCategory}:${JSON.stringify(filters)}`}
        contentContainerStyle={[styles.feedContent, { paddingBottom: tabBarHeight + 16 }]}
        showsVerticalScrollIndicator={false}
        onScroll={handleFeedScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} colors={[colors.primary]} />
        }
      >
        {arrivals.loading && activeItems.length === 0 ? (
          <LoadingStateBlock message="Loading fresh finds...">
            <DiscoverMasonrySkeleton />
          </LoadingStateBlock>
        ) : activeItems.length > 0 ? (
          <View style={styles.masonryRow}>
            {masonryColumns.map((column, index) => (
              <View key={`masonry-column-${index}`} style={styles.masonryColumn}>
                {column.map((item) => (
                  <DiscoverMasonryCard
                    key={item.id}
                    item={item}
                    onImagePress={handleImagePress}
                    onLikePress={handleLikePress}
                    isLiked={likedItemIds.has(item.id)}
                  />
                ))}
              </View>
            ))}
          </View>
        ) : arrivals.loading ? null : (
          <View style={styles.empty}>
            <Sparkles size={32} color={colors.text.secondary} />
            <Heading level={4} style={styles.emptyTitle}>
              {arrivals.error ? 'Let’s try that again' : 'No items match these filters'}
            </Heading>
            <AppText variant="small" color="secondary" style={styles.emptyCopy}>
              {arrivals.error || 'Adjust your filters or explore another category.'}
            </AppText>
          </View>
        )}
        {arrivals.error ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry For You" onPress={() => void arrivals.refresh()} style={styles.catalogFooter}><AppText variant="small">Try again</AppText></TouchableOpacity> : null}
        {arrivals.loadingMore ? <View style={styles.catalogFooter}><AppText variant="small" color="secondary">Loading more styles…</AppText></View> : null}
        {activeItems.length > 0 && !arrivals.hasMore && !arrivals.loading && !arrivals.error ? <View style={styles.catalogFooter}><AppText variant="small" color="secondary">You’re all caught up with these styles.</AppText></View> : null}
      </ScrollView>

      {previewProduct ? (
        <ProductPreviewModal
          onSelectSimilar={handleImagePress}
          visible
          product={{
            id: previewProduct.id,
            title: previewProduct.title,
            brand: previewProduct.brand,
            price: previewProduct.price,
            currency: previewProduct.currency,
            catalog: previewProduct.catalog,
            image: previewProduct.image,
            hotspotImage: previewProduct.hotspotImage,
            hotspotSource: previewProduct.hotspotSource,
            originalImageUrl: previewProduct.originalImageUrl,
            url: previewProduct.url,
            description: previewProduct.description,
            enriched: previewProduct.enriched,
            enrichedData: previewProduct.enrichedData,
            source: previewProduct.source || 'web',
          }}
          onClose={() => setPreviewProduct(null)}
          enableHotspotInspection={shouldEnableHotspotInspection(previewProduct)}
          isSaved={likedItemIds.has(previewProduct.id)}
          onSave={() => void handleLikePress(previewProduct)}
          onTryOn={() => {
            setPreviewProduct(null);
            handleTryOnPress(previewProduct);
          }}
          onAddToWardrobe={() => {
            void handleAddToWardrobePress(previewProduct);
          }}
        />
      ) : null}

      <Toast
        visible={toastVisible}
        message={toastMessage}
        type={toastType}
        onHide={() => setToastVisible(false)}
      />
    </View>
  );
}

function DiscoverMasonryCard({
  item,
  onImagePress,
  onLikePress,
  isLiked,
}: {
  item: FeedItem;
  onImagePress: (item: FeedItem) => void;
  onLikePress: (item: FeedItem) => void;
  isLiked: boolean;
}) {
  const [aspectRatio, setAspectRatio] = useState(DEFAULT_MASONRY_ASPECT_RATIO);
  const handleNaturalSizeResolved = useCallback((width: number, height: number) => {
    setAspectRatio(resolveMasonryAspectRatio(width, height));
  }, []);

  // Lifestyle items open inspection first; purchasable product cards retain
  // the existing quick Try On affordance and caption.
  const isLifestyle = item.source === 'google_images';
  const showCaption = !isLifestyle && Boolean(item.title);
  const price = formatProductPrice(item.price, item.catalog?.currency || item.currency);

  return (
    <View style={styles.cardWrap}>
      <View style={styles.cardMedia}>
        <HotspotImageView
          imageUrl={item.image}
          hotspots={[]}
          onImagePress={() => onImagePress(item)}
          onNaturalSizeResolved={handleNaturalSizeResolved}
          aspectRatio={aspectRatio}
          style={{ width: CARD_WIDTH }}
        />
        {isLifestyle ? null : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`${isLiked ? 'Unlike' : 'Like'} ${item.title}`}
            accessibilityState={{ selected: isLiked }}
            activeOpacity={0.82}
            onPress={() => onLikePress(item)}
            style={styles.likeBadge}
          >
            <Heart
              size={17}
              color={isLiked ? colors.error : colors.text.primary}
              fill={isLiked ? colors.error : 'transparent'}
            />
          </TouchableOpacity>
        )}
      </View>
      {showCaption ? (
        <View style={styles.cardCaption}>
          <ProductBrand name={getProductBrand(item)} compact />
          <AppText style={styles.catalogTitle} numberOfLines={1}>{item.title}</AppText>
          {price ? <AppText style={styles.catalogPrice}>{price}</AppText> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  headerRow: {
    paddingHorizontal: SIDE_PADDING,
    paddingTop: 4,
    paddingBottom: 14,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 0,
    minHeight: 48,
    gap: 8,
  },
  searchPlaceholder: {
    flex: 0,
  },
  searchBarSpacer: {
    flex: 1,
  },
  // flexGrow: 0 prevents the horizontal ScrollView from claiming all the
  // remaining vertical space in the screen's flex column.
  chipScroll: {
    flexGrow: 0,
    marginBottom: 14,
  },
  chipRow: {
    paddingHorizontal: SIDE_PADDING,
    alignItems: 'center',
  },
  chip: {
    paddingHorizontal: 4,
    marginRight: 18,
    backgroundColor: 'transparent',
  },
  chipActive: {
    backgroundColor: 'transparent',
  },
  // Plain text style — no paddingTop/Bottom on the Text element. RN treats
  // lineHeight as the box; a comfortable 22 gives descenders headroom
  // without inflating the row.
  chipText: {
    color: colors.text.secondary,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  chipTextActive: {
    color: colors.text.primary,
    fontWeight: '700',
  },
  feedContent: {
    paddingHorizontal: SIDE_PADDING,
    paddingTop: 12,
  },
  masonryRow: {
    flexDirection: 'row',
    gap: COLUMN_GAP,
    alignItems: 'flex-start',
  },
  masonryColumn: {
    width: CARD_WIDTH,
  },
  cardWrap: {
    width: CARD_WIDTH,
    marginBottom: 16,
  },
  cardMedia: {
    position: 'relative',
  },
  likeBadge: {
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
  cardCaption: {
    marginTop: 6,
    paddingHorizontal: 4,
  },
  searchTrigger: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchFilter: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  trendCaption: { paddingHorizontal: SIDE_PADDING, paddingBottom: 4, fontSize: 11, color: '#727780' },
  catalogFooter: { padding: 24, alignItems: 'center' },
  catalogTitle: { fontSize: 12, lineHeight: 17, color: colors.text.secondary, marginTop: 3 },
  catalogPrice: { fontSize: 12, lineHeight: 18, fontWeight: '600', color: '#222', marginTop: 2 },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    marginTop: 16,
    marginBottom: 6,
  },
  emptyCopy: {
    textAlign: 'center',
  },
});
