/**
 * Brands Service
 *
 * Service for fetching and managing fashion brands from Supabase
 */

import { supabase } from '../supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as ExpoImage } from 'expo-image';

export interface Brand {
  // The live brand table has ONLY these columns (verified 2026-07-12):
  // "Brand Name", "Logo Filename", "Public URL", "HTML Image Link".
  // Everything else here is aspirational/legacy — keep optional.
  id?: string;
  'Brand Name': string;
  'Public URL': string | null;
  'Logo Filename'?: string | null;
  'HTML Image Link'?: string | null;
  description?: string | null;
  website_url?: string | null;
  is_verified?: boolean;
  created_at?: string;
  // Optional brand metadata stored in Supabase
  category?: string;
  tier?: 'budget' | 'mass-market' | 'premium' | 'luxury';
}

export interface BrandFilters {
  category?: string;
  tier?: string;
  search?: string;
  verified_only?: boolean;
}

/**
 * Fetch all brands from Supabase with optional filtering
 */
export async function fetchBrands(filters?: BrandFilters): Promise<Brand[]> {
  try {
    let query = supabase
      .from('brand')
      .select('*');

    // Apply filters
    if (filters?.verified_only) {
      query = query.eq('is_verified', true);
    }

    if (filters?.search) {
      query = query.ilike('Brand Name', `%${filters.search}%`);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching brands:', error);
      throw new Error(`Failed to fetch brands: ${error.message}`);
    }

    return data || [];
  } catch (error) {
    console.error('Brands service error:', error);
    throw error;
  }
}

/**
 * Fetch a single brand by ID
 */
export async function fetchBrandById(id: string): Promise<Brand | null> {
  try {
    const { data, error } = await supabase
      .from('brand')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      console.error('Error fetching brand:', error);
      return null;
    }

    return data;
  } catch (error) {
    console.error('Error in fetchBrandById:', error);
    return null;
  }
}

/**
 * Get unique brand categories
 */
export async function fetchBrandCategories(): Promise<string[]> {
  try {
    const brands = await fetchBrands();
    const categories = new Set<string>();

    brands.forEach(brand => {
      if (brand.category) {
        categories.add(brand.category);
      }
    });

    return Array.from(categories).sort();
  } catch (error) {
    console.error('Error fetching brand categories:', error);
    return [];
  }
}

/**
 * Search brands by name with debouncing support
 */
export async function searchBrands(searchQuery: string): Promise<Brand[]> {
  if (!searchQuery.trim()) {
    return fetchBrands();
  }

  return fetchBrands({ search: searchQuery });
}

/**
 * Check if brands table is populated
 */
export async function checkBrandsAvailability(): Promise<{
  available: boolean;
  count: number;
  error?: string;
}> {
  try {
    const { data, error, count } = await supabase
      .from('brand')
      .select('*', { count: 'exact', head: true });

    if (error) {
      return {
        available: false,
        count: 0,
        error: error.message
      };
    }

    return {
      available: (count || 0) > 0,
      count: count || 0
    };
  } catch (error: any) {
    return {
      available: false,
      count: 0,
      error: error.message
    };
  }
}

// --- Cached access -----------------------------------------------------------
//
// The brand table is tiny (~250 rows) and changes rarely, but the onboarding
// brands step used to block on a full network round-trip every mount. This
// cache serves memory → AsyncStorage → network, revalidating stale storage in
// the background so the UI never waits twice.

// Featured allow-list controls which brands seed the honeycomb cluster (order
// matters — earlier brands land nearer the center) and which logos get
// prefetch-warmed. Moved here from BrandSelection so the prefetcher can use it.
// Names must match the brand table's "Brand Name" values exactly (verified 2026-07-12).
export const FEATURED_BRANDS = [
  'The North Face',
  'Lululemon',
  'Balmain',
  'New Balance',
  'Gucci',
  'Aritzia',
  'Stüssy',
  'Nike',
  'Diesel',
  'Burberry',
  'Tory Burch',
  'Zara',
  'Adidas',
  'Uniqlo',
  'COS',
  'Mango',
  'Levis',
  'Reformation',
  'Everlane',
  'Patagonia',
  'Ralph Lauren',
  'Prada',
  'Acne Studios',
  'Carhartt',
  'Vans',
  'Converse',
  'Madewell',
  'Bottega Veneta',
  'Ganni',
  'Skims',
  'Alo',
];

