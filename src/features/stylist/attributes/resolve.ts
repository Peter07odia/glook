/**
 * Resolves an item's stylist attributes per field:
 * user override > model-derived value > heuristic.
 */
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { wardrobeItemCategory } from '../../chat/categoryInference';
import type {
  Activity,
  Aesthetic,
  ColorFamily,
  GarmentLength,
  Level,
  Metal,
  SetPart,
  Silhouette,
  StyleRole,
  StylistAttributes,
  StylistItem,
  Texture,
  VisualWeight,
} from '../types';
import { colorFamilyOf, colorValueOf, isNeutralColor } from './color';
import { deriveStylistAttributes } from './heuristics';

export interface ModelStylistAttributes {
  formality?: number;
  formalityMax?: number;
  warmth?: number;
  colorValue?: string;
  patternScale?: string;
  statement?: boolean;
  coverage?: string;
  activity?: string;
  silhouette?: string;
  length?: string;
  texture?: string;
  visualWeight?: string;
  metal?: string;
  role?: string;
  aesthetic?: string;
  hasLogoPrint?: boolean;
  colorFamily?: string;
  isNeutral?: boolean;
  setContents?: string[];
  /** Category read from the photo (stylist version 4); used by wardrobeItemCategory. */
  photoCategory?: string;
  /** Who the piece is cut for, read from the photo (stylist version 5); used only when the name does not say. */
  gender?: string;
  confidence?: number;
  /** Tag version of the stored block; absent means version 1 (no style fields). */
  stylistVersion?: number;
}

/** Bump when the model is asked for new fields, so stored items are re-tagged once. */
export const STYLIST_VERSION = 6;

type ModelFields = Partial<
  Pick<
    StylistAttributes,
    | 'formality'
    | 'formalityMax'
    | 'warmth'
    | 'colorValue'
    | 'patternScale'
    | 'statement'
    | 'coverage'
    | 'activity'
    | 'silhouette'
    | 'length'
    | 'texture'
    | 'visualWeight'
    | 'metal'
    | 'role'
    | 'aesthetic'
    | 'hasLogoPrint'
    | 'colorFamily'
    | 'isNeutral'
    | 'setContents'
  >
>;

const COLOR_VALUES = ['light', 'mid', 'dark'] as const;
const PATTERN_SCALES = ['solid', 'small', 'bold'] as const;
const COVERAGES = ['low', 'medium', 'high'] as const;
const ACTIVITIES: readonly Activity[] = ['everyday', 'athletic', 'swim', 'lounge', 'sleep'];
const GENDERS = ['male', 'female', 'unisex'] as const;
export const SILHOUETTES: readonly Silhouette[] = ['fitted', 'regular', 'relaxed', 'oversized'];
export const LENGTHS: readonly GarmentLength[] = ['cropped', 'regular', 'long'];
export const TEXTURES: readonly Texture[] = [
  'knit',
  'denim',
  'leather',
  'suede',
  'silk_satin',
  'cotton',
  'wool_tailored',
  'sheer_lace',
  'technical',
  'sequin_embellished',
  'fur_shearling',
  'other',
];
export const VISUAL_WEIGHTS: readonly VisualWeight[] = ['light', 'medium', 'heavy'];
export const METALS: readonly Metal[] = ['gold', 'silver', 'mixed', 'none'];
export const STYLE_ROLES: readonly StyleRole[] = ['base', 'statement', 'layer'];
export const AESTHETICS: readonly Aesthetic[] = ['classic', 'minimal', 'edgy', 'sporty', 'romantic', 'glam', 'boho', 'street', 'preppy'];
export const COLOR_FAMILIES: readonly ColorFamily[] = [
  'black',
  'white',
  'grey',
  'beige',
  'brown',
  'blue',
  'green',
  'red',
  'pink',
  'yellow',
  'orange',
  'purple',
  'metallic',
];
export const SET_PARTS: readonly SetPart[] = ['top', 'bottom', 'outerwear', 'dress'];
export const PHOTO_CATEGORIES = ['tops', 'bottoms', 'dresses', 'outfit_set', 'outerwear', 'footwear', 'accessories'] as const;
const NEUTRAL_FAMILIES: ReadonlySet<ColorFamily> = new Set(['black', 'white', 'grey', 'beige', 'brown']);

