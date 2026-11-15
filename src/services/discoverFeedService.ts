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
import { googleCustomSearchService, SearchOptions, SearchResult } from './search';
import { useUserStore, User } from '../lib/store/userStore';
import { augmentSearchQuery, buildPersonalizationProfile } from '../lib/personalization';
import { hotspotService } from './hotspotService';
import { supabase } from '../lib/supabase';
import { ensureSearchResultIds } from './search/searchResultIdentity';

export type DiscoverCategory =
  | 'trending'
  | 'for you'
  | 'tops'
  | 'shirts'
  | 'trousers'
  | 'jeans'
  | 'hoodies'
  | 'jackets'
  | 'outerwear'
  | 'coats'
  | 'shoes'
  | 'jumpsuits'
  | 'sets'
  | 'dresses'
  | 'skirts';

/**
 * The full category superset. The feed is fetched and cached over THIS list, so
 * every category has a warm bucket regardless of who is browsing. The visible
 * chip rail is a gender-aware subset — see getDiscoverCategories().
 */
export const DISCOVER_CATEGORIES: DiscoverCategory[] = [
  'trending',
  'for you',
  'tops',
  'shirts',
  'trousers',
  'jeans',
  'hoodies',
  'jackets',
  'outerwear',
  'coats',
  'shoes',
  'jumpsuits',
  'sets',
  'dresses',
  'skirts',
];

// Categories that only appear for female / broad audiences. Men do not see
// these chips (dresses & skirts), per the Discover department model.
const FEMALE_ONLY_CATEGORIES: DiscoverCategory[] = ['dresses', 'skirts'];

/**
 * Resolve the chip rail a given profile should see, in display order.
 *
 * - Female: the full superset (includes dresses & skirts).
 * - Male: the superset minus dresses & skirts.
 * - Unknown / non-binary / unset: the full superset, so no shopper is denied a
 *   department they might want on a broad browse surface.
 *
 * The order is fixed by DISCOVER_CATEGORIES; we only filter, never reorder, so
 * 'trending' and 'for you' always lead.
 */
export function getDiscoverCategories(profile: User | null): DiscoverCategory[] {
  if (profile?.gender === 'male') {
    return DISCOVER_CATEGORIES.filter((c) => !FEMALE_ONLY_CATEGORIES.includes(c));
  }
  return DISCOVER_CATEGORIES;
}

const CACHE_KEY = 'discover_feed_cache_v15';
const CACHE_TTL = 12 * 60 * 60 * 1000; // 12 hours
const MARKET = 'us';
const SHARED_POOL_TTL_DAYS = 90;
const SHARED_POOL_LIMIT = 80;
const MIN_SHARED_POOL_ITEMS = 20;
const MIN_PROVIDER_ITEMS_BEFORE_BROADENING = 20;
const ROTATION_STEP = 20;
const ROTATION_KEY_PREFIX = 'discover_feed_rotation_v1_';
const PROVIDER_ROTATION_KEY_PREFIX = 'discover_provider_rotation_v1_';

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

function discoverGenderSegment(profile: User | null): 'male' | 'female' | 'broad' {
  switch (profile?.gender) {
    case 'male':
      return 'male';
    case 'female':
      return 'female';
    default:
      return 'broad';
  }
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
    case 'trending':
      return compose('clothing best sellers');
    case 'for you':
      return g ? `popular ${g} clothing` : 'popular clothing';
    case 'tops':
      return compose('tops best sellers');
    case 'trousers':
      return compose('trousers pants best sellers');
    case 'jeans':
      return g ? `popular ${g} denim jeans` : 'popular denim jeans';
    case 'hoodies':
      return compose('hoodies sweatshirts best sellers');
    // Outerwear family: "best sellers" anchors these to utility volume leaders
    // (puffers, parkas, raincoats), so we lead with one style adjective to tilt
    // toward fashion product pages. Kept deliberately short — stacking multiple
    // subtype nouns (blazer+bomber+leather...) over-narrows the AND-match and
    // collapses results to a handful. One category word + one adjective keeps
    // recall high while shifting the mix away from pure utility.
    case 'jackets':
      return compose('stylish jackets');
    case 'shirts':
      return compose('shirts button-up best sellers');
    case 'outerwear':
      return compose('fashion outerwear');
    case 'coats':
      return compose('stylish coats');
    case 'shoes':
      return compose('shoes best sellers');
    case 'jumpsuits':
      return compose('jumpsuits rompers best sellers');
    case 'sets':
      return compose('co-ord matching sets best sellers');
    case 'dresses':
      return compose('dresses best sellers');
    case 'skirts':
      return compose('skirts best sellers');
  }
}

