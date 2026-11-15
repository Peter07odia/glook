/**
 * What "Add to wardrobe" sends for a shopping product: every product photo and
 * the catalog facts (department, category, colour), so the wardrobe keeps the
 * gallery and does not re-guess what the catalog already knows.
 */
import { productPhotoGallery } from '../lib/productImages';
import { productColors } from '../lib/catalogDiscovery';
import type { SearchResult } from './search/GoogleSearchService';

/** Most photos kept per item: the front shot plus a few angles. */
export const MAX_WARDROBE_PHOTOS = 6;

export interface WardrobeCatalogFacts {
  department?: 'men' | 'women';
  category?: string;
  kind?: 'clothing' | 'footwear' | 'accessories';
  currentColor?: string;
  retailer?: string;
  styleTags?: string[];
}

export interface WardrobeSaveItem {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  image?: string;
  source?: 'web' | 'database';
  url?: string;
  description?: string;
  /** Every product photo, the main one first. */
  images?: string[];
  catalog?: WardrobeCatalogFacts;
}

export function wardrobeSaveItemFrom(product: SearchResult): WardrobeSaveItem {
  const images = productPhotoGallery([product.image, ...(product.enrichedData?.images ?? [])]).slice(0, MAX_WARDROBE_PHOTOS);
  const c = product.catalog;
  return {
    id: product.id,
    title: product.title,
    brand: product.brand,
    price: product.price,
    originalPrice: product.originalPrice,
    image: images[0] ?? product.image,
    source: 'web',
    url: product.url,
    ...(product.description ? { description: product.description } : {}),
    ...(images.length > 1 ? { images } : {}),
    ...(c
      ? {
          catalog: {
            department: c.department,
            category: c.category,
            kind: c.kind,
            // The shop's listed colour, else the colour word in the title (Discover's own rule).
            currentColor: c.currentColor || productColors(product)[0],
            retailer: c.retailer,
            styleTags: c.styleTags,
          },
        }
      : {}),
  };
}