const BRANDS_CACHE_KEY = 'brands_cache_v1';
const BRANDS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// Only the columns the brand picker actually renders.
// Only the columns the brand picker renders — and only columns that actually
// exist in the table (it has no id/category; naming one → PostgREST 400).
const BRAND_PICKER_COLUMNS = '"Brand Name", "Public URL"';

interface BrandsCacheEnvelope {
  at: number;
  brands: Brand[];
}

let memoryBrands: Brand[] | null = null;
let inflightBrands: Promise<Brand[]> | null = null;

export function resetBrandsCacheForTests(): void {
  memoryBrands = null;
  inflightBrands = null;
}

async function fetchBrandsForPicker(): Promise<Brand[]> {
  const { data, error } = await supabase
    .from('brand')
    .select(BRAND_PICKER_COLUMNS);

  if (error) {
    throw new Error(`Failed to fetch brands: ${error.message}`);
  }

  return (data as unknown as Brand[]) || [];
}

async function persistBrandsCache(brands: Brand[]): Promise<void> {
  try {
    const envelope: BrandsCacheEnvelope = { at: Date.now(), brands };
    await AsyncStorage.setItem(BRANDS_CACHE_KEY, JSON.stringify(envelope));
  } catch {
    // Cache persistence is best-effort; the in-memory copy still works.
  }
}

async function refreshBrandsInBackground(): Promise<void> {
  try {
    const fresh = await fetchBrandsForPicker();
    if (fresh.length) {
      memoryBrands = fresh;
      await persistBrandsCache(fresh);
    }
  } catch {
    // Background refresh failures are silent — stale data keeps serving.
  }
}

/**
 * Brand list with memory → AsyncStorage → network fallback and
 * stale-while-revalidate refresh. Never waits on the network when any cached
 * copy exists.
 */
export async function getBrandsCached(): Promise<Brand[]> {
  if (memoryBrands && memoryBrands.length) {
    return memoryBrands;
  }
  if (inflightBrands) {
    return inflightBrands;
  }

  inflightBrands = (async () => {
    try {
      try {
        const raw = await AsyncStorage.getItem(BRANDS_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as BrandsCacheEnvelope;
          if (Array.isArray(parsed.brands) && parsed.brands.length) {
            memoryBrands = parsed.brands;
            if (Date.now() - parsed.at > BRANDS_CACHE_TTL_MS) {
              void refreshBrandsInBackground();
            }
            return parsed.brands;
          }
        }
      } catch {
        // Corrupt/unreadable cache — fall through to the network.
      }

      const fresh = await fetchBrandsForPicker();
      if (fresh.length) {
        memoryBrands = fresh;
        void persistBrandsCache(fresh);
      }
      return fresh;
    } finally {
      inflightBrands = null;
    }
  })();

  return inflightBrands;
}

/**
 * Fire-and-forget warmer: loads the brand list into cache and prefetches the
 * featured brands' logo images so the picker renders instantly. Best-effort —
 * all failures are swallowed.
 */
export async function prefetchBrands(): Promise<void> {
  try {
    const brands = await getBrandsCached();
    if (!brands.length) {
      return;
    }

    const byName = new Map<string, Brand>();
    brands.forEach((brand) => {
      const name = brand['Brand Name'];
      if (name) byName.set(name, brand);
    });

    const logoUrls = FEATURED_BRANDS
      .map((name) => byName.get(name)?.['Public URL'])
      .filter((url): url is string => Boolean(url));

    if (logoUrls.length) {
      await ExpoImage.prefetch(logoUrls);
    }
  } catch {
    // Prefetch is an optimization; never surface errors.
  }
}
