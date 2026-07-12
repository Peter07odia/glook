import {
  buildFullImagePreparationRequest,
  GarmentPreparationRequest,
} from '../../services/garmentPreparationModel';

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
