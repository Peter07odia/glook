/** Values the wardrobe editor's Dressiness / Warmth / Made for rows start from. */
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { WardrobeStylistOverrides } from '../../wardrobe/wardrobeItemDetails';
import { resolveStylistAttributes } from './resolve';

export function stylistEditorDefaults(item: SavedWardrobeItem): WardrobeStylistOverrides {
  const attrs = resolveStylistAttributes(item);
  return {
    formality: attrs.formality,
    warmth: attrs.warmth,
    ...(attrs.effectiveGender === 'unknown' ? {} : { gender: attrs.effectiveGender }),
  };
}
