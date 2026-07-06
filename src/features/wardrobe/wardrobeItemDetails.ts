export const WARDROBE_ITEM_NAME_MAX_LENGTH = 80;
export const WARDROBE_ITEM_BRAND_MAX_LENGTH = 60;

export interface WardrobeDetailsUpdate {
  title: string;
  brand: string | null;
}

export function normalizeWardrobeDetails(
  changes: WardrobeDetailsUpdate,
): WardrobeDetailsUpdate {
  const title = changes.title.trim();
  const brand = changes.brand?.trim() || null;

  if (!title) throw new Error('Product name is required');
  if (title.length > WARDROBE_ITEM_NAME_MAX_LENGTH) {
    throw new Error(`Product name must be ${WARDROBE_ITEM_NAME_MAX_LENGTH} characters or fewer`);
  }
  if (brand && brand.length > WARDROBE_ITEM_BRAND_MAX_LENGTH) {
    throw new Error(`Brand must be ${WARDROBE_ITEM_BRAND_MAX_LENGTH} characters or fewer`);
  }

  return { title, brand };
}

export function isWardrobeDetailsDirty(
  original: WardrobeDetailsUpdate,
  draft: WardrobeDetailsUpdate,
): boolean {
  const normalizedOriginal = {
    title: original.title.trim(),
    brand: original.brand?.trim() || null,
  };
  const normalizedDraft = {
    title: draft.title.trim(),
    brand: draft.brand?.trim() || null,
  };

  return normalizedOriginal.title !== normalizedDraft.title
    || normalizedOriginal.brand !== normalizedDraft.brand;
}
