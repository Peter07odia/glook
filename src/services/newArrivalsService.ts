import { isFootwearProduct } from '../lib/discoverPresentation';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import type { SearchResult } from './search/GoogleSearchService';

export type CatalogCountry = 'US' | 'CA';
export type CatalogDepartment = 'men' | 'women' | 'all';
export interface Manifest { version: 1; snapshot: string; collectedAt: string; streams: Record<string, { count: number; pages: number }>; browseIndex?: { file: string; count: number } }
export interface CatalogCursor { snapshot: string; stream: string; page: number; pages: number }
export interface NewArrivalsPage { items: SearchResult[]; nextCursor: CatalogCursor | null; collectedAt?: string }
const BUCKET = 'discover-catalog';
const CACHE_KEY = 'new_arrivals_manifest_v1';
const TTL = 5 * 60 * 1000;
let cachedManifest: { value: Manifest; fetchedAt: number } | null = null;
let manifestFlight: Promise<Manifest> | null = null;
const pageFlights = new Map<string, Promise<SearchResult[]>>();

function validManifest(value: unknown): value is Manifest {
  const m = value as Manifest;
  return m?.version === 1 && /^\d{14,20}$/.test(m.snapshot) && Boolean(m.streams) && Number.isFinite(Date.parse(m.collectedAt));
}

export async function getCatalogJson(file: string, bustCache = false): Promise<any> {
  const url = supabase.storage.from(BUCKET).getPublicUrl(file).data.publicUrl + (bustCache ? `?refresh=${Date.now()}` : '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('New Arrivals is temporarily unavailable');
    return await response.json();
  } finally { clearTimeout(timer); }
}

export async function getCatalogManifest(force: boolean): Promise<Manifest> {
  if (!force && cachedManifest && Date.now() - cachedManifest.fetchedAt < TTL) return cachedManifest.value;
  if (manifestFlight) return manifestFlight;
  manifestFlight = (async () => {
    try {
      // The manifest can change independently of the immutable cached files.
      // Every network check bypasses the device's HTTP cache; TTL still limits checks.
      const value = await getCatalogJson('new-arrivals/manifest.json', true);
      if (!validManifest(value)) throw new Error('New Arrivals catalog is invalid');
      cachedManifest = { value, fetchedAt: Date.now() };
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cachedManifest)).catch(() => {});
      return value;
    } catch (error) {
      if (cachedManifest) return cachedManifest.value;
      const saved = await AsyncStorage.getItem(CACHE_KEY).catch(() => null);
      if (saved) {
        try { const cached = JSON.parse(saved); if (validManifest(cached.value)) { cachedManifest = cached; return cached.value; } } catch {}
      }
      throw error;
    }
  })().finally(() => { manifestFlight = null; });
  return manifestFlight;
}

export function isValidCatalogProduct(value: any, country: CatalogCountry, department: CatalogDepartment): value is SearchResult {
  return value?.catalog?.adult === true && value.catalog.country === country
    && ['men', 'women'].includes(value.catalog.department)
    && (department === 'all' || value.catalog.department === department)
    && typeof value.id === 'string' && value.id.startsWith('apify_')
    && typeof value.title === 'string' && Boolean(value.title)
    && typeof value.image === 'string' && value.image.startsWith('https://')
    && typeof value.url === 'string' && value.url.startsWith('https://')
    && ['USD', 'CAD'].includes(value.catalog.currency)
    && Array.isArray(value.enrichedData?.images);
}

export const newArrivalsService = {
  async getPage(options: { country: CatalogCountry; department: CatalogDepartment; category?: string; cursor?: CatalogCursor | null; forceRefresh?: boolean }): Promise<NewArrivalsPage> {
    const { country, department } = options;
    const category = options.category;
    if (category && !['tops','shirts','hoodies','trousers','jeans','jackets','coats','outerwear','dresses','skirts','jumpsuits','sets','footwear'].includes(category)) throw new Error('Invalid catalog category');
    const stream = `${country}:${department}${category ? `:${category}` : ''}`;
    let cursor = options.cursor;
    let collectedAt: string | undefined;
    if (!cursor) {
      const m = await getCatalogManifest(Boolean(options.forceRefresh));
      collectedAt = m.collectedAt;
      const info = m.streams[stream];
      if (!info?.pages || !info.count) return { items: [], nextCursor: null, collectedAt };
      cursor = { snapshot: m.snapshot, stream, page: 1, pages: info.pages };
    }
    if (cursor.stream !== stream || !/^\d{14,20}$/.test(cursor.snapshot) || !Number.isInteger(cursor.page) || cursor.page < 1 || cursor.page > cursor.pages || cursor.pages > 500) throw new Error('Invalid New Arrivals page');
    const file = `new-arrivals/${cursor.snapshot}/${stream.replace(/:/g, '-')}/${cursor.page}.json`;
    let flight = pageFlights.get(file);
    if (!flight) {
      flight = (async () => {
        const key = `new_arrivals_page:${file}`;
        let payload: any;
        try { payload = await getCatalogJson(file); await AsyncStorage.setItem(key, JSON.stringify(payload)).catch(() => {}); }
        catch (error) { const cached = await AsyncStorage.getItem(key).catch(() => null); if (!cached) throw error; payload = JSON.parse(cached); }
        if (payload?.version !== 1 || !Array.isArray(payload.items) || payload.items.length > 20) throw new Error('Invalid New Arrivals products');
        return payload.items.filter((item: unknown) => isValidCatalogProduct(item, country, department) && (category === 'footwear' ? isFootwearProduct(item as SearchResult) : !isFootwearProduct(item as SearchResult)));
      })().finally(() => pageFlights.delete(file));
      pageFlights.set(file, flight);
    }
    const items = await flight;
    const nextCursor = cursor.page < cursor.pages ? { ...cursor, page: cursor.page + 1 } : null;
    // A page containing only excluded shoes must not strand an empty feed.
    if (!items.length && nextCursor) {
      const next = await newArrivalsService.getPage({ country, department, category, cursor: nextCursor });
      return { ...next, collectedAt: collectedAt || next.collectedAt };
    }
    return { items, nextCursor, collectedAt };
  },
};
