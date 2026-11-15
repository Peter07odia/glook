import {
  buildFullImagePreparationRequest,
  GarmentPreparationRequest,
} from '../../services/garmentPreparationModel';
import type { TryOnOutfitLink } from '../../types/navigation';

interface TryOnProductLike {
  title?: string;
  image?: string;
}

/**
 * Maps a chat search/outfit product to the TryOn tab's route params.
 * Returns null when the product can't be tried on (no source image).
 */
export function buildTryOnParams(
  product: TryOnProductLike | null | undefined
): { preparation: GarmentPreparationRequest } | null {
  if (!product?.image) return null;

  const title = product.title?.trim() || 'Selected item';
  return {
    preparation: buildFullImagePreparationRequest({
      sourceImageUrl: product.image,
      sourceTitle: title,
      sourceType: 'search',
      label: title,
    }),
  };
}

interface OutfitPieceLike {
  id: string;
  name: string;
  image?: string;
  category?: string;
  source: 'wardrobe' | 'suggestion';
  wardrobeItemId?: string;
  acceptedSuggestion?: boolean;
}

/**
 * Maps a whole outfit to the TryOn tab's `outfit` param. Owned pieces and
 * accepted suggestions with an image go; plain suggestions stay behind.
 * Returns null when no piece can be tried on.
 */
export function buildOutfitTryOnParams(
  items: OutfitPieceLike[],
  nonce: number,
): { outfit: TryOnOutfitLink } | null {
  const pieces = items
    .filter(item => item.image && (item.source === 'wardrobe' || item.acceptedSuggestion))
    .map(item => ({
      id: item.id,
      ...(item.source === 'wardrobe' ? { wardrobeItemId: item.wardrobeItemId ?? item.id } : {}),
      name: item.name,
      ...(item.category ? { category: item.category } : {}),
      image: item.image as string,
    }));
  return pieces.length ? { outfit: { pieces, nonce } } : null;
}
