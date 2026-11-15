import { useCallback, useEffect, useRef, useState } from 'react';
import { newArrivalsService, CatalogCountry, CatalogDepartment, CatalogCursor } from '../../services/newArrivalsService';
import type { SearchResult } from '../../services/search';

export function useNewArrivalsFeed(country: CatalogCountry, department: CatalogDepartment, category?: string) {
  const [items, setItems] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const state = useRef<{ generation: number; busy: boolean; cursor: CatalogCursor | null }>({ generation: 0, busy: false, cursor: null });

  const fetchPage = useCallback(async (reset: boolean, forceRefresh = false) => {
    if (state.current.busy && !reset) return;
    if (reset) state.current.generation++;
    const generation = state.current.generation;
    state.current.busy = true;
    if (reset) setLoading(true); else setLoadingMore(true);
    setError(null);
    try {
      const result = await newArrivalsService.getPage({ country, department, category, cursor: reset ? null : state.current.cursor, forceRefresh });
      if (generation !== state.current.generation) return;
      state.current.cursor = result.nextCursor;
      setHasMore(Boolean(result.nextCursor));
      setItems(current => [...new Map([...(reset ? [] : current), ...result.items].map(item => [item.id, item])).values()]);
    } catch (err) {
      if (generation === state.current.generation) setError('Could not load fresh arrivals. Pull to refresh or try again.');
    } finally {
      if (generation === state.current.generation) { state.current.busy = false; setLoading(false); setLoadingMore(false); }
    }
  }, [country, department, category]);

  useEffect(() => {
    setItems([]); state.current.cursor = null; setHasMore(false);
    void fetchPage(true);
    return () => { state.current.generation++; state.current.busy = false; };
  }, [fetchPage]);

  const loadMore = useCallback(() => { if (state.current.cursor) void fetchPage(false); }, [fetchPage]);
  const refresh = useCallback(() => fetchPage(true, true), [fetchPage]);
  return { items, loading, loadingMore, error, hasMore, loadMore, refresh };
}
