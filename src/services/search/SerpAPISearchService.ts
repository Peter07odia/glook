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

const CACHE_PREFIX = 'serpapi_search_';
const CACHE_TTL = 60 * 60 * 1000; // 1 hour

export class SerpAPISearchService {
  /**
   * Main search method — matches GoogleSearchService.search() signature.
   */
  async search(
    query: string,
    startIndex: number = 1,
    limit: number = 20,
    options?: SearchOptions
  ): Promise<SearchResponse> {
    const cacheEnabled = options?.cacheEnabled !== false;

    // Check cache
    if (cacheEnabled) {
      const cached = await this.getCachedResults(query, startIndex, limit);
      if (cached) {
        console.log('✅ SerpAPI: Returning cached results');
        return cached;
      }
    }

    console.log(`🔍 SerpAPI search: "${query}" (limit=${limit})`);

    const { data, error } = await supabase.functions.invoke('fashion-search', {
      body: { query, num: limit },
    });

    if (error) {
      console.error('❌ SerpAPI edge function error:', error);
      throw new Error(`SerpAPI search failed: ${error.message}`);
    }

    if (!data?.success) {
      console.error('❌ SerpAPI response error:', data?.error);
      throw new Error(data?.error || 'SerpAPI search failed');
    }

    const results: SearchResult[] = (data.results || []).map(
      (item: Record<string, unknown>, index: number) => ({
        id: `serp_${this.hashString(item.url as string || `${query}_${index}`)}`,
        title: (item.title as string) || '',
        brand: (item.brand as string) || 'Unknown',
        price: (item.price as string) || undefined,
        image: (item.image as string) || undefined,
        url: (item.url as string) || '',
        description: item.delivery
          ? `${item.merchant || ''} — ${item.delivery}`
          : (item.merchant as string) || undefined,
        siteName: (item.merchant as string) || (item.source as string) || '',
      })
    );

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
      await this.cacheResults(query, startIndex, limit, response);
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

  private cacheKey(query: string, startIndex: number, limit: number): string {
    return `${CACHE_PREFIX}${query}_${startIndex}_${limit}`;
  }

  private async getCachedResults(
    query: string,
    startIndex: number,
    limit: number
  ): Promise<SearchResponse | null> {
    try {
      const raw = await AsyncStorage.getItem(this.cacheKey(query, startIndex, limit));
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
    data: SearchResponse
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(
        this.cacheKey(query, startIndex, limit),
        JSON.stringify({ ts: Date.now(), data })
      );
    } catch (err) {
      console.warn('SerpAPI cache write failed:', err);
    }
  }

  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }
}

export const serpAPISearchService = new SerpAPISearchService();
