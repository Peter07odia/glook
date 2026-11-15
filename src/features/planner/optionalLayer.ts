/**
 * The planner's optional layer: a layer offered (not worn) on a day that needs
 * no outerwear. "Add" moves it into the outfit. Pure.
 */
import { nounOf } from '../stylist/engine/styleRules';
import type { PlannedOutfit } from './types';

/** The outfit with its optional layer worn: placed before the accessories, offer cleared. Same object when there is none. */
export function addOptionalLayer(outfit: PlannedOutfit): PlannedOutfit {
  const layer = outfit.optionalLayer;
  if (!layer) return outfit;
  const { optionalLayer: _offered, ...rest } = outfit;
  const firstAccessory = outfit.items.findIndex(i => i.category === 'accessories');
  const at = firstAccessory < 0 ? outfit.items.length : firstAccessory;
  return { ...rest, items: [...outfit.items.slice(0, at), layer, ...outfit.items.slice(at)] };
}

/** "Optional layer: the leather jacket — if it's chilly". */
export const optionalLayerLine = (outfit: PlannedOutfit): string | null =>
  outfit.optionalLayer ? `Optional layer: the ${nounOf(outfit.optionalLayer)} — if it's chilly` : null;
