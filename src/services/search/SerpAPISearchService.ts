/**
 * SerpAPISearchService.ts
 * SerpAPI-powered search via the fashion-search Supabase Edge Function.
 *
 * Queries Google Shopping + Amazon in parallel on the server and returns
 * unified results with real prices, ratings, and product images.
 *
 * Drop-in compatible with GoogleSearchService / BraveSearchService via
 * the shared SearchResult / SearchResponse interfaces.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import type { SearchResult, SearchResponse, SearchOptions } from './GoogleSearchService';
import { getFashionSearchResultId } from './searchResultIdentity';

const CACHE_PREFIX = 'serpapi_search_v7_';
const CACHE_TTL = 60 * 60 * 1000; // 1 hour
type SerpSearchOptions = Omit<SearchOptions, 'surface'> & {
  surface?: SearchOptions['surface'] | 'guided-shopping';
  market?: 'ca' | 'us';
  signal?: AbortSignal;
};

export function mapFashionSearchResults(
  items: Array<Record<string, unknown>>,
  query: string,
): SearchResult[] {
  return items.map((item, index) => {
    const source = (item.source as SearchResult['source'] | undefined);
    const isImageResult = source === 'google_images';
    const rawUrl = (item.url as string) || '';
    const rawImage = (item.image as string) || '';
    const rawBrand = (item.brand as string | undefined) ?? '';
    return {
      id: getFashionSearchResultId(item, query, index),
      title: (item.title as string) || '',
      // For image-source items, preserve empty brand so the UI can hide
      // the caption row. For shopping items, keep the "Unknown" fallback
      // to preserve existing Search UI behavior.
      brand: isImageResult ? rawBrand : (rawBrand || 'Unknown'),
      price: (item.price as string) || undefined,
      currency: typeof item.currency === 'string' ? item.currency : undefined,
      enriched: Boolean(item.enrichedData),
      enrichedData: item.enrichedData && typeof item.enrichedData === 'object'
        && Array.isArray((item.enrichedData as SearchResult['enrichedData'])?.images)
        ? item.enrichedData as SearchResult['enrichedData'] : undefined,
      priceNumeric: typeof item.priceNumeric === 'number' ? item.priceNumeric : null,
      image: rawImage || undefined,
      hotspotImage: (item.hotspotImage as string) || undefined,
      hotspotSource: (item.hotspotSource as SearchResult['hotspotSource']) || undefined,
      originalImageUrl: (item.originalImageUrl as string) || undefined,
      url: rawUrl,
      description: typeof item.description === 'string' ? item.description : undefined,
      siteName: (item.merchant as string) || (item.source as string) || '',
      merchant: (item.merchant as string) || undefined,
      source,
      provider: (item.provider as string) || undefined,
      finderMatchType: item.finderMatchType === 'exact_image' || item.finderMatchType === 'visual' ? item.finderMatchType : undefined,
      productId: (item.productId as string) || undefined,
      immersiveProductPageToken: (item.immersiveProductPageToken as string) || undefined,
      detailLookupUrl: (item.detailLookupUrl as string) || undefined,
      rating: typeof item.rating === 'number' ? item.rating : null,
      reviewCount: typeof item.reviewCount === 'number' ? item.reviewCount : null,
      delivery: (item.delivery as string) || undefined,
    };
  });
}

export class SerpAPISearchService {
  /**
   * Main search method — matches GoogleSearchService.search() signature.
   */
  async search(
    query: string,
    startIndex: number = 1,
    limit: number = 20,
    options?: SerpSearchOptions
  ): Promise<SearchResponse> {
    const cacheEnabled = options?.cacheEnabled !== false;
    const surface = options?.surface ?? 'search';
    const market = options?.market;
    const cacheScope = market ? `${surface}_${market}` : surface;

    // Check cache (keyed by surface so discover and search results don't collide)
    if (cacheEnabled) {
      const cached = await this.getCachedResults(query, startIndex, limit, cacheScope);
      if (cached) {
        console.log('✅ SerpAPI: Returning cached results');
        return cached;
      }
    }

    console.log(`🔍 SerpAPI search: "${query}" (limit=${limit}, surface=${surface})`);

    const { data, error } = await supabase.functions.invoke('fashion-search', {
      ...(options?.signal ? { signal: options.signal } : {}),
      body: {
        query,
        num: limit,
        surface,
        ...(market ? { market } : {}),
        cacheMode: options?.cacheMode ?? (cacheEnabled ? 'default' : 'refresh'),
        matchContext: options?.matchContext,
        discoverPool: options?.discoverPool,
      },
    });

    if (error) {
      if (surface !== 'guided-shopping') console.error('❌ SerpAPI edge function error:', error);
      throw new Error(`SerpAPI search failed: ${error.message}`);
    }

    if (!data?.success) {
      if (surface !== 'guided-shopping') console.error('❌ SerpAPI response error:', data?.error);
      throw new Error(data?.error || 'SerpAPI search failed');
    }

    const results = mapFashionSearchResults(data.results || [], query);

    const response: SearchResponse = {
      query,
      results,
      totalResults: results.length,
      hasMore: false, // SerpAPI returns all results in one call
      currentStartIndex: startIndex,
      stats: {
        totalTime: 0,
        productsDetected: results.length,
      },
    };

    // Cache results
    if (cacheEnabled && results.length > 0) {
      await this.cacheResults(query, startIndex, limit, cacheScope, response);
    }

    return response;
  }

  /**
   * Convenience helper matching GoogleSearchService.searchFashionItems()
   */
  async searchFashionItems(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const limit = options?.limit ?? 20;
    try {
      const response = await this.search(query, 1, limit, options);
      return response.results;
    } catch (error) {
      console.error('SerpAPI searchFashionItems failed:', { query, error });
      return [];
    }
  }

  // ── Cache helpers ────────────────────────────────────────

  private cacheKey(query: string, startIndex: number, limit: number, surface: string): string {
    return `${CACHE_PREFIX}${surface}_${query}_${startIndex}_${limit}`;
  }

  private async getCachedResults(
    query: string,
    startIndex: number,
    limit: number,
    surface: string
  ): Promise<SearchResponse | null> {
    try {
      const raw = await AsyncStorage.getItem(this.cacheKey(query, startIndex, limit, surface));
      if (!raw) return null;

      const cached = JSON.parse(raw) as { ts: number; data: SearchResponse };
      if (Date.now() - cached.ts > CACHE_TTL || !cached.data?.results?.length) {
        return null;
      }

      return cached.data;
    } catch {
      return null;
    }
  }

  private async cacheResults(
    query: string,
    startIndex: number,
    limit: number,
    surface: string,
    data: SearchResponse
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(
        this.cacheKey(query, startIndex, limit, surface),
        JSON.stringify({ ts: Date.now(), data })
      );
    } catch (err) {
      console.warn('SerpAPI cache write failed:', err);
    }
  }

}

export const serpAPISearchService = new SerpAPISearchService();
