/**
 * Planner-engine item model: a StylistItem plus the extra facts the engine
 * needs (styles, brand, image, bag/heel flags). Pure; no runtime services.
 */
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { resolveStyleId } from '../../style/styleOntology';
import { toStylistItem } from '../attributes/resolve';
import type { StylistItem } from '../types';

export interface EngineItem extends StylistItem {
  /** Ontology style ids from categorization.styles. */
  styles: string[];
  brand?: string;
  /** flat_lay_url || image_url */
  image?: string;
  isBag: boolean;
  /** Footwear whose name matches heel, pump, stiletto or wedge. */
  isHeel: boolean;
}

export interface Outfit {
  core: EngineItem[];
  footwear: EngineItem | null;
  outerwear?: EngineItem;
  accessories: EngineItem[];
  /** Offered, not worn: the best layer for a day that needs none. */
  optionalLayer?: EngineItem;
}

export const BAG_PATTERN = /bag|tote|clutch|purse|backpack|crossbody/i;
const HEEL_PATTERN = /heel|pump|stiletto|wedge/i;

export const CORE_CATEGORIES: ReadonlySet<StylistItem['category']> = new Set([
  'tops',
  'bottoms',
  'dresses',
  'outfit_set',
]);

/** True when an outfit set already includes the given garment (from its photo tags). */
export const setIncludes = (item: StylistItem, part: 'top' | 'bottom' | 'outerwear' | 'dress'): boolean =>
  item.category === 'outfit_set' && !!item.attrs.setContents?.includes(part);

/** True when any core piece is a set that brings its own outer layer (a suit with its blazer). */
export const coreHasOwnOuterwear = (core: readonly StylistItem[]): boolean => core.some(i => setIncludes(i, 'outerwear'));

/** A set that includes a top (or is a dress set) takes no added top. */
export const setTakesNoTop = (item: StylistItem): boolean => setIncludes(item, 'top') || setIncludes(item, 'dress');

export const inBand = (value: number, [lo, hi]: readonly [number, number]): boolean => value >= lo && value <= hi;

function stylesOf(item: SavedWardrobeItem): string[] {
  const raw = item.style_attributes?.categorization?.styles;
  if (!Array.isArray(raw)) return [];
  const ids = raw
    .filter((s): s is string => typeof s === 'string')
    .map(s => resolveStyleId(s))
    .filter((id): id is string => id !== null);
  return [...new Set(ids)];
}

/** Converts saved items to engine items, dropping items made for the opposite gender. */
export function toEngineItems(items: SavedWardrobeItem[], userGender: 'male' | 'female' | null): EngineItem[] {
  const opposite = userGender === 'male' ? 'female' : userGender === 'female' ? 'male' : null;
  const result: EngineItem[] = [];
  for (const saved of items) {
    const base = toStylistItem(saved);
    if (!base) continue;
    if (opposite && base.attrs.effectiveGender === opposite) continue;
    result.push({
      ...base,
      styles: stylesOf(saved),
      brand: saved.brand_override ?? saved.brand ?? undefined,
      image: saved.flat_lay_url || saved.image_url || undefined,
      isBag: base.category === 'accessories' && BAG_PATTERN.test(base.name),
      isHeel: base.category === 'footwear' && HEEL_PATTERN.test(base.name),
    });
  }
  return result;
}
