export type ScrapingStatus = 'pending' | 'success' | 'failed';

export interface UnifiedSearchResult {
  id: string;
  title: string;
  url: string;
  siteName?: string;
  displayImage?: string;
  description?: string;
  price?: string;
  rating?: number;
  reviewCount?: number;
  availability?: 'in_stock' | 'out_of_stock' | 'unknown';
  isProduct?: boolean;
  confidenceScore?: number;
  scrapingStatus?: ScrapingStatus;
  tags?: string[];
  brand?: string;
  currency?: string;
}

export interface UnifiedSearchStats {
  searched: number;
  productsDetected: number;
  scraped: number;
  cached: number;
  failed: number;
  aiRequired: number;
}

export interface UnifiedSearchResponse {
  results: UnifiedSearchResult[];
  totalResults: number;
  batchSize: number;
  hasMore: boolean;
  stats: UnifiedSearchStats;
  aiInterventionRequired: boolean;
  nextCursor?: string | null;
}

export function createEmptySearchResponse(overrides: Partial<UnifiedSearchResponse> = {}): UnifiedSearchResponse {
  return {
    results: [],
    totalResults: 0,
    batchSize: 10,
    hasMore: false,
    stats: {
      searched: 0,
      productsDetected: 0,
      scraped: 0,
      cached: 0,
      failed: 0,
      aiRequired: 0,
    },
    aiInterventionRequired: false,
    nextCursor: null,
    ...overrides,
  };
}
