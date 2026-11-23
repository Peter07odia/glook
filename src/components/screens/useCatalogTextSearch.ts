import { useCallback, useEffect, useRef, useState } from 'react';
import { catalogBrowseService } from '../../services/catalogBrowseService';
import { searchCatalogInSteps } from '../../lib/catalogSearch';
import type { SearchResult } from '../../services/search/GoogleSearchService';

// A first install may still be downloading the ~12 MB catalog. Web results
// should never wait on that, so the catalog tab gives up after this long.
const CATALOG_WAIT_MS = 10_000;

/** Text search over the scraped catalog, run alongside the SerpAPI web search. */
export function useCatalogTextSearch(department: 'women' | 'men' | null) {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  const reset = useCallback(() => {
    request.current++;
    setResults([]);
    setSearching(false);
    setUnavailable(false);
  }, []);

  const run = useCallback(async (query: string) => {
    const id = ++request.current;
    setResults([]);
    setUnavailable(false);
    setSearching(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const items = await Promise.race([
        catalogBrowseService.loadIndex(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Catalog still loading')), CATALOG_WAIT_MS); }),
      ]);
      if (id !== request.current) return;
      const found = await searchCatalogInSteps(items, query, { department });
      if (id === request.current) setResults(found);
    } catch {
      if (id === request.current) setUnavailable(true);
    } finally {
      clearTimeout(timer);
      if (id === request.current) setSearching(false);
    }
  }, [department]);

  return { results, searching, unavailable, run, reset };
}
