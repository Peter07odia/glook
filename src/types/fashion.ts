/**
 * Fashion-related type definitions
 */

export type CategoryType = 
  | 'all'
  | 'outfit_set'
  | 'tops'
  | 'bottoms'
  | 'dresses'
  | 'outerwear'
  | 'shoes'
  | 'footwear'
  | 'accessories';

export interface WardrobeItem {
  id: string;
  name: string;
  category: CategoryType;
  price?: string;
  brand?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  source?: 'search' | 'upload' | 'tryOn';
  createdAt?: string;
  updatedAt?: string;
}

export interface FashionItem {
  id: string;
  title: string;
  brand?: string;
  price?: string;
  originalPrice?: string;
  image?: string;
  url?: string;
  category?: CategoryType;
  description?: string;
}

export interface TryOnResult {
  id: string;
  user_id: string;
  avatar_id?: string;
  fashion_item_id?: string;
  result_image_url: string;
  processing_status: 'pending' | 'processing' | 'completed' | 'failed';
  error_message?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at?: string;
  variations?: TryOnVariation[];
}

export interface TryOnVariation {
  id: string;
  tryon_result_id: string;
  user_id: string;
  variation_type: 'color' | 'pose' | 'scene';
  variation_value: string;
  image_url: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface ColorVariationResult {
  success: boolean;
  variationImageUrl?: string;
  baseVariation?: TryOnVariation;
  variation?: TryOnVariation;
  error?: string;
}
