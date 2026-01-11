/**
 * Brands Service
 *
 * Service for fetching and managing fashion brands from Supabase
 */

import { supabase } from '../supabase';

export interface Brand {
  id: string;
  'Brand Name': string;
  'Public URL': string | null;
  'Logo Filename': string | null;
  'HTML Image Link': string | null;
  description?: string | null;
  website_url?: string | null;
  is_verified?: boolean;
  created_at?: string;
  // Additional metadata from n8n scraper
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

/**
 * Trigger n8n workflow to scrape brands
 * (Optional - for manual brand data refresh)
 */
export async function triggerBrandScraper(): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const n8nWebhookUrl = process.env.N8N_WEBHOOK_URL;

    if (!n8nWebhookUrl) {
      return {
        success: false,
        message: 'N8N_WEBHOOK_URL not configured'
      };
    }

    const response = await fetch(`${n8nWebhookUrl}/webhook/fashion-brand-logos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        trigger: 'app',
        timestamp: new Date().toISOString()
      })
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return {
      success: true,
      message: 'Brand scraper triggered successfully'
    };
  } catch (error: any) {
    console.error('Error triggering brand scraper:', error);
    return {
      success: false,
      message: `Failed to trigger scraper: ${error.message}`
    };
  }
}
