/** Stylist attributes requested from the vision model when an item is added. */
import type { VisionAnalysisResult } from '../../../types/vision';
import {
  LENGTHS,
  METALS,
  normalizeModelStylist,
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
    confidence: { type: 'number' },
  },
};

export function buildCategorizationStylist(analysis: VisionAnalysisResult): ModelStylistAttributes | undefined {
  const normalized = normalizeModelStylist(analysis.stylist);
  return Object.keys(normalized).length ? { ...normalized, stylistVersion: STYLIST_VERSION } : undefined;
}
