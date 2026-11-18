import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { catalogBrowseService } from '../../services/catalogBrowseService';
import { readDiscoverHistory, saveDiscoverHistory } from '../../services/discoverVisitHistory';
import { canonicalProduct, catalogFacets, filterCatalog, sortCatalog, type CatalogFilters } from '../../lib/catalogDiscovery';
import { freshForYouItems, pinVisibleFirst, type ForYouRefreshOrder } from '../../lib/forYouRefresh';
import type { SearchResult } from '../../services/search/GoogleSearchService';

const PAGE_SIZE = 20;
const AUTO_REFRESH_AFTER = 2 * 60 * 1000;
// Automatic refreshes wait until the tab switch has finished, so catalog work
// never competes with the user's taps.
const SETTLE_MS = 1200;
type RefreshOrder = ForYouRefreshOrder & { scope: string };
interface Options { active?: boolean; userKey?: string }

export function useCatalogDiscovery(category: string, filters: CatalogFilters, preferredBrands: string[] = [], {active = true, userKey = 'guest'}: Options = {}) {
  const [allItems, setAllItems] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(PAGE_SIZE);
  const [refreshOrder, setRefreshOrder] = useState<RefreshOrder | null>(null);
  const [pinned, setPinned] = useState<{scope: string; keys: string[]} | null>(null);
  const scope = JSON.stringify([category, filters, preferredBrands]);
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const mounted = useRef(false);
  const requestId = useRef(0);
  const refreshGeneration = useRef(0);
  const shown = useRef(new Map<string, number>());
  const visitOrder = useRef<ForYouRefreshOrder>({generation:0, known:new Set(), shown:new Map(), previous:new Set()});
  const ready = useRef(false);
  const lastRefresh = useRef(0);
  const tabAwaySince = useRef<number | null>(null);
  const appAwaySince = useRef<number | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const foreground = useRef(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const visible = useRef<SearchResult[]>([]);
  const available = useRef<SearchResult[]>([]);
  const refreshFlight = useRef<{ scope: string; promise: Promise<void> } | null>(null);

  const load = useCallback(async (force = false, order?: RefreshOrder, onlyIfChanged = false) => {
    const request = ++requestId.current;
    setError(null);
    setLoading(true);
    lastRefresh.current = Date.now();
    const receive = (next: SearchResult[]) => {
      if (!mounted.current || request !== requestId.current) return;
      if(!available.current.length) {
        visitOrder.current.known = new Set(next.map(canonicalProduct));
        available.current = next;
        setAllItems(next);
      }
    };
    try {
      const next = await catalogBrowseService.loadIndex(force, receive);
      if (!mounted.current || request !== requestId.current) return;
      if (next === available.current) {
        // Same catalog: nothing to re-sort. Only an explicit pull-to-refresh
        // reshuffles it; an automatic check leaves the feed untouched.
        if (!onlyIfChanged && order && order.scope === currentScope.current) {
          setPinned(null);
          setRefreshOrder(order);
          setCount(PAGE_SIZE);
        }
        return;
      }
      // Keep the visible prefix in place as a cold download/background update
      // completes, so cards do not move underneath a user's finger.
      if((!order || order.scope !== currentScope.current) && available.current.length && visible.current.length) {
        setPinned({scope:currentScope.current, keys:visible.current.map(canonicalProduct)});
      }
      if(!available.current.length)visitOrder.current.known = new Set(next.map(canonicalProduct));
      available.current = next;
      setAllItems(next);
      if (order && order.scope === currentScope.current) {
        setPinned(null);
        setRefreshOrder(order);
        setCount(PAGE_SIZE);
      }
    } catch (e) {
      if (mounted.current && request === requestId.current) setError(e instanceof Error ? e.message : 'Unable to load the collection.');
    } finally {
      if (mounted.current && request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    ready.current = false;
    let cancelled = false;
    void (async () => {
      const history = await readDiscoverHistory(userKey);
      if(cancelled)return;
      shown.current = new Map(history.shown);
      refreshGeneration.current = history.generation + 1;
      visitOrder.current = {generation:refreshGeneration.current, known:new Set(available.current.map(canonicalProduct)), shown:new Map(shown.current), previous:new Set()};
      setRefreshOrder(null);
      setPinned(null);
      setCount(PAGE_SIZE);
      if(available.current.length)setAllItems([...available.current]);
      ready.current = true;
      await load();
    })();
    return () => { cancelled = true; ready.current = false; mounted.current = false; requestId.current++; };
  }, [load, userKey]);

  useEffect(() => { setCount(PAGE_SIZE); setRefreshOrder(null); setPinned(null); }, [scope]);

  const matching = useMemo(() => {
    const sorted = sortCatalog(filterCatalog(allItems, category, filters), category, filters, preferredBrands);
    const forYou = category === 'new arrivals' || category === 'for you';
    if(!forYou || filters.sort !== 'recommended')return sorted;
    const ordered = freshForYouItems(sorted, refreshOrder?.scope === scope ? refreshOrder : visitOrder.current);
    return pinned?.scope === scope ? pinVisibleFirst(ordered, pinned.keys) : ordered;
  }, [allItems, scope, refreshOrder, pinned]);
  const items = useMemo(() => matching.slice(0, count), [matching, count]);
  visible.current = items;
  const facets = useMemo(() => catalogFacets(allItems, category, filters), [allItems, scope]);

  useEffect(() => {
    if(!ready.current || !active || !foreground.current || !items.length || !['new arrivals','for you'].includes(category) || filters.sort !== 'recommended')return;
    const exposure = Date.now();
    for (const item of items) shown.current.set(canonicalProduct(item), exposure);
    saveDiscoverHistory(userKey, refreshGeneration.current, shown.current);
  }, [items, active, category, filters.sort, userKey]);

  const refresh = useCallback((automatic = false) => {
    if (refreshFlight.current?.scope === scope) return refreshFlight.current.promise;
    if(automatic && (!['new arrivals','for you'].includes(category) || filters.sort !== 'recommended'))return load(true, undefined, true);
    const previous = new Set(items.map(canonicalProduct));
    const order: RefreshOrder = {scope, generation:++refreshGeneration.current, known:new Set(allItems.map(canonicalProduct)), shown:new Map(shown.current), previous};
    // Automatic: reshuffle only when a new catalog actually arrived.
    const promise = load(true, order, automatic).finally(() => {
      if (refreshFlight.current?.promise === promise) refreshFlight.current = null;
    });
    refreshFlight.current = { scope, promise };
    return promise;
  }, [allItems, items, scope, load, category, filters.sort]);
  const autoRefresh = useRef(() => {});
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelSettle = () => { if(settleTimer.current){ clearTimeout(settleTimer.current); settleTimer.current = null; } };
  autoRefresh.current = () => {
    if(!ready.current || !activeRef.current || !foreground.current || Date.now()-lastRefresh.current<AUTO_REFRESH_AFTER)return;
    cancelSettle();
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      if(ready.current && activeRef.current && foreground.current)void refresh(true);
    }, SETTLE_MS);
  };
  useEffect(() => cancelSettle, []);
  useEffect(() => {
    if(!active){ cancelSettle(); tabAwaySince.current = Date.now(); }
    else {
      if(tabAwaySince.current !== null && Date.now()-tabAwaySince.current>=AUTO_REFRESH_AFTER)autoRefresh.current();
      tabAwaySince.current = null;
    }
  }, [active]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      const wasForeground = foreground.current;
      foreground.current = state === 'active';
      if(!foreground.current && wasForeground)appAwaySince.current = Date.now();
      if(foreground.current && !wasForeground) {
        if(appAwaySince.current !== null && Date.now()-appAwaySince.current>=AUTO_REFRESH_AFTER)autoRefresh.current();
        appAwaySince.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  const loadMore = useCallback(() => { if (!loading || visible.current.length) setCount(value => value + PAGE_SIZE); }, [loading]);
  return { items, total: matching.length, facets, loading, error, hasMore: count < matching.length, loadingMore: false, loadMore, refresh: useCallback(() => refresh(false), [refresh]) };
}
