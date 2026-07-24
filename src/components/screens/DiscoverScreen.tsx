/**
 * DiscoverScreen
 *
 * The "For You" product feed surfaced as the leftmost tab.
 *
 * - Pre-fetches discoverFeedService on mount; hits cache when fresh.
 * - Category chip rail re-filters items on-device (no network).
 * - Image taps open ProductPreviewModal for inline hotspot inspection.
 * - Feed cards flow through two independent masonry columns at natural ratios.
 * - The sparkle affordance routes directly to Try On for that product.
 * - Pull-to-refresh rotates/refetches only the active category and preserves hotspot cache.
 *
 * Design tradeoff: items are bucketed per-category at fetch time so chip
 * taps cost zero network. The downside is one provider request per category
 * on a cold load; that cost is mitigated by local and Supabase caching.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { Camera, Heart, Search as SearchIcon, Sparkles } from 'lucide-react-native';

import HotspotImageView from '../ui/HotspotImageView';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import Toast from '../ui/Toast';
import { AppText, Heading } from '../ui/Typography';
import { DiscoverMasonrySkeleton, LoadingStateBlock } from '../ui/FashionLoader';
import { colors } from '../../constants/colors';
import {
  discoverFeedService,
  DISCOVER_CATEGORIES,
  getDiscoverCategories,
  DiscoverCategory,
} from '../../services/discoverFeedService';
import { useUserStore } from '../../lib/store/userStore';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { savedItemsService } from '../../services/savedItemsService';
import { trendingItemsService } from '../../services/trendingItemsService';
import type { SearchResult } from '../../services/search';
import {
  DEFAULT_MASONRY_ASPECT_RATIO,
  resolveMasonryAspectRatio,
  splitMasonryColumns,
} from './discoverMasonryLayout';
import {
  applySharedTrendingSelection,
  usesSharedTrendingSelection,
} from './discoverTrendingSelection';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const COLUMN_GAP = 10;
const SIDE_PADDING = 16;

// Progressive reveal: render this many items first, then grow by the same
// step as the user scrolls near the bottom. No extra network — the full
// per-category set is already cached, this only paces what's mounted.
const PAGE_SIZE = 20;
const SCROLL_REVEAL_THRESHOLD = 400;
const CARD_WIDTH = (SCREEN_WIDTH - SIDE_PADDING * 2 - COLUMN_GAP) / 2;


type FeedItem = SearchResult;

export default function DiscoverScreen() {
  const navigation = useNavigation();
  const tabBarHeight = useBottomTabBarHeight();

  const [feed, setFeed] = useState<Record<DiscoverCategory, FeedItem[]>>(
    () => emptyFeed(),
  );
  const [activeCategory, setActiveCategory] = useState<DiscoverCategory>('trending');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // The chip rail is gender-aware: female/broad audiences see the full set
  // (incl. dresses & skirts); male profiles get a men's-appropriate subset.
  // Reading the live profile makes the rail re-render the moment gender
  // changes (e.g. after onboarding or a fresh login).
  const profile = useUserStore((state) => state.user);
  const categories = useMemo(() => getDiscoverCategories(profile), [profile]);

  // Guard: if a gender change removes the currently-active chip (e.g. a former
  // female user's 'dresses' chip disappears), snap back to 'trending' so the
  // feed never points at a hidden category.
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

  const loadFeed = useCallback(async (force = false) => {
    try {
      const [discoverResult, trendingResult] = await Promise.allSettled([
        force ? discoverFeedService.refreshFeed() : discoverFeedService.getFeed(),
        force
          ? trendingItemsService.refreshTrendingItems()
          : trendingItemsService.getTrendingItems(),
      ]);

      if (discoverResult.status === 'rejected') throw discoverResult.reason;

      const sharedTrending =
        trendingResult.status === 'fulfilled' ? trendingResult.value : [];
      setFeed(applySharedTrendingSelection(discoverResult.value, sharedTrending));
    } catch (err) {
      console.warn('DiscoverScreen: feed load failed', err);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await loadFeed();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadFeed]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (usesSharedTrendingSelection(activeCategory)) {
        const items = await trendingItemsService.refreshTrendingItems();
        setFeed((current) => applySharedTrendingSelection(current, items));
      } else {
        const items = await discoverFeedService.refreshCategory(activeCategory);
        setFeed((current) => ({
          ...current,
          [activeCategory]: items as FeedItem[],
        }));
      }
      setVisibleCount(PAGE_SIZE);
    } catch (err) {
      console.warn('DiscoverScreen: category refresh failed', err);
    } finally {
      setRefreshing(false);
    }
  }, [activeCategory]);

  const activeItems = useMemo(() => feed[activeCategory] ?? [], [feed, activeCategory]);
  const visibleItems = useMemo(
    () => activeItems.slice(0, visibleCount),
    [activeItems, visibleCount],
  );
  const masonryColumns = useMemo(() => splitMasonryColumns(visibleItems), [visibleItems]);

  // Reset the reveal window whenever the active category changes so each chip
  // starts from the first page rather than inheriting a prior scroll depth.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeCategory]);

  const handleFeedScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const distanceFromBottom =
        contentSize.height - (contentOffset.y + layoutMeasurement.height);
      if (distanceFromBottom > SCROLL_REVEAL_THRESHOLD) return;
      setVisibleCount((current) =>
        current < activeItems.length ? current + PAGE_SIZE : current,
      );
    },
    [activeItems.length],
  );

  const handleImagePress = useCallback((item: FeedItem) => {
    setPreviewProduct(item);
  }, []);

  const handleTryOnPress = useCallback((item: FeedItem) => {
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
        },
      },
    });
  }, [navigation]);

  const handleLikePress = useCallback(async (item: FeedItem) => {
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
      await savedItemsService.toggleItemSaved({
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        image: item.image,
        source: 'web',
        url: item.url,
        savedAt: new Date().toISOString(),
      });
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
      const result = await searchItemToWardrobeService.saveToWardrobe({
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        image: item.image,
        source: 'web',
        url: item.url,
      });

      if (result.success) {
        // Close only the preview. Discover itself stays mounted, preserving
        // the active category and the user's exact feed position.
        setPreviewProduct(null);
        showToast(`“${item.title}” added to Wardrobe`, 'success');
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
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* "Search styles and pieces" bar */}
      <View style={styles.headerRow}>
        <TouchableOpacity
          style={styles.searchBar}
          activeOpacity={0.85}
          onPress={openSearchModal}
        >
          <SearchIcon size={18} color={colors.text.secondary} />
          <AppText variant="body" color="secondary" style={styles.searchPlaceholder}>
            Search styles and pieces
          </AppText>
          <View style={styles.searchBarSpacer} />
          <Camera size={18} color={colors.text.secondary} />
        </TouchableOpacity>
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
              activeOpacity={0.85}
              onPress={() => setActiveCategory(cat)}
              style={[styles.chip, isActive && styles.chipActive]}
            >
              {/* Plain Text avoids AppText's fixed lineHeight (20) which
                  was clipping descenders. */}
              <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Feed */}
      <ScrollView
        key={activeCategory}
        contentContainerStyle={[styles.feedContent, { paddingBottom: tabBarHeight + 16 }]}
        showsVerticalScrollIndicator={false}
        onScroll={handleFeedScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#FFFFFF" />
        }
      >
        {loading && activeItems.length === 0 ? (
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
        ) : loading ? null : (
          <View style={styles.empty}>
            <Sparkles size={32} color={colors.text.secondary} />
            <Heading level={4} style={styles.emptyTitle}>
              Nothing in this view yet
            </Heading>
            <AppText variant="small" color="secondary" style={styles.emptyCopy}>
              Pull to refresh, or try another category.
            </AppText>
          </View>
        )}
      </ScrollView>

      {previewProduct ? (
        <ProductPreviewModal
          visible
          product={{
            id: previewProduct.id,
            title: previewProduct.title,
            brand: previewProduct.brand,
            price: previewProduct.price,
            image: previewProduct.image,
            hotspotImage: previewProduct.hotspotImage,
            hotspotSource: previewProduct.hotspotSource,
            originalImageUrl: previewProduct.originalImageUrl,
            url: previewProduct.url,
            source: 'web',
          }}
          onClose={() => setPreviewProduct(null)}
          enableHotspotInspection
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
    </SafeAreaView>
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
        <AppText variant="small" color="secondary" style={styles.cardCaption} numberOfLines={1}>
          {item.title}
        </AppText>
      ) : null}
    </View>
  );
}

function emptyFeed(): Record<DiscoverCategory, FeedItem[]> {
  return DISCOVER_CATEGORIES.reduce(
    (acc, cat) => {
      acc[cat] = [];
      return acc;
    },
    {} as Record<DiscoverCategory, FeedItem[]>,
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
    paddingVertical: 12,
    gap: 10,
  },
  searchPlaceholder: {
    flex: 0,
  },
  searchBarSpacer: {
    flex: 1,
  },
  // flexGrow: 0 prevents the horizontal ScrollView from claiming all the
  // remaining vertical space in the SafeAreaView's flex column.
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
    marginBottom: COLUMN_GAP,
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
