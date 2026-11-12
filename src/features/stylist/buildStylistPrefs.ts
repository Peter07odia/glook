/**
 * Builds the engine's soft-preference input from the user-store fields:
 * styles resolve to canonical style ids, colours to colour families. Unknown
 * values and duplicates are dropped.
 */
import { resolveStyleId } from '../style/styleOntology';
import { colorFamilyOf } from './attributes/color';
import type { StylistPrefs } from './engine/scoring';
import type { ColorFamily } from './types';

export interface BuildStylistPrefsInput {
  styles?: string[] | null;
  favoriteColors?: string[] | null;
  avoidColors?: string[];
  recentlyWornIds: string[];
}

function uniqueNonNull<T>(values: Array<T | null>): T[] {
  const out: T[] = [];
  for (const value of values) {
    if (value !== null && !out.includes(value)) out.push(value);
  }
  return out;
}

const toFamilies = (names: string[] | null | undefined): ColorFamily[] =>
  uniqueNonNull((names ?? []).map(name => colorFamilyOf(name)));

export function buildStylistPrefs(input: BuildStylistPrefsInput): StylistPrefs {
  return {
    preferredStyles: uniqueNonNull((input.styles ?? []).map(style => resolveStyleId(style))),
    favoriteColors: toFamilies(input.favoriteColors),
    avoidColors: toFamilies(input.avoidColors),
    recentlyWornIds: new Set(input.recentlyWornIds),
  };
}
