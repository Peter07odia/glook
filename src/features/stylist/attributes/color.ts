import { canonicalColor } from '../../wardrobe/wardrobeLibrary';
import type { ColorFamily, StylistAttributes } from '../types';

/** Names the wardrobe canonicaliser does not cover; checked first. */
const EXTRA_FAMILIES: Array<[RegExp, ColorFamily]> = [
  [/ivory|off[- ]?white|ecru/, 'white'],
  [/charcoal|slate/, 'grey'],
  [/khaki|nude|sand|taupe/, 'beige'],
  [/emerald|sage|khaki green/, 'green'],
  [/\bwash\b|chambray|indigo/, 'blue'],
];

/** Trend colours and prints that style as neutrals even though their family is not neutral. */
const TREND_NEUTRALS = /chocolate|espresso|burgundy|oxblood|\bwine\b|camel|cream|taupe|olive|leopard|animal print/;

const NEUTRAL_FAMILIES: ReadonlySet<ColorFamily> = new Set(['black', 'white', 'grey', 'beige', 'brown']);

const LIGHT = /white|ivory|cream|pastel|blush|sky|light|pale|beige|sand|nude/;
const DARK = /black|navy|charcoal|burgundy|forest|chocolate|espresso|dark|deep|plum|emerald|brown/;

export function colorFamilyOf(name: string | null | undefined): ColorFamily | null {
  const value = name?.trim().toLowerCase();
  if (!value) return null;
  const extra = EXTRA_FAMILIES.find(([pattern]) => pattern.test(value));
  if (extra) return extra[1];
  return (canonicalColor(value) as ColorFamily | null) ?? null;
}

export function isNeutralColor(name: string | null | undefined): boolean {
  const value = name?.trim().toLowerCase();
  if (!value) return false;
  if (/navy|denim|\bwash\b|chambray/.test(value)) return true;
  if (TREND_NEUTRALS.test(value)) return true;
  const family = colorFamilyOf(value);
  return family !== null && NEUTRAL_FAMILIES.has(family);
}

export function colorValueOf(name: string | null | undefined): StylistAttributes['colorValue'] {
  const value = name?.trim().toLowerCase() ?? '';
  if (LIGHT.test(value)) return 'light';
  if (DARK.test(value)) return 'dark';
  return 'mid';
}
