import AsyncStorage from '@react-native-async-storage/async-storage';
import { googleCustomSearchService, SearchResult } from './search';
import { useUserStore, User } from '../lib/store/userStore';
import { buildPersonalizationProfile } from '../lib/personalization';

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
 * Resolve the gender possessive that leads each trending query.
 *
 * Mirrors the Discover treatment: male/female users get a possessive so they
 * see their department; everyone else gets a broad cross-gender mix.
 */
function trendingGenderPossessive(profile: User | null): string {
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
 * Build the trending search queries.
 *
 * Trending is a browse surface like Discover, so these are broad, product-shaped
 * Shopping queries — NOT editorial phrases. The previous version asked Google
 * Shopping for things like "bohemian outfits trending 2026 men casual New
 * Balance -site:pinterest.com ...". Google Shopping has no inventory for
 * editorial look phrases, so it returned zero results and the edge function
 * answered 502 (its no-results path). Product nouns return real listings.
 *
 * Deliberately removed:
 *   - the style word + rotating brand (collapsed the feed into one brand),
 *   - "spring 2026" season/year noise (narrows Shopping for no benefit),
 *   - the "-site:..." operators — redundant, since isNoiseResult already drops
 *     EXCLUDED_DOMAINS from the results client-side.
 *
 * The only narrowing is the gender possessive. The three queries map to the
 * three display sections in getTrendingByCategory (new arrivals / best sellers
 * / popular).
 */
function buildPersonalizedQueries(profile: User | null): string[] {
  const g = trendingGenderPossessive(profile);
  const lead = g ? `${g} ` : '';

  return [
    `${lead}new arrivals clothing`.replace(/\s+/g, ' ').trim(),
    `${lead}best sellers fashion`.replace(/\s+/g, ' ').trim(),
    g ? `popular ${g} outfits` : 'popular outfits clothing',
  ];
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

    // Only cache a non-empty result. A transient upstream failure (e.g. the
    // provider returning zero items) must NOT be persisted — otherwise the
    // empty array is served as a valid cache hit for the full TTL and the
    // screen never retries the network. This was the "nothing shows, no
    // request fires" bug: a failed fetch poisoned the cache for 6 hours.
    if (final.length > 0) {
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

      // Invalidate if: too old, different week, profile changed, OR the cached
      // payload is empty. An empty array is never a useful result — treat it as
      // a miss so the caller re-fetches instead of rendering a blank screen.
      if (
        age > CACHE_TTL ||
        cache.weekKey !== getWeekKey() ||
        cache.profileHash !== currentHash ||
        !cache.items?.length
      ) {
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
