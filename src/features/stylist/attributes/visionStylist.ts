/** Stylist attributes requested from the vision model when an item is added. */
import type { VisionAnalysisResult } from '../../../types/vision';
import { normalizeModelStylist, type ModelStylistAttributes } from './resolve';

export const STYLIST_VISION_PROMPT_BLOCK = `  "stylist": {
    "formality": 1-5 (1 athletic or lounge, 2 casual, 3 smart casual, 4 business, 5 formal or evening),
    "formalityMax": highest level this item can be styled up to; equal to formality if single-purpose,
    "warmth": 1-5 (1 hot weather only, 2 light, 3 mid-weight, 4 warm, 5 deep winter),
    "colorValue": "light|mid|dark",
    "patternScale": "solid|small|bold",
    "statement": true|false,
    "coverage": "low|medium|high",
    "activity": "everyday|athletic|swim|lounge|sleep",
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
    confidence: { type: 'number' },
  },
};

export function buildCategorizationStylist(analysis: VisionAnalysisResult): ModelStylistAttributes | undefined {
  const normalized = normalizeModelStylist(analysis.stylist);
  return Object.keys(normalized).length ? normalized : undefined;
}
