// Search Services Barrel Export
// Unified interface for all search-related services

export {
  GoogleSearchService,
  createGoogleSearchService,
  googleSearchService
} from './GoogleSearchService';

export type {
  SearchResult,
  SearchResponse,
  SearchOptions
} from './GoogleSearchService';

// Legacy compatibility exports
export { googleSearchService as googleCustomSearchService } from './GoogleSearchService';