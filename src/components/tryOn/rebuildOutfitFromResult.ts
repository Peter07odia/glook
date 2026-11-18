/**
 * Rebuilds the canvas outfit state from a saved try-on result's
 * `clothing_item_data`. Used by the edit-in-canvas path: when a saved result is
 * loaded back onto the canvas, the image is restored but the garment slots
 * (committedOutfit) are empty — which hides the Pose selector
 * (gated on hasClothesForTryOn) and leaves the Color picker with no layers.
 * Reconstructing the slots from clothing_item_data restores both.
 *
 * This mirrors the slot mapping in VirtualChangingRoomScreen.applyItemToOutfit /
 * normalizeCategoryId for the category values that actually appear in
 * clothing_item_data (dress, top/tops, bottom/bottoms, shoes, outerwear,
 * outfit_set). It intentionally stays self-contained (no detectOutfitSetFromText
 * / alias-table dependencies) since the persisted data uses canonical category
 * words.
 */

export interface OutfitState {
  outfit_set: any;
  tops: any;
  bottoms: any;
  dress: any;
  outerwear: any;
  shoes: any;
  accessories: any[];
}

export const EMPTY_OUTFIT: OutfitState = {
  outfit_set: null,
  tops: null,
  bottoms: null,
  dress: null,
  outerwear: null,
  shoes: null,
  accessories: [],
};

type OutfitSlot = 'outfit_set' | 'tops' | 'bottoms' | 'dress' | 'outerwear' | 'shoes';

const ACCESSORY_CATEGORIES = new Set(['bag', 'bags', 'accessory', 'accessories', 'jewelry', 'jewellery']);

/** Map a persisted clothing-item category to a canvas outfit slot. */
export function categoryToOutfitSlot(category: string | null | undefined): OutfitSlot | null {
  const c = (category || '').toLowerCase().trim();
  if (!c) return null;
  if (c === 'outfit_set' || c === 'set' || c === 'outfit') return 'outfit_set';
  if (c === 'dress' || c === 'dresses' || c.includes('gown')) return 'dress';
  if (c === 'top' || c === 'tops' || c.includes('shirt') || c.includes('blouse')) return 'tops';
  if (
    c === 'bottom' ||
    c === 'bottoms' ||
    c.includes('pant') ||
    c.includes('jean') ||
    c.includes('trouser') ||
    c.includes('short') ||
    c.includes('skirt') ||
    c.includes('legging')
  ) {
    return 'bottoms';
  }
  if (
    c === 'shoe' ||
    c === 'shoes' ||
    c === 'footwear' ||
    c.includes('sneaker') ||
    c.includes('boot') ||
    c.includes('heel') ||
    c.includes('sandal')
  ) {
    return 'shoes';
  }
  if (
    c === 'outerwear' ||
    c.includes('jacket') ||
    c.includes('coat') ||
    c.includes('blazer') ||
    c.includes('cardigan')
  ) {
    return 'outerwear';
  }
  return null;
}

/**
 * Build an OutfitState from a result's clothing_item_data. Unknown categories
 * are skipped. An outfit_set, if present, supersedes individual tops/bottoms/
 * dress slots (matching applyItemToOutfit semantics).
 */
export function rebuildOutfitFromClothingData(clothingData: any): OutfitState {
  const items: any[] = Array.isArray(clothingData?.items) ? clothingData.items : [];
  if (!items.length) return { ...EMPTY_OUTFIT };

  const outfit: OutfitState = { ...EMPTY_OUTFIT };

  for (const raw of items) {
    if (!raw) continue;
    // Accessories (glasses, bags, jewelry) are on the photo too: keep them so
    // the editor knows they are already worn and a re-render doesn't drop them.
    if (ACCESSORY_CATEGORIES.has(String(raw.category || '').toLowerCase().trim())) {
      const key = raw.itemId ?? raw.id ?? raw.name;
      if (outfit.accessories.some(entry => (entry.itemId ?? entry.id ?? entry.name) === key)) continue;
      outfit.accessories = [
        ...outfit.accessories,
        { ...raw, image: raw.image ?? raw.imageUrl ?? null, category: 'accessories' },
      ].slice(-3);
      continue;
    }
    const slot = categoryToOutfitSlot(raw.category);
    if (!slot) continue;

    const stagedItem = {
      ...raw,
      // Canvas components read `image`; persisted items carry `imageUrl`.
      image: raw.image ?? raw.imageUrl ?? null,
      category: slot,
    };

    if (slot === 'outfit_set') {
      outfit.outfit_set = stagedItem;
      outfit.tops = null;
      outfit.bottoms = null;
      outfit.dress = null;
      continue;
    }
    if (slot === 'dress') {
      outfit.dress = stagedItem;
      outfit.outfit_set = null;
      outfit.tops = null;
      outfit.bottoms = null;
      continue;
    }
    // A later step's top or bottoms replaced an earlier dress or set
    // (session items run oldest to newest), matching applyItemToOutfit.
    if (slot === 'tops' || slot === 'bottoms') {
      outfit.dress = null;
      outfit.outfit_set = null;
    }
    outfit[slot] = stagedItem;
  }

  return outfit;
}

const BODY_REGIONS: Record<OutfitSlot, string[]> = {
  outfit_set: ['upper', 'lower'],
  dress: ['upper', 'lower'],
  tops: ['upper'],
  bottoms: ['lower'],
  outerwear: ['outer'],
  shoes: ['feet'],
};
const SLOTS = Object.keys(BODY_REGIONS) as OutfitSlot[];

/**
 * True when the draft takes a garment off the photo without putting anything
 * in its place (e.g. removing a jacket). Only then must the look be redrawn
 * from the avatar. Swaps — including across types, like a dress for a top and
 * bottoms — are edits of the photo: the try-on replaces whatever covers the
 * same part of the body.
 */
export function hasUncoveredRemoval(committed: Partial<OutfitState>, draft: Partial<OutfitState>): boolean {
  return SLOTS.some(slot => {
    if (!committed[slot] || draft[slot]) return false;
    return !BODY_REGIONS[slot].every(region =>
      SLOTS.some(other => other !== slot && draft[other] && BODY_REGIONS[other].includes(region)));
  });
}
