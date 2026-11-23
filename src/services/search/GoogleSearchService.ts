// Fashion Search Service
// Delegates all searches to SerpAPI via the fashion-search Supabase Edge Function
// (Google Shopping + Amazon results with real prices, ratings, and direct product links)

import type { ColorOption, ProductOffer } from '../../../supabase/functions/_shared/shoppingProductDetails';
import { serpAPISearchService } from './SerpAPISearchService';
import {
  augmentSearchQuery,
  buildPersonalizationProfile,
  inferSearchResultGenderSignal,
  shouldKeepExternalTarget,
} from '../../lib/personalization';
import type {
  PersonalizationProfile,
  PersonalizationSurface,
  ItemTarget,
} from '../../lib/personalization';
import type { HotspotDetectionSource } from '../hotspotModel';

// ===== INTERFACES =====
export interface ProductEnrichment {
  images: string[];
  /** Stores selling this product, from the Google Shopping product lookup. */
  offers?: ProductOffer[];
  /** Other colours of a web product, each opened with its own lookup. */
  colorOptions?: ColorOption[];
  /** The colour this view shows, when the shopper picked one. */
  selectedColor?: string;
  variants?: Array<{ id?: string; name: string; price?: string; image?: string; attributes: Record<string, string>; availability?: string }>;
  features?: string[];
  specifications?: Record<string, string>;
  availability?: string;
  sizes?: string[];
  colors?: string[];
}

export interface SearchResult {
  id: string;
  title: string;
  brand: string;
  price?: string;
  currency?: string;
  originalPrice?: string;
  image?: string;
  hotspotImage?: string;
  hotspotSource?: HotspotDetectionSource;
  originalImageUrl?: string;
  url: string;
  description?: string;
  enriched?: boolean;
  enrichedData?: ProductEnrichment;
  /** Finder-only retailer verification; never widens the USD/CAD catalog model. */
  finder?: { status: 'verified' | 'unavailable'; retailer?: string; verifiedAt?: string; shippingToUser?: 'unknown'; detailsSource?: 'catalog' | 'retailer' };
  /** Exact image on a source page is distinct from proof of the garment's SKU. */
  finderMatchType?: 'exact_image' | 'visual';
  catalog?: {
    adult: true;
    department: 'men' | 'women';
    country: 'US' | 'CA';
    currency: 'USD' | 'CAD';
    currentColor?: string;
    currentColorHex?: string;
    colorFamilyId?: string;
    kind?: 'clothing' | 'footwear' | 'accessories';
    footwearType?: string;
    trendSignals?: string[];
    trendSources?: string[];
    styleTags?: string[];
    detailPage?: string;
    category?: string;
    collectedAt: string;
    retailer: string;
    sourceCollection?: string;
    descriptionSource: 'retailer' | 'not_provided';
  };
  siteName?: string;
  merchant?: string;
  source?: 'google_shopping' | 'amazon' | 'google_images' | string;
  provider?: 'hasdata' | 'serpapi' | string;
  productId?: string;
  immersiveProductPageToken?: string;
  detailLookupUrl?: string;
  priceNumeric?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
  delivery?: string;
  isCollection?: boolean;
  genderSignal?: ItemTarget;
  /** Trusted only as a shortlist hint; visual/category review must still confirm it. */
  plannerCategoryHint?: string;
  personalizationDebug?: {
    originalQuery?: string;
    appliedQuery?: string;
    surface?: PersonalizationSurface;
  };
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
  totalResults: number;
  hasMore: boolean;
  nextStartIndex?: number;
  currentStartIndex: number;
  stats?: {
    totalTime?: number;
    productsDetected?: number;
    scraped?: number;
  };
  aiInterventionRequired?: boolean;
}

export interface SearchOptions {
  limit?: number;
  startIndex?: number;
  cacheEnabled?: boolean;
  includePricing?: boolean;
  personalization?: PersonalizationProfile | null;
  surface?: PersonalizationSurface;
  /** Force the Edge Function to bypass its exact-query cache. */
  cacheMode?: 'default' | 'refresh';
  /** Structured intent used by planner matching and server diagnostics. */
  matchContext?: {
    category?: string;
    gender?: 'men' | 'women' | null;
    occasion?: string;
    formality?: string;
  };
  discoverPool?: {
    category: string;
    segmentKey: string;
    segmentType: 'gender' | 'profile';
    genderSegment: string;
    profileSignature?: string;
    ttlDays?: number;
  };
}

// ===== MAIN SERVICE =====
export class GoogleSearchService {
  constructor() {
    console.log('🔧 SearchService initialized — using SerpAPI (Google Shopping + Amazon)');
  }

  /**
   * Main search method — delegates to SerpAPI (Google Shopping + Amazon)
   */
  async search(query: string, startIndex: number = 1, limit: number = 10, options?: SearchOptions): Promise<SearchResponse> {
    try {
      const personalization = options?.personalization
        ? buildPersonalizationProfile(options.personalization)
        : null;
      const surface = options?.surface ?? 'search';
      const appliedQuery = augmentSearchQuery(query, personalization, surface);

      console.log(`🔍 Searching via SerpAPI for: ${appliedQuery}`);
      const serpResponse = await serpAPISearchService.search(appliedQuery, startIndex, limit, options);

      return {
        ...serpResponse,
        query: appliedQuery,
        results: this.applyPersonalizationToResults(
          serpResponse.results,
          personalization,
          query,
          appliedQuery,
          surface
        ),
      };
    } catch (error) {
      console.error('❌ Search failed:', error);
      throw error;
    }
  }

  /**
   * Load more results for pagination
   */
  async loadMoreResults(query: string, startIndex: number, limit: number = 10, options?: SearchOptions): Promise<SearchResponse> {
    return this.search(query, startIndex, limit, options);
  }

  /**
   * Convenience helper to return only product results for fashion queries.
   */
  async searchFashionItems(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const startIndex = options?.startIndex ?? 1;
    const limit = options?.limit ?? 6;

    try {
      const response = await this.search(query, startIndex, limit, options);
      return response.results;
    } catch (error) {
      console.error('searchFashionItems failed', { query, error });
      return [];
    }
  }

  /**
   * Always configured — SerpAPI key lives server-side in the edge function
   */
  isConfigured(): boolean {
    return true;
  }

  getPlatformInfo() {
    return {
      platform: 'mobile',
      cacheEnabled: true,
      configured: true,
    };
  }

  // ===== PRIVATE =====

  private applyPersonalizationToResults(
    results: SearchResult[],
    personalization: PersonalizationProfile | null,
    originalQuery: string,
    appliedQuery: string,
    surface: PersonalizationSurface
  ): SearchResult[] {
    const annotatedResults = results.map((result) => {
      const genderSignal = result.genderSignal ?? inferSearchResultGenderSignal(result);

      return {
        ...result,
        genderSignal,
        personalizationDebug: {
          ...(result.personalizationDebug ?? {}),
          originalQuery,
          appliedQuery,
          surface,
        },
      };
    });

    if (!personalization) {
      return annotatedResults;
    }

    return annotatedResults.filter((result) =>
      shouldKeepExternalTarget(personalization, result.genderSignal)
    );
  }
}

// ===== EXPORTS =====
export const createGoogleSearchService = (): GoogleSearchService => new GoogleSearchService();
export const googleSearchService = createGoogleSearchService();
