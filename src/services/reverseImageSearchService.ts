import { supabase } from '../lib/supabase';
import { logger } from '../lib/logger';

export type ReverseImageMatchType = 'shopping' | 'visual' | 'organic';

export interface ReverseImageMatch {
  id: string;
  title: string;
  link: string;
  source: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  brand?: string;
  price?: {
    display: string;
    value?: number;
    currency?: string;
  };
  snippet?: string;
  matchType: ReverseImageMatchType;
  position: number;
  confidence: number;
}

export interface ReverseImageSearchParams {
  imageUrl: string;
  keywords?: string[];
  brandHints?: string[];
  maxResults?: number;
}

export interface ReverseImageSearchResult {
  success: boolean;
  matches: ReverseImageMatch[];
  topMatch: ReverseImageMatch | null;
  bestGuess?: string | null;
  metadata?: Record<string, any>;
  error?: string;
}

class ReverseImageSearchService {
  async findMatches(params: ReverseImageSearchParams): Promise<ReverseImageSearchResult> {
    try {
      if (!params.imageUrl) {
        return { success: false, matches: [], topMatch: null, error: 'Missing image URL' };
      }

      logger.info('Calling reverse-image-match edge function', {
        maxResults: params.maxResults,
        keywordCount: params.keywords?.length ?? 0,
        brandHintCount: params.brandHints?.length ?? 0,
      }, 'wardrobe');

      const { data, error } = await supabase.functions.invoke('reverse-image-match', {
        body: params,
      });

      if (error) {
        logger.error('reverse-image-match edge function error', error, 'wardrobe');
        return {
          success: false,
          matches: [],
          topMatch: null,
          error: error.message || 'Reverse image search failed',
        };
      }

      const response = data as ReverseImageSearchResult;
      if (!response?.success) {
        return {
          success: false,
          matches: response?.matches ?? [],
          topMatch: response?.topMatch ?? null,
          error: response?.error || 'Reverse image search failed',
        };
      }

      logger.info('Reverse image search completed', {
        totalMatches: response.matches?.length ?? 0,
        bestGuess: response.bestGuess,
      }, 'wardrobe');

      return response;
    } catch (error) {
      logger.error('Reverse image search service error', error, 'wardrobe');
      return {
        success: false,
        matches: [],
        topMatch: null,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}

export const reverseImageSearchService = new ReverseImageSearchService();