function compactQueryParts(parts: Array<string | null | undefined>): string {
  return parts
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildPreciseForYouQuery(base: string, profile: User | null): string {
  if (!profile) return base;
  const personalization = buildPersonalizationProfile(profile);
  return compactQueryParts([
    base,
    personalization.preferredStyles[0],
    personalization.preferredBrands[0],
  ]);
}

function buildForYouSupplementalQueries(base: string, profile: User | null): string[] {
  if (!profile) return [];
  const personalization = buildPersonalizationProfile(profile);
  return [
    compactQueryParts([base, personalization.preferredStyles[0]]),
    base,
  ].filter((query, index, all) => query && all.indexOf(query) === index);
}

export function buildDiscoverSearchRequest(category: DiscoverCategory, profile: User | null) {
  const base = buildDiscoverCategoryQuery(category, profile);
  const query = category === 'for you' ? buildPreciseForYouQuery(base, profile) : base;
  const personalization = profile ? buildPersonalizationProfile(profile) : null;
  const genderSegment = discoverGenderSegment(profile);
  const segmentType: 'profile' | 'gender' = category === 'for you' ? 'profile' : 'gender';
  const segmentKey =
    category === 'for you'
      ? `profile:${hashProfile(profile)}`
      : `gender:${genderSegment}`;

  return {
    query,
    personalization,
    discoverPool: {
      category,
      segmentKey,
      segmentType,
      genderSegment,
      profileSignature: category === 'for you' ? hashProfile(profile) : undefined,
      ttlDays: SHARED_POOL_TTL_DAYS,
    },
  };
}

function rotationKey(category: DiscoverCategory, segmentKey: string): string {
  return `${ROTATION_KEY_PREFIX}${category}_${segmentKey}`;
}

function providerRotationKey(category: DiscoverCategory, segmentKey: string): string {
  return `${PROVIDER_ROTATION_KEY_PREFIX}${category}_${segmentKey}`;
}

async function readRotationOffset(category: DiscoverCategory, segmentKey: string): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(rotationKey(category, segmentKey));
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

async function advanceRotationOffset(category: DiscoverCategory, segmentKey: string, total: number): Promise<void> {
  if (total <= 0) return;
  const current = await readRotationOffset(category, segmentKey);
  const next = (current + ROTATION_STEP) % total;
  try {
    await AsyncStorage.setItem(rotationKey(category, segmentKey), String(next));
  } catch (err) {
    console.warn('discoverFeedService: rotation write failed', err);
  }
}

async function readProviderRotationOffset(category: DiscoverCategory, segmentKey: string): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(providerRotationKey(category, segmentKey));
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

async function advanceProviderRotationOffset(category: DiscoverCategory, segmentKey: string, total: number): Promise<void> {
  if (total <= 0) return;
  const current = await readProviderRotationOffset(category, segmentKey);
  const next = (current + ROTATION_STEP) % total;
  try {
    await AsyncStorage.setItem(providerRotationKey(category, segmentKey), String(next));
  } catch (err) {
    console.warn('discoverFeedService: provider rotation write failed', err);
  }
}

function rotateItems(items: SearchResult[], offset: number): SearchResult[] {
  if (!items.length) return items;
  const start = offset % items.length;
  return [...items.slice(start), ...items.slice(0, start)];
}

type DiscoverPoolRow = {
  item: SearchResult;
};

let sharedPoolUnavailable = false;

// Keep the shared-pool query isolated so provider results remain a safe
// fallback if the live database is temporarily unavailable.
const discoverPoolTable = () => supabase.from('discover_feed_pool');

class DiscoverFeedService {
  private fetchInProgress: Promise<Record<DiscoverCategory, SearchResult[]>> | null = null;
  private categoryFetches = new Map<DiscoverCategory, Promise<SearchResult[]>>();

  async invalidateCache(): Promise<void> {
    await AsyncStorage.removeItem(CACHE_KEY);
  }

  /** Returns the full feed map. Hits cache when fresh. */
  async getFeed(): Promise<Record<DiscoverCategory, SearchResult[]>> {
    const cached = await this.readCache();
    if (cached) return cached;
    return this.fetchAndCache();
  }

  /** Force refresh all categories. Pull-to-refresh should prefer refreshCategory. */
  async refreshFeed(): Promise<Record<DiscoverCategory, SearchResult[]>> {
    await this.invalidateCache();
    try {
      await useUserStore.getState().refreshProfile();
    } catch (err) {
      console.warn('discoverFeedService: profile refresh failed before feed refresh', err);
    }
    return this.fetchAndCache({ forceRefresh: true });
  }

  async refreshCategory(category: DiscoverCategory): Promise<SearchResult[]> {
    try {
      await useUserStore.getState().refreshProfile();
    } catch (err) {
      console.warn('discoverFeedService: profile refresh failed before category refresh', err);
    }
    const items = await this.fetchCategory(category, { forceRefresh: true });
    this.preWarmHotspots({ [category]: items });
    return items;
  }

  /**
   * Per-category accessor. Always reads from cache (or warms the cache once
   * if cold) — chip taps never trigger an extra network round-trip.
   */
  async getFeedByCategory(category: DiscoverCategory): Promise<SearchResult[]> {
    const cached = await this.readCache();
    const items = cached?.[category]?.length ? cached[category] : await this.fetchCategory(category);
    this.preWarmHotspots({ [category]: items });
    return items;
  }

  private async fetchAndCache(options: { forceRefresh?: boolean } = {}): Promise<Record<DiscoverCategory, SearchResult[]>> {
    if (this.fetchInProgress) return this.fetchInProgress;
    this.fetchInProgress = this.doFetch(options);
    try {
      return await this.fetchInProgress;
    } finally {
      this.fetchInProgress = null;
    }
  }

  private async doFetch(options: { forceRefresh?: boolean } = {}): Promise<Record<DiscoverCategory, SearchResult[]>> {
    const profile = useUserStore.getState().user;
    const settled = await Promise.allSettled(
      DISCOVER_CATEGORIES.map(async (category) => [category, await this.fetchCategory(category, options)] as const),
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

    // Only warm the first visible category. Warming every category used to
    // launch hundreds of image detections during a single cold feed load.
    this.preWarmHotspots({ trending: itemsByCategory.trending });
    return itemsByCategory;
  }

  private async fetchCategory(
    category: DiscoverCategory,
    options: { forceRefresh?: boolean } = {},
  ): Promise<SearchResult[]> {
    if (this.categoryFetches.has(category)) return this.categoryFetches.get(category)!;
    const promise = this.doFetchCategory(category, options);
    this.categoryFetches.set(category, promise);
    try {
      return await promise;
    } finally {
      this.categoryFetches.delete(category);
    }
  }

  private async doFetchCategory(
    category: DiscoverCategory,
    options: { forceRefresh?: boolean } = {},
  ): Promise<SearchResult[]> {
    const profile = useUserStore.getState().user;
    const request = buildDiscoverSearchRequest(category, profile);
    const pooled = await this.readSharedPool(category, request.discoverPool.segmentKey);
    if (pooled.length >= MIN_SHARED_POOL_ITEMS) {
      const offset = options.forceRefresh
        ? await readRotationOffset(category, request.discoverPool.segmentKey)
        : 0;
      if (options.forceRefresh) {
        await advanceRotationOffset(category, request.discoverPool.segmentKey, pooled.length);
      }
      const rotated = rotateItems(pooled, offset);
      await this.mergeCategoryIntoCache(category, rotated);
      return rotated;
    }

    const searchOptions: SearchOptions = {
      surface: 'discover',
      // Matches the fashion-search edge function's `num` ceiling (60). A deeper
      // initial fetch helps newer categories (outerwear/coats/etc.) build up
      // their shared pool faster; the 80-item pool cap remains the ceiling for
      // what a user ultimately sees per category.
      limit: 60,
      cacheEnabled: !options.forceRefresh,
      personalization: request.personalization,
      discoverPool: request.discoverPool,
    };
    const augmented = augmentSearchQuery(request.query, request.personalization, 'discover');
    const items = await googleCustomSearchService.searchFashionItems(augmented, searchOptions);
    const collected = [...items];
    if (category === 'for you') {
      const base = buildDiscoverCategoryQuery(category, profile);
      for (const query of buildForYouSupplementalQueries(base, profile)) {
        const cleanedSoFar = deduplicateByUrl(collected.filter((item) => !isNoiseResult(item)));
        if (cleanedSoFar.length >= MIN_PROVIDER_ITEMS_BEFORE_BROADENING) break;
        const supplemental = await googleCustomSearchService.searchFashionItems(
          augmentSearchQuery(query, request.personalization, 'discover'),
          searchOptions,
        );
        collected.push(...supplemental);
      }
    }
    const cleaned = ensureSearchResultIds(deduplicateByUrl(collected.filter((item) => !isNoiseResult(item))));
    let final = cleaned.length ? cleaned : pooled;
    if (options.forceRefresh && final.length) {
      const offset = await readProviderRotationOffset(category, request.discoverPool.segmentKey);
      await advanceProviderRotationOffset(category, request.discoverPool.segmentKey, final.length);
      final = rotateItems(final, offset);
    }
    if (final.length) {
      await this.mergeCategoryIntoCache(category, final);
    }
    return final;
  }

  private async readSharedPool(category: DiscoverCategory, segmentKey: string): Promise<SearchResult[]> {
    if (sharedPoolUnavailable) return [];
    try {
      const { data, error } = await discoverPoolTable()
        .select('item')
        .eq('category', category)
        .eq('market', MARKET)
        .eq('segment_key', segmentKey)
        .eq('approved', true)
        .gt('expires_at', new Date().toISOString())
        .order('last_seen_at', { ascending: false })
        .limit(SHARED_POOL_LIMIT);

      if (error) {
        if (error.message.includes('discover_feed_pool') || error.message.includes('does not exist')) {
          sharedPoolUnavailable = true;
        }
        console.warn('discoverFeedService: shared pool read failed', error.message);
        return [];
      }

      return ensureSearchResultIds(deduplicateByUrl(
        ((data ?? []) as unknown as DiscoverPoolRow[])
          .map((row) => row.item)
          .filter((item): item is SearchResult => Boolean(item?.url && item?.image)),
      ));
    } catch (err) {
      console.warn('discoverFeedService: shared pool read threw', err);
      return [];
    }
  }

  private async mergeCategoryIntoCache(category: DiscoverCategory, items: SearchResult[]): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      const existing: DiscoverCache | null = raw ? JSON.parse(raw) : null;
      const profile = useUserStore.getState().user;
      const itemsByCategory = existing?.itemsByCategory ?? ({} as Record<DiscoverCategory, SearchResult[]>);
      itemsByCategory[category] = items;
      for (const c of DISCOVER_CATEGORIES) {
        if (!itemsByCategory[c]) itemsByCategory[c] = [];
      }
      const cache: DiscoverCache = {
        itemsByCategory,
        fetchedAt: Date.now(),
        weekKey: getWeekKey(),
        profileHash: hashProfile(profile),
      };
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch (err) {
      console.warn('discoverFeedService: category cache write failed', err);
    }
  }

  private preWarmHotspots(itemsByCategory: Partial<Record<DiscoverCategory, SearchResult[]>>): void {
    const allImages = Object.values(itemsByCategory)
      .flat()
      .map((item) => item.image)
      .filter((url): url is string => Boolean(url));
    const unique = Array.from(new Set(allImages)).slice(0, 4);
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
      const missingCategory = DISCOVER_CATEGORIES.some((category) => !Array.isArray(cache.itemsByCategory?.[category]));
      const stale =
        missingCategory ||
        Date.now() - cache.fetchedAt > CACHE_TTL ||
        cache.weekKey !== getWeekKey() ||
        cache.profileHash !== hashProfile(profile);
      if (stale) {
        await AsyncStorage.removeItem(CACHE_KEY);
        return null;
      }
      const itemsByCategory = { ...cache.itemsByCategory };
      let repaired = false;
      for (const category of DISCOVER_CATEGORIES) {
        const original = itemsByCategory[category];
        const normalized = ensureSearchResultIds(original);
        if (normalized.some((item, index) => item !== original[index])) repaired = true;
        itemsByCategory[category] = normalized;
      }
      if (repaired) {
        try {
          await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ ...cache, itemsByCategory }));
        } catch (err) {
          console.warn('discoverFeedService: cache identity repair could not be saved', err);
        }
      }
      return itemsByCategory;
    } catch (err) {
      console.warn('discoverFeedService: cache read failed', err);
      return null;
    }
  }
}

export const discoverFeedService = new DiscoverFeedService();
