import AsyncStorage from '@react-native-async-storage/async-storage';
import { googleCustomSearchService, SearchResult } from './search';
import { useUserStore, User } from '../lib/store/userStore';
import { augmentSearchQuery, buildPersonalizationProfile } from '../lib/personalization';

const CACHE_KEY = 'trending_items_cache';
const CACHE_TTL = 6 * 60 * 60 * 1000; // 6 hours

interface TrendingCache {
  items: SearchResult[];
  fetchedAt: number;
  weekKey: string;
  profileHash: string;
}

interface TrendingCategory {
  label: string;
  items: SearchResult[];
}

// ─── Noise filter: domains that return editorial/blog content, not products ───
const EXCLUDED_DOMAINS = [
  'pinterest.com', 'buzzfeed.com', 'tumblr.com', 'reddit.com',
  'wikipedia.org', 'wikihow.com', 'youtube.com', 'tiktok.com',
  'instagram.com', 'facebook.com', 'twitter.com', 'x.com'
];

const NOISE_TITLE_PATTERNS = [
  /best.*\d{2,4}/i,        // "Best 50 outfits..."
  /top\s+\d{2,}/i,         // "Top 100 looks..."
  /outfit ideas?$/i,       // Generic "outfit ideas" pages
  /how to wear/i,          // Editorial how-tos
  /celebrity.*wore/i,      // Celebrity gossip
];

function getCurrentSeason(): string {
  const month = new Date().getMonth(); // 0-11
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'fall';
  return 'winter';
}

function getWeekKey(): string {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const weekNumber = Math.ceil(
    ((now.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getDay() + 1) / 7
  );
  return `${now.getFullYear()}-W${weekNumber}`;
}

function hashProfile(profile: User | null): string {
  if (!profile) return 'anon';
  return buildPersonalizationProfile(profile).signature;
}

/**
 * Build personalized search queries from user profile
 */
function buildPersonalizedQueries(profile: User | null): string[] {
  const season = getCurrentSeason();
  const year = new Date().getFullYear();
  const personalization = buildPersonalizationProfile(profile);
  const styles = profile?.styles || [];
  const brands = profile?.brands || [];

  const queries: string[] = [];

  // Query 1: Style-specific trending
  if (styles.length > 0) {
    const primaryStyle = styles[0];
    queries.push(
      `${primaryStyle} fashion new arrivals ${season} ${year}`.trim()
    );
  } else {
    queries.push(
      `trending fashion outfits ${season} ${year}`.trim()
    );
  }

  // Query 2: Brand-specific new arrivals
  if (brands.length > 0) {
    // Rotate through brands weekly
    const weekHash = getWeekKey().split('').reduce((h, c) => ((h << 5) - h) + c.charCodeAt(0), 0);
    const brandIndex = Math.abs(weekHash) % brands.length;
    const selectedBrand = brands[brandIndex];
    queries.push(
      `${selectedBrand} new arrivals ${season} ${year}`.trim()
    );
  } else {
    queries.push(
      `fashion essentials ${season} ${year}`.trim()
    );
  }

  // Query 3: Style-category rotation
  const styleCategories = styles.length > 1
    ? styles.slice(1, 3)
    : ['casual chic', 'smart casual'];
  const weekNum = parseInt(getWeekKey().split('W')[1] || '0');
  const categoryIndex = weekNum % styleCategories.length;
  queries.push(
    `${styleCategories[categoryIndex]} outfits trending ${year}`.trim()
  );

  // Append noise exclusion to each query
  return queries.map(q =>
    `${augmentSearchQuery(q, personalization, 'trending')} -site:pinterest.com -site:buzzfeed.com -site:tumblr.com`
  );
}

function isNoiseResult(result: SearchResult): boolean {
  const urlLower = (result.url || '').toLowerCase();
  const titleLower = (result.title || '').toLowerCase();

  // Exclude known non-product domains
  if (EXCLUDED_DOMAINS.some(domain => urlLower.includes(domain))) {
    return true;
  }

  // Exclude editorial/listicle titles
  if (NOISE_TITLE_PATTERNS.some(pattern => pattern.test(titleLower))) {
    return true;
  }

  // Exclude results without images
  if (!result.image) {
    return true;
  }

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

function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

class TrendingItemsService {
  private fetchInProgress: Promise<SearchResult[]> | null = null;

  async getTrendingItems(): Promise<SearchResult[]> {
    const cached = await this.getCachedItems();
    if (cached) return cached;
    return this.fetchAndCacheTrending();
  }

  async refreshTrendingItems(): Promise<SearchResult[]> {
    return this.fetchAndCacheTrending();
  }

  /**
   * Get trending items organized by category for display
   */
  async getTrendingByCategory(): Promise<TrendingCategory[]> {
    const items = await this.getTrendingItems();
    const profile = useUserStore.getState().user;
    const styles = profile?.styles || [];

    const categories: TrendingCategory[] = [];

    if (styles.length > 0) {
      categories.push({
        label: `Trending in ${styles[0]}`,
        items: items.slice(0, 15)
      });
    }

    if (profile?.brands?.length) {
      categories.push({
        label: `New from Your Brands`,
        items: items.slice(15, 30)
      });
    }

    categories.push({
      label: "Editor's Picks",
      items: items.slice(30, 40)
    });

    return categories.filter(c => c.items.length > 0);
  }

  private async fetchAndCacheTrending(): Promise<SearchResult[]> {
    if (this.fetchInProgress) return this.fetchInProgress;

    this.fetchInProgress = this.doFetch();
    try {
      return await this.fetchInProgress;
    } finally {
      this.fetchInProgress = null;
    }
  }

  private async doFetch(): Promise<SearchResult[]> {
    const profile = useUserStore.getState().user;
    const queries = buildPersonalizedQueries(profile);

    const results = await Promise.allSettled(
      queries.map((q) =>
        googleCustomSearchService.searchFashionItems(q, {
          limit: 15,
          cacheEnabled: true,
          personalization: profile ? buildPersonalizationProfile(profile) : null,
          surface: 'trending',
        })
      )
    );

    const allItems: SearchResult[] = [];
    for (const result of results) {
      if (result.status === 'fulfilled') {
        allItems.push(...result.value);
      }
    }

    // Filter noise, deduplicate, shuffle
    const cleaned = allItems.filter(item => !isNoiseResult(item));
    const unique = deduplicateByUrl(cleaned);
    const shuffled = shuffleArray(unique);
    const final = shuffled.slice(0, 40);

    // Cache with profile hash for invalidation when profile changes
    const cache: TrendingCache = {
      items: final,
      fetchedAt: Date.now(),
      weekKey: getWeekKey(),
      profileHash: hashProfile(profile)
    };

    try {
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch (e) {
      console.error('Failed to cache trending items:', e);
    }

    return final;
  }

  private async getCachedItems(): Promise<SearchResult[] | null> {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (!raw) return null;

      const cache: TrendingCache = JSON.parse(raw);
      const age = Date.now() - cache.fetchedAt;
      const profile = useUserStore.getState().user;
      const currentHash = hashProfile(profile);

      // Invalidate if: too old, different week, or profile changed
      if (age > CACHE_TTL || cache.weekKey !== getWeekKey() || cache.profileHash !== currentHash) {
        await AsyncStorage.removeItem(CACHE_KEY);
        return null;
      }

      return cache.items;
    } catch (e) {
      console.error('Failed to read trending cache:', e);
      return null;
    }
  }
}

export const trendingItemsService = new TrendingItemsService();
