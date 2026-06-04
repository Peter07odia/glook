/**
 * discoverFeedService
 *
 * Personalized product feed for the Discover tab.
 *
 * Modeled after trendingItemsService.ts:
 *   - AsyncStorage cache (12h TTL)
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

const CACHE_KEY = 'discover_feed_cache_v13';
const CACHE_TTL = 12 * 60 * 60 * 1000; // 12 hours

interface DiscoverCache {
  itemsByCategory: Record<DiscoverCategory, SearchResult[]>;
  fetchedAt: number;
  weekKey: string;
  profileHash: string;
}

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
  if (EXCLUDED_DOMAINS.some((domain) => urlLower.includes(domain))) return true;
  if (NOISE_TITLE_PATTERNS.some((pattern) => pattern.test(titleLower))) return true;
  return !result.image;
}

function deduplicateByUrl(items: SearchResult[]): SearchResult[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });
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
 * Resolve the gender possessive used to lead each Discover query.
 *
 * Discover is a browse surface, so the ONLY narrowing we want is the shopper's
 * department — never their style or brand. Male/female users get a possessive
 * ("men's"/"women's"); non-binary, prefer-not-to-say, and unset users get an
 * empty token so they receive a broad cross-gender mix rather than a forced
 * department.
 *
 * Because the resulting base query already carries an explicit gender word,
 * augmentSearchQuery's `hasExplicitGender` guard suppresses its own gender
 * append — there is no "men men's" doubling.
 */
function discoverGenderPossessive(profile: User | null): string {
  switch (profile?.gender) {
    case 'male':
      return "men's";
    case 'female':
      return "women's";
    default:
      return '';
  }
}

/**
 * Build the base product query for a category.
 *
 * These are intentionally broad, sales-led shopping prompts. Discover's job is
 * breadth + freshness, not preference matching, so the only personalization we
 * apply is the gender possessive above. We deliberately do NOT append the
 * user's onboarding style word or a preferred brand here — doing so collapsed
 * the entire feed into a single brand/style (every chip became "... New
 * Balance"). Style/brand personalization stays on the narrower trending/search
 * surfaces (see augmentSearchQuery).
 */
export function buildDiscoverCategoryQuery(category: DiscoverCategory, profile: User | null): string {
  const g = discoverGenderPossessive(profile);
  // Compose with the possessive when present; fall back to a clean,
  // gender-neutral phrasing otherwise. collapseSpaces keeps the query tidy
  // when `g` is empty.
  const compose = (parts: string): string => `${g} ${parts}`.replace(/\s+/g, ' ').trim();

  switch (category) {
    case 'for you':
      return g ? `popular ${g} clothing` : 'popular clothing';
    case "trendin'":
      return compose('clothing best sellers');
    case 'tops':
      return compose('tops best sellers');
    case 'trousers':
      return compose('trousers pants best sellers');
    case 'jeans':
      return g ? `popular ${g} denim jeans` : 'popular denim jeans';
    case 'hoodies':
      return compose('hoodies sweatshirts best sellers');
    case 'jackets':
      return compose('jackets best sellers');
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
    try {
      await useUserStore.getState().refreshProfile();
    } catch (err) {
      console.warn('discoverFeedService: profile refresh failed before feed refresh', err);
    }
    return this.fetchAndCache({ bypassSearchCache: true });
  }

  /**
   * Per-category accessor. Always reads from cache (or warms the cache once
   * if cold) — chip taps never trigger an extra network round-trip.
   */
  async getFeedByCategory(category: DiscoverCategory): Promise<SearchResult[]> {
    const feed = await this.getFeed();
    return feed[category] ?? [];
  }

  private async fetchAndCache(options: { bypassSearchCache?: boolean } = {}): Promise<Record<DiscoverCategory, SearchResult[]>> {
    if (this.fetchInProgress) return this.fetchInProgress;
    this.fetchInProgress = this.doFetch(options);
    try {
      return await this.fetchInProgress;
    } finally {
      this.fetchInProgress = null;
    }
  }

  private async doFetch(options: { bypassSearchCache?: boolean } = {}): Promise<Record<DiscoverCategory, SearchResult[]>> {
    const profile = useUserStore.getState().user;
    const personalization = profile ? buildPersonalizationProfile(profile) : null;

    const settled = await Promise.allSettled(
      DISCOVER_CATEGORIES.map(async (category) => {
        const base = buildDiscoverCategoryQuery(category, profile);
        const augmented = augmentSearchQuery(base, personalization, 'discover');
        const items = await googleCustomSearchService.searchFashionItems(augmented, {
          surface: 'discover',
          limit: 60,
          cacheEnabled: !options.bypassSearchCache,
          personalization,
        });
        return [category, items] as const;
      }),
    );

    const itemsByCategory = {} as Record<DiscoverCategory, SearchResult[]>;
    for (const result of settled) {
      if (result.status !== 'fulfilled') continue;
      const [category, items] = result.value;
      const cleaned = deduplicateByUrl(items.filter((item) => !isNoiseResult(item)));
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
      .map((item) => item.image)
      .filter((url): url is string => Boolean(url));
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
