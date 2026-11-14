/**
 * Outfit recipes: eight role-based formulas from the styling research, used
 * so a week does not repeat the same kind of look. Defined by item roles,
 * textures and silhouettes only. Pure; no runtime services.
 */
import type { EngineItem, Outfit } from './engineItem';
import { colourGroup, isStatementPiece } from './styleRules';

export const RECIPE_IDS = [
  'co-ord',
  'statement-coat',
  'long-layer-dress',
  'knit-skirt',
  'silk-tailored',
  'structured-layer-denim',
  'tee-colour-pop',
  'tonal-monochrome',
] as const;

export type RecipeId = (typeof RECIPE_IDS)[number];

const TEE = /\b(?:tee|t-shirt|tank|cami|camisole)s?\b/i;
const SKIRT = /\bskirts?\b/i;
const TROUSERS = /\b(?:trousers?|slacks|tailored|suit pants)\b/i;
const WIDE_LEG = /wide[- ]leg/i;
const STRUCTURED = /\b(?:blazer|jacket|vest|waistcoat)s?\b/i;

const tops = (o: Outfit) => o.core.filter(i => i.category === 'tops');
const bottoms = (o: Outfit) => o.core.filter(i => i.category === 'bottoms');
const isLoose = (i: EngineItem) => i.attrs.silhouette === 'relaxed' || i.attrs.silhouette === 'oversized';

/** A blazer, jacket or vest worn as the third piece: outer layer or a layer-role top. */
const structuredLayer = (o: Outfit): boolean =>
  [...(o.outerwear ? [o.outerwear] : []), ...tops(o)].some(
    i => (i.category === 'outerwear' || i.attrs.role === 'layer') && i.attrs.length !== 'long' && (STRUCTURED.test(i.name) || i.attrs.texture === 'wool_tailored'),
  );

const RECIPES: Array<[RecipeId, (o: Outfit) => boolean]> = [
  ['co-ord', o => o.core.some(i => i.category === 'outfit_set')],
  ['statement-coat', o => !!o.outerwear && isStatementPiece(o.outerwear)],
  ['long-layer-dress', o => o.outerwear?.attrs.length === 'long' && o.core.some(i => i.category === 'dresses')],
  [
    'knit-skirt',
    o =>
      tops(o).some(i => i.attrs.texture === 'knit') &&
      bottoms(o).some(i => SKIRT.test(i.name) && (i.attrs.texture === 'leather' || i.attrs.texture === 'silk_satin')),
  ],
  [
    'silk-tailored',
    o =>
      tops(o).some(i => i.attrs.texture === 'silk_satin') &&
      bottoms(o).some(i => i.attrs.texture === 'wool_tailored' || (TROUSERS.test(i.name) && i.attrs.texture !== 'denim')),
  ],
  [
    'structured-layer-denim',
    o => structuredLayer(o) && bottoms(o).some(i => i.attrs.texture === 'denim' || WIDE_LEG.test(i.name) || isLoose(i)),
  ],
  [
    'tee-colour-pop',
    o => tops(o).some(i => TEE.test(i.name)) && bottoms(o).some(i => !i.attrs.isNeutral || isStatementPiece(i)),
  ],
  [
    'tonal-monochrome',
    o => {
      const pieces = [...o.core, ...(o.outerwear ? [o.outerwear] : []), ...(o.footwear ? [o.footwear] : [])];
      // A defaulted (unknown) colour cannot prove a tonal look.
      if (pieces.some(i => i.attrs.colorKnown === false)) return false;
      const groups = new Set(pieces.map(colourGroup).filter((g): g is string => g !== null));
      return pieces.length >= 2 && groups.size === 1;
    },
  ],
];

/** The first recipe the outfit satisfies, most specific first; 'free' when none fits. */
export function recipeOf(outfit: Outfit): RecipeId | 'free' {
  return RECIPES.find(([, fits]) => fits(outfit))?.[0] ?? 'free';
}
