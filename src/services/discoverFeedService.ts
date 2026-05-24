/**
 * discoverFeedService
 *
 * Personalized "For You" lifestyle feed for the Discover tab.
 *
 * Modeled after trendingItemsService.ts:
 *   - AsyncStorage cache (12h TTL, longer than trending — lifestyle imagery
 *     ages slower than e-com inventory)
 *   - Profile-hash invalidation (cache busts when the user's onboarding
 *     style/brand preferences change)
 *   - Week-key rotation (gives the feed a weekly refresh even if nothing
 *     else changes)
 *
 * Per-category items are pre-computed so the chip rail filters on-device
 * with zero additional network. After items are cached, hotspotService is
 * called in the background to pre-warm garment detections — UI never blocks
 * on it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { googleCustomSearchService, SearchResult } from './search';
import { useUserStore, User } from '../lib/store/userStore';
import { augmentSearchQuery, buildPersonalizationProfile } from '../lib/personalization';
import { hotspotService } from './hotspotService';

export type DiscoverCategory =
  | 'for you'
  | "trendin'"
  | 'tops'
  | 'trousers'
  | 'jeans'
  | 'hoodies'
  | 'jackets';

export const DISCOVER_CATEGORIES: DiscoverCategory[] = [
  'for you',
  "trendin'",
  'tops',
  'trousers',
  'jeans',
  'hoodies',
  'jackets',
];

const CACHE_KEY = 'discover_feed_cache_v2';
const CACHE_TTL = 12 * 60 * 60 * 1000; // 12 hours

interface DiscoverCache {
  itemsByCategory: Record<DiscoverCategory, SearchResult[]>;
  fetchedAt: number;
  weekKey: string;
  profileHash: string;
}

// Mirror of trendingItemsService noise filters; copy-pasted intentionally so
// the two services can diverge without coupling. If/when these grow in
// complexity, extract to src/services/searchUtils.ts.
const EXCLUDED_DOMAINS = [
  'pinterest.com',
  'buzzfeed.com',
  'tumblr.com',
  'reddit.com',
  'wikipedia.org',
  'wikihow.com',
  'youtube.com',
  'tiktok.com',
  'instagram.com',
  'facebook.com',
  'twitter.com',
  'x.com',
];

const NOISE_TITLE_PATTERNS = [
  /best.*\d{2,4}/i,
  /top\s+\d{2,}/i,
  /outfit ideas?$/i,
  /how to wear/i,
  /celebrity.*wore/i,
];

function isNoiseResult(result: SearchResult): boolean {
  const urlLower = (result.url || '').toLowerCase();
  const titleLower = (result.title || '').toLowerCase();
  if (EXCLUDED_DOMAINS.some((d) => urlLower.includes(d))) return true;
  if (NOISE_TITLE_PATTERNS.some((p) => p.test(titleLower))) return true;
  if (!result.image) return true;
  return false;
}

function deduplicateByUrl(items: SearchResult[]): SearchResult[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });
}

function getCurrentSeason(): string {
  const m = new Date().getMonth();
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'fall';
  return 'winter';
}

function getWeekKey(): string {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const week = Math.ceil(
    ((now.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getDay() + 1) / 7,
  );
  return `${now.getFullYear()}-W${week}`;
}

function hashProfile(profile: User | null): string {
  if (!profile) return 'anon';
  return buildPersonalizationProfile(profile).signature;
}

/**
 * Build the base lifestyle query for a category. Personalization (gender +
 * primary style + rotating brand) is added by augmentSearchQuery downstream.
 */
function categoryQuery(category: DiscoverCategory, profile: User | null): string {
  const season = getCurrentSeason();
  const year = new Date().getFullYear();
  const primaryStyle = profile?.styles?.[0];

  switch (category) {
    case 'for you':
      return primaryStyle
        ? `${primaryStyle} outfit inspiration ${season} ${year}`
        : `fashion outfit inspiration ${season} ${year}`;
    case "trendin'":
      return `trending streetstyle outfits ${season} ${year}`;
    case 'tops':
      return `stylish tops outfit ${season} ${year}`;
    case 'trousers':
      return `trousers outfit ${season} ${year}`;
    case 'jeans':
      return `jeans outfit lookbook ${year}`;
    case 'hoodies':
      return `hoodie outfit streetstyle ${year}`;
    case 'jackets':
      return `jacket outfit ${season} ${year}`;
  }
}

