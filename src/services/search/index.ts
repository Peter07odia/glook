// Search Services Barrel Export

export {
  GoogleSearchService,
  createGoogleSearchService,
  googleSearchService,
} from './GoogleSearchService';

export type {
  SearchResult,
  SearchResponse,
  SearchOptions,
} from './GoogleSearchService';

export { SerpAPISearchService, serpAPISearchService } from './SerpAPISearchService';

// Legacy compatibility exports
export { googleSearchService as googleCustomSearchService } from './GoogleSearchService';
