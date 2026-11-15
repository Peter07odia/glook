/** Stylist attributes requested from the vision model when an item is added. */
import type { VisionAnalysisResult } from '../../../types/vision';
import {
  AESTHETICS,
  COLOR_FAMILIES,
  LENGTHS,
  METALS,
  normalizeModelStylist,
  SET_PARTS,
  SILHOUETTES,
  STYLE_ROLES,
  STYLIST_VERSION,
  TEXTURES,
  VISUAL_WEIGHTS,
  type ModelStylistAttributes,
} from './resolve';

/** One line per style field, shared by the vision prompt and the text backfill prompt. */
export const STYLE_FIELD_MEANINGS: Array<[field: string, values: readonly string[], meaning: string]> = [
  ['silhouette', SILHOUETTES, 'how the piece sits on the body'],
  ['length', LENGTHS, 'cropped sits above the waist or ankle; long is midi, maxi or a below-hip layer'],
  ['texture', TEXTURES, 'the main surface the eye reads'],
  ['visualWeight', VISUAL_WEIGHTS, 'how heavy it looks, mainly shoes and bags: delicate sandal light, sneaker medium, chunky boot heavy'],
  ['metal', METALS, 'colour of hardware or metallic finish'],
  ['role', STYLE_ROLES, 'base is a quiet foundation, statement draws the eye, layer is worn over other pieces'],
];

/**
 * Version 3 fields, read from the photo: mood, logo print, the colour the eye
 * sees, and what an outfit set already includes. Shared by the add-item vision
 * prompt and the image backfill prompt.
 */
export const PHOTO_FIELD_LINES: Array<[field: string, values: string, meaning: string]> = [
  ['aesthetic', AESTHETICS.join('|'), 'the mood the piece reads as in the photo'],
  ['hasLogoPrint', 'true|false', 'true only for an all-over logo or monogram print (e.g. a monogram canvas bag)'],
  ['colorFamily', COLOR_FAMILIES.join('|'), 'the dominant colour you see in the photo, not the colour in the name'],
  ['isNeutral', 'true|false', 'true when the dominant colour styles as a neutral (black, white, grey, beige, brown, navy, denim)'],
  ['setContents', `[${SET_PARTS.join('|')}]`, 'whenever the photo shows more than one garment (a set): which garments it includes, e.g. a suit is ["outerwear","bottom"], a shirt and skirt set is ["top","bottom"]; omit for a single garment'],
];

/** The photo field names (versions 3 and 4), for merging a re-tag into a stored block. */
export const PHOTO_FIELDS = PHOTO_FIELD_LINES.map(([field]) => field);

export const STYLIST_VISION_PROMPT_BLOCK = `  "stylist": {
    "formality": 1-5 (1 athletic or lounge, 2 casual, 3 smart casual, 4 business, 5 formal or evening),
    "formalityMax": highest level this item can be styled up to; equal to formality if single-purpose,
    "warmth": 1-5 (1 hot weather only, 2 light, 3 mid-weight, 4 warm, 5 deep winter),
    "colorValue": "light|mid|dark",
    "patternScale": "solid|small|bold",
    "statement": true|false,
    "coverage": "low|medium|high",
    "activity": "everyday|athletic|swim|lounge|sleep",
${STYLE_FIELD_MEANINGS.map(([field, values, meaning]) => `    "${field}": "${values.join('|')}" (${meaning}),`).join('\n')}
${PHOTO_FIELD_LINES.map(([field, values, meaning]) => `    "${field}": ${values} (${meaning}),`).join('\n')}
    "confidence": 0.0-1.0
  }`;

const level = { type: 'integer', minimum: 1, maximum: 5 };

export const STYLIST_VISION_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    formality: level,
    formalityMax: level,
    warmth: level,
    colorValue: { type: 'string', enum: ['light', 'mid', 'dark'] },
    patternScale: { type: 'string', enum: ['solid', 'small', 'bold'] },
    statement: { type: 'boolean' },
    coverage: { type: 'string', enum: ['low', 'medium', 'high'] },
    activity: { type: 'string', enum: ['everyday', 'athletic', 'swim', 'lounge', 'sleep'] },
    ...Object.fromEntries(STYLE_FIELD_MEANINGS.map(([field, values]) => [field, { type: 'string', enum: [...values] }])),
    aesthetic: { type: 'string', enum: [...AESTHETICS] },
    hasLogoPrint: { type: 'boolean' },
    colorFamily: { type: 'string', enum: [...COLOR_FAMILIES] },
    isNeutral: { type: 'boolean' },
    setContents: { type: 'array', items: { type: 'string', enum: [...SET_PARTS] } },
    confidence: { type: 'number' },
  },
};

export function buildCategorizationStylist(analysis: VisionAnalysisResult): ModelStylistAttributes | undefined {
  const normalized = normalizeModelStylist(analysis.stylist);
  return Object.keys(normalized).length ? { ...normalized, stylistVersion: STYLIST_VERSION } : undefined;
}
