/**
 * DiscoverScreen
 *
 * The "For You" lifestyle feed surfaced as the leftmost tab.
 *
 * - Pre-fetches discoverFeedService on mount; hits cache when fresh.
 * - Category chip rail re-filters items on-device (no network).
 * - Image taps open ProductPreviewModal for inline hotspot inspection.
 * - The sparkle affordance routes directly to Try On for that product.
 * - Pull-to-refresh re-runs the SerpAPI fetch AND clears local hotspot cache.
 *
 * Design tradeoff: items are bucketed per-category at fetch time so chip
 * taps cost zero network. The downside is six SerpAPI requests per cold
 * load; that cost is the price of category-specific imagery quality and
 * is mitigated by a 12h cache + profile-hash invalidation.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Camera, Search as SearchIcon, Sparkles } from 'lucide-react-native';

import HotspotImageView from '../ui/HotspotImageView';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { AppText, Heading } from '../ui/Typography';
import { colors } from '../../constants/colors';
import {
  discoverFeedService,
  DISCOVER_CATEGORIES,
  DiscoverCategory,
} from '../../services/discoverFeedService';
import type { SearchResult } from '../../services/search';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const COLUMN_GAP = 10;
const SIDE_PADDING = 16;
const CARD_WIDTH = (SCREEN_WIDTH - SIDE_PADDING * 2 - COLUMN_GAP) / 2;


type FeedItem = SearchResult;

export default function DiscoverScreen() {
  const navigation = useNavigation();

  const [feed, setFeed] = useState<Record<DiscoverCategory, FeedItem[]>>(
    () => emptyFeed(),
  );
  const [activeCategory, setActiveCategory] = useState<DiscoverCategory>('for you');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [previewProduct, setPreviewProduct] = useState<FeedItem | null>(null);

  const loadFeed = useCallback(async (force = false) => {
    try {
      const map = force
        ? await discoverFeedService.refreshFeed()
        : await discoverFeedService.getFeed();
      setFeed(map as Record<DiscoverCategory, FeedItem[]>);
      // Note: hotspot pre-warm runs inside discoverFeedService.fetchAndCache
      // (fire-and-forget). The modal reads from that warm cache on tap; the
      // feed grid itself never renders dots.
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
    await loadFeed(true);
    setRefreshing(false);
  }, [loadFeed]);

  const activeItems = useMemo(() => feed[activeCategory] ?? [], [feed, activeCategory]);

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

  const openSearchModal = useCallback(() => {
    (navigation as any).navigate('SearchScreen', { mode: 'search' });
  }, [navigation]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* "Search your vibe" bar */}
      <View style={styles.headerRow}>
        <TouchableOpacity
          style={styles.searchBar}
          activeOpacity={0.85}
          onPress={openSearchModal}
        >
          <SearchIcon size={18} color={colors.text.secondary} />
          <AppText variant="body" color="secondary" style={styles.searchPlaceholder}>
            Search your vibe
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
        {DISCOVER_CATEGORIES.map((cat) => {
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
      <FlatList
        key={activeCategory}
        data={activeItems}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={styles.feedContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#FFFFFF" />
        }
        renderItem={({ item }) => {
          // Lifestyle items (google_images) have no SKU — no brand, no price,
          // and the url points at a publisher article rather than a product.
          // Render image-only: no caption, no Try-On affordance. Buyability
          // still happens via tap -> ProductPreviewModal -> hotspot dot.
          const isLifestyle = item.source === 'google_images';
          const showCaption = !isLifestyle && Boolean(item.title);
          return (
            <View style={styles.cardWrap}>
              <View style={styles.cardMedia}>
                <HotspotImageView
                  imageUrl={item.image}
                  // The grid remains a clean browse surface. Hotspot dots are
                  // reserved for the product inspection view.
                  hotspots={[]}
                  onImagePress={() => handleImagePress(item)}
                  style={{ width: CARD_WIDTH }}
                />
                {isLifestyle ? null : (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Try on ${item.title}`}
                    activeOpacity={0.82}
                    onPress={() => handleTryOnPress(item)}
                    style={styles.tryOnBadge}
                  >
                    <Sparkles size={17} color={colors.text.primary} />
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
        }}
        ListEmptyComponent={
          loading ? null : (
            <View style={styles.empty}>
              <Sparkles size={32} color={colors.text.secondary} />
              <Heading level={4} style={styles.emptyTitle}>
                Nothing in this view yet
              </Heading>
              <AppText variant="small" color="secondary" style={styles.emptyCopy}>
                Pull to refresh, or try another category.
              </AppText>
            </View>
          )
        }
      />

      {previewProduct ? (
        <ProductPreviewModal
          visible
          product={{
            id: previewProduct.id,
            title: previewProduct.title,
            brand: previewProduct.brand,
            price: previewProduct.price,
            image: previewProduct.image,
            url: previewProduct.url,
            source: 'web',
          }}
          onClose={() => setPreviewProduct(null)}
          enableHotspotInspection
          onTryOn={() => {
            setPreviewProduct(null);
            handleTryOnPress(previewProduct);
          }}
        />
      ) : null}
    </SafeAreaView>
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
    paddingBottom: 32,
  },
  columnWrapper: {
    justifyContent: 'space-between',
    marginBottom: COLUMN_GAP,
  },
  cardWrap: {
    width: CARD_WIDTH,
  },
  cardMedia: {
    position: 'relative',
  },
  tryOnBadge: {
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