class DiscoverFeedService {
  private fetchInProgress: Promise<Record<DiscoverCategory, SearchResult[]>> | null = null;

  /** Returns the full feed map. Hits cache when fresh. */
  async getFeed(): Promise<Record<DiscoverCategory, SearchResult[]>> {
    const cached = await this.readCache();
    if (cached) return cached;
    return this.fetchAndCache();
  }

  /** Force re-fetch. Used by pull-to-refresh. Also clears local hotspot cache. */
  async refreshFeed(): Promise<Record<DiscoverCategory, SearchResult[]>> {
    await AsyncStorage.removeItem(CACHE_KEY);
    await hotspotService.clearLocalCache();
    return this.fetchAndCache();
  }

  /**
   * Per-category accessor. Always reads from cache (or warms the cache once
   * if cold) — chip taps never trigger an extra network round-trip.
   */
  async getFeedByCategory(category: DiscoverCategory): Promise<SearchResult[]> {
    const feed = await this.getFeed();
    return feed[category] ?? [];
  }

  private async fetchAndCache(): Promise<Record<DiscoverCategory, SearchResult[]>> {
    if (this.fetchInProgress) return this.fetchInProgress;
    this.fetchInProgress = this.doFetch();
    try {
      return await this.fetchInProgress;
    } finally {
      this.fetchInProgress = null;
    }
  }

  private async doFetch(): Promise<Record<DiscoverCategory, SearchResult[]>> {
    const profile = useUserStore.getState().user;
    const personalization = profile ? buildPersonalizationProfile(profile) : null;

    const settled = await Promise.allSettled(
      DISCOVER_CATEGORIES.map(async (category) => {
        const base = categoryQuery(category, profile);
        const augmented = augmentSearchQuery(base, personalization, 'discover');
        const items = await googleCustomSearchService.searchFashionItems(augmented, {
          surface: 'discover',
          limit: 12,
          cacheEnabled: true,
          personalization,
        });
        return [category, items] as const;
      }),
    );

    const itemsByCategory = {} as Record<DiscoverCategory, SearchResult[]>;
    for (const result of settled) {
      if (result.status !== 'fulfilled') continue;
      const [category, items] = result.value;
      const cleaned = deduplicateByUrl(items.filter((i) => !isNoiseResult(i)));
      itemsByCategory[category] = cleaned;
    }
    // Fill any missing keys with empty arrays so callers don't have to guard.
    for (const c of DISCOVER_CATEGORIES) {
      if (!itemsByCategory[c]) itemsByCategory[c] = [];
    }

    const cache: DiscoverCache = {
      itemsByCategory,
      fetchedAt: Date.now(),
      weekKey: getWeekKey(),
      profileHash: hashProfile(profile),
    };
    try {
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch (err) {
      console.warn('discoverFeedService: cache write failed', err);
    }

    // Background pre-warm of garment detections. Fire-and-forget; do NOT
    // await — the UI should render images immediately and let dots fade in
    // as the cache populates.
    this.preWarmHotspots(itemsByCategory);

    return itemsByCategory;
  }

  private preWarmHotspots(itemsByCategory: Record<DiscoverCategory, SearchResult[]>): void {
    const allImages = Object.values(itemsByCategory)
      .flat()
      .map((i) => i.image)
      .filter((u): u is string => Boolean(u));
    // Deduplicate; cap at 24 to match the Edge Function's MAX_BATCH.
    const unique = Array.from(new Set(allImages)).slice(0, 24);
    if (!unique.length) return;

    hotspotService.getHotspotsForImages(unique).catch((err) => {
      console.warn('discoverFeedService: hotspot pre-warm failed', err);
    });
  }

  private async readCache(): Promise<Record<DiscoverCategory, SearchResult[]> | null> {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const cache: DiscoverCache = JSON.parse(raw);
      const profile = useUserStore.getState().user;
      const stale =
        Date.now() - cache.fetchedAt > CACHE_TTL ||
        cache.weekKey !== getWeekKey() ||
        cache.profileHash !== hashProfile(profile);
      if (stale) {
        await AsyncStorage.removeItem(CACHE_KEY);
        return null;
      }
      return cache.itemsByCategory;
    } catch (err) {
      console.warn('discoverFeedService: cache read failed', err);
      return null;
    }
  }
}

export const discoverFeedService = new DiscoverFeedService();