const isLevel = (v: unknown): v is Level => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;
const oneOf = <T extends string>(options: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (options as readonly string[]).includes(v);

export type NormalizedModelStylist = ModelFields & {
  confidence?: number;
  photoCategory?: (typeof PHOTO_CATEGORIES)[number];
  gender?: (typeof GENDERS)[number];
};

export function normalizeModelStylist(raw: unknown): NormalizedModelStylist {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: NormalizedModelStylist = {};
  if (oneOf(PHOTO_CATEGORIES, r.photoCategory)) out.photoCategory = r.photoCategory;
  if (oneOf(GENDERS, r.gender)) out.gender = r.gender;
  if (isLevel(r.formality)) out.formality = r.formality;
  if (out.formality && isLevel(r.formalityMax) && r.formalityMax >= out.formality) out.formalityMax = r.formalityMax;
  if (isLevel(r.warmth)) out.warmth = r.warmth;
  if (oneOf(COLOR_VALUES, r.colorValue)) out.colorValue = r.colorValue;
  if (oneOf(PATTERN_SCALES, r.patternScale)) out.patternScale = r.patternScale;
  if (typeof r.statement === 'boolean') out.statement = r.statement;
  if (oneOf(COVERAGES, r.coverage)) out.coverage = r.coverage;
  if (oneOf(ACTIVITIES, r.activity)) out.activity = r.activity;
  if (oneOf(SILHOUETTES, r.silhouette)) out.silhouette = r.silhouette;
  if (oneOf(LENGTHS, r.length)) out.length = r.length;
  if (oneOf(TEXTURES, r.texture)) out.texture = r.texture;
  if (oneOf(VISUAL_WEIGHTS, r.visualWeight)) out.visualWeight = r.visualWeight;
  if (oneOf(METALS, r.metal)) out.metal = r.metal;
  if (oneOf(STYLE_ROLES, r.role)) out.role = r.role;
  if (oneOf(AESTHETICS, r.aesthetic)) out.aesthetic = r.aesthetic;
  if (typeof r.hasLogoPrint === 'boolean') out.hasLogoPrint = r.hasLogoPrint;
  if (oneOf(COLOR_FAMILIES, r.colorFamily)) out.colorFamily = r.colorFamily;
  if (typeof r.isNeutral === 'boolean') out.isNeutral = r.isNeutral;
  if (Array.isArray(r.setContents)) {
    const parts = SET_PARTS.filter(p => (r.setContents as unknown[]).includes(p));
    if (parts.length) out.setContents = [...parts];
  }
  if (typeof r.confidence === 'number' && r.confidence >= 0 && r.confidence <= 1) out.confidence = r.confidence;
  return out;
}

export function resolveStylistAttributes(item: SavedWardrobeItem): StylistAttributes {
  const heuristic = deriveStylistAttributes(item);
  const { confidence: _confidence, photoCategory: _photoCategory, gender: modelGender, ...model } = normalizeModelStylist(item.style_attributes?.categorization?.stylist);
  const overrides = (item.attribute_overrides ?? {}) as Record<string, unknown>;

  const fromOverrides: Partial<StylistAttributes> = {};
  // A formality override or model formality sets both ends of the range,
  // unless the model also gives its own formalityMax.
  if (model.formality && !model.formalityMax) model.formalityMax = model.formality;
  if (isLevel(overrides.formality)) {
    fromOverrides.formality = overrides.formality;
    fromOverrides.formalityMax = overrides.formality;
  }
  if (isLevel(overrides.warmth)) fromOverrides.warmth = overrides.warmth;
  if (oneOf(GENDERS, overrides.gender)) fromOverrides.effectiveGender = overrides.gender;
  const overrideColor = Array.isArray(overrides.colors) && typeof overrides.colors[0] === 'string' ? overrides.colors[0] : null;
  const overrideFamily = overrideColor ? colorFamilyOf(overrideColor) : null;
  if (overrideColor && overrideFamily) {
    fromOverrides.colorFamily = overrideFamily;
    fromOverrides.colorKnown = true;
    fromOverrides.isNeutral = isNeutralColor(overrideColor);
    fromOverrides.colorValue = colorValueOf(overrideColor);
  }

  const source: StylistAttributes['source'] = Object.keys(fromOverrides).length
    ? 'override'
    : Object.keys(model).length
      ? 'model'
      : 'heuristic';

  // An image-read colour is a known colour; neutrality follows the family unless the model gave it.
  if (model.colorFamily) {
    if (model.isNeutral === undefined) model.isNeutral = NEUTRAL_FAMILIES.has(model.colorFamily);
    (model as Partial<StylistAttributes>).colorKnown = true;
  } else if (model.isNeutral !== undefined) {
    // Neutrality without a colour would contradict the heuristic colour; keep them paired.
    delete model.isNeutral;
  }

  // The photo's read of who a piece is for fills in only when the stored target and the name say nothing.
  const fromModelGender: Partial<StylistAttributes> =
    heuristic.effectiveGender === 'unknown' && modelGender ? { effectiveGender: modelGender } : {};

  const resolved: StylistAttributes = { ...heuristic, ...model, ...fromModelGender, ...fromOverrides, source };
  // An all-over logo or monogram reads as a bold print.
  if (resolved.hasLogoPrint) resolved.patternScale = 'bold';
  // Without a model role, a non-layer piece's role follows the resolved statement flag.
  if (!model.role && heuristic.role !== 'layer') resolved.role = resolved.statement ? 'statement' : 'base';
  return resolved;
}

/** Open-toe shoes, from the photo's sub-type or the name. */
const OPEN_TOE = /\b(sandals?|slides?|flip[- ]?flops?|thongs?|espadrilles?)\b/i;

export function toStylistItem(item: SavedWardrobeItem): StylistItem | null {
  const category = wardrobeItemCategory(item);
  if (!category) return null;
  const attrs = resolveStylistAttributes(item);
  if (category !== 'outfit_set') delete attrs.setContents;
  // An open-toe shoe is hot-weather footwear whatever warmth its photo got
  // (a plaid sandal reads as autumn), unless the user set its warmth.
  const subCategory = item.style_attributes?.categorization?.detectedSubCategory;
  const userWarmth = isLevel((item.attribute_overrides as Record<string, unknown> | null | undefined)?.warmth);
  if (category === 'footwear' && !userWarmth && OPEN_TOE.test(`${item.name} ${typeof subCategory === 'string' ? subCategory : ''}`)) {
    attrs.warmth = 1;
  }
  return { id: item.id, name: item.name, category, attrs };
}
