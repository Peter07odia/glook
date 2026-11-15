import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { catalogBrowseService } from '../../services/catalogBrowseService';
import { canonicalProduct, catalogFacets, filterCatalog, sortCatalog, type CatalogFilters } from '../../lib/catalogDiscovery';
import { freshForYouItems, type ForYouRefreshOrder } from '../../lib/forYouRefresh';
import type { SearchResult } from '../../services/search/GoogleSearchService';

const PAGE_SIZE = 20;
type RefreshOrder = ForYouRefreshOrder & { scope: string };

export function useCatalogDiscovery(category: string, filters: CatalogFilters, preferredBrands: string[] = []) {
  const [allItems, setAllItems] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(PAGE_SIZE);
  const [refreshOrder, setRefreshOrder] = useState<RefreshOrder | null>(null);
  // Compare query values rather than array/object identities supplied by callers.
  const scope = JSON.stringify([category, filters, preferredBrands]);
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const mounted = useRef(false);
  const requestId = useRef(0);
  const refreshGeneration = useRef(0);
  const exposure = useRef(0);
  const shown = useRef(new Map<string, number>());
  const refreshFlight = useRef<{ scope: string; promise: Promise<void> } | null>(null);

  const load = useCallback(async (force = false, order?: RefreshOrder) => {
    const request = ++requestId.current;
    setError(null);
    setLoading(true);
    try {
      const next = await catalogBrowseService.loadIndex(force);
      if (!mounted.current || request !== requestId.current) return;
      setAllItems(next);
      if (order && order.scope === currentScope.current) {
        setRefreshOrder(order);
        setCount(PAGE_SIZE);
      }
    } catch (e) {
      if (mounted.current && request === requestId.current) {
        setError(e instanceof Error ? e.message : 'Unable to load the collection.');
      }
    } finally {
      if (mounted.current && request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; requestId.current++; };
  }, [load]);

  useEffect(() => {
    setCount(PAGE_SIZE);
    setRefreshOrder(null);
  }, [scope]);

  const matching = useMemo(() => {
    const sorted = sortCatalog(filterCatalog(allItems, category, filters), category, filters, preferredBrands);
    const forYou = category === 'new arrivals' || category === 'for you';
    return forYou && filters.sort === 'recommended' && refreshOrder?.scope === scope
      ? freshForYouItems(sorted, refreshOrder)
      : sorted;
  }, [allItems, scope, refreshOrder]);
  const items = useMemo(() => matching.slice(0, count), [matching, count]);
  const facets = useMemo(() => catalogFacets(allItems, category, filters), [allItems, scope]);

  useEffect(() => {
    const visit = ++exposure.current;
    for (const item of items) shown.current.set(canonicalProduct(item), visit);
  }, [items]);

  const refresh = useCallback(() => {
    if (refreshFlight.current?.scope === scope) return refreshFlight.current.promise;
    const previous = new Set(items.map(canonicalProduct));
    const history = new Map(shown.current);
    for (const key of previous) if (!history.has(key)) history.set(key, exposure.current);
    const order: RefreshOrder = {
      scope,
      generation: ++refreshGeneration.current,
      known: new Set(allItems.map(canonicalProduct)),
      shown: history,
      previous,
    };
    const promise = load(true, order).finally(() => {
      if (refreshFlight.current?.promise === promise) refreshFlight.current = null;
    });
    refreshFlight.current = { scope, promise };
    return promise;
  }, [allItems, items, scope, load]);

  const loadMore = useCallback(() => {
    if (!loading) setCount(value => value + PAGE_SIZE);
  }, [loading]);

  return { items, total: matching.length, facets, loading, error, hasMore: count < matching.length, loadingMore: false, loadMore, refresh };
}
