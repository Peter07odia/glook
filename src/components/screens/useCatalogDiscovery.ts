import { useCallback, useEffect, useMemo, useState } from 'react';
import { catalogBrowseService } from '../../services/catalogBrowseService';
import { catalogFacets, filterCatalog, sortCatalog, type CatalogFilters } from '../../lib/catalogDiscovery';
import type { SearchResult } from '../../services/search/GoogleSearchService';
export function useCatalogDiscovery(category: string, filters: CatalogFilters, preferredBrands: string[] = []) {
 const [allItems,setAllItems]=useState<SearchResult[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState<string|null>(null),[count,setCount]=useState(20);
 const load=useCallback(async(force=false)=>{setError(null);setLoading(true);try{setAllItems(await catalogBrowseService.loadIndex(force));}catch(e){setError(e instanceof Error?e.message:'Unable to load the collection.');}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{setCount(20);},[category,filters]);
 const matching=useMemo(()=>sortCatalog(filterCatalog(allItems,category,filters),category,filters,preferredBrands),[allItems,category,filters,preferredBrands]);
 const facets=useMemo(()=>catalogFacets(allItems,category,filters),[allItems,category,filters]);
 return { items:matching.slice(0,count), total:matching.length, facets, loading, error, hasMore:count<matching.length, loadingMore:false,
  loadMore:useCallback(()=>setCount(c=>c+20),[]), refresh:useCallback(()=>load(true),[load]) };
}
