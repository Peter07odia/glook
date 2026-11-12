/**
 * Resolves an item's stylist attributes per field:
 * user override > model-derived value > heuristic.
 */
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import { wardrobeItemCategory } from '../../chat/categoryInference';
import type { Activity, Level, StylistAttributes, StylistItem } from '../types';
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
  confidence?: number;
}

type ModelFields = Partial<
  Pick<StylistAttributes, 'formality' | 'formalityMax' | 'warmth' | 'colorValue' | 'patternScale' | 'statement' | 'coverage' | 'activity'>
>;

const COLOR_VALUES = ['light', 'mid', 'dark'] as const;
const PATTERN_SCALES = ['solid', 'small', 'bold'] as const;
const COVERAGES = ['low', 'medium', 'high'] as const;
const ACTIVITIES: readonly Activity[] = ['everyday', 'athletic', 'swim', 'lounge', 'sleep'];
const GENDERS = ['male', 'female', 'unisex'] as const;

const isLevel = (v: unknown): v is Level => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;
const oneOf = <T extends string>(options: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (options as readonly string[]).includes(v);

export function normalizeModelStylist(raw: unknown): ModelFields & { confidence?: number } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: ModelFields & { confidence?: number } = {};
  if (isLevel(r.formality)) out.formality = r.formality;
  if (out.formality && isLevel(r.formalityMax) && r.formalityMax >= out.formality) out.formalityMax = r.formalityMax;
  if (isLevel(r.warmth)) out.warmth = r.warmth;
  if (oneOf(COLOR_VALUES, r.colorValue)) out.colorValue = r.colorValue;
  if (oneOf(PATTERN_SCALES, r.patternScale)) out.patternScale = r.patternScale;
  if (typeof r.statement === 'boolean') out.statement = r.statement;
  if (oneOf(COVERAGES, r.coverage)) out.coverage = r.coverage;
  if (oneOf(ACTIVITIES, r.activity)) out.activity = r.activity;
  if (typeof r.confidence === 'number' && r.confidence >= 0 && r.confidence <= 1) out.confidence = r.confidence;
  return out;
}

export function resolveStylistAttributes(item: SavedWardrobeItem): StylistAttributes {
  const heuristic = deriveStylistAttributes(item);
  const { confidence: _confidence, ...model } = normalizeModelStylist(item.style_attributes?.categorization?.stylist);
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
    fromOverrides.isNeutral = isNeutralColor(overrideColor);
    fromOverrides.colorValue = colorValueOf(overrideColor);
  }

  const source: StylistAttributes['source'] = Object.keys(fromOverrides).length
    ? 'override'
    : Object.keys(model).length
      ? 'model'
      : 'heuristic';

  return { ...heuristic, ...model, ...fromOverrides, source };
}

export function toStylistItem(item: SavedWardrobeItem): StylistItem | null {
  const category = wardrobeItemCategory(item);
  if (!category) return null;
  return { id: item.id, name: item.name, category, attrs: resolveStylistAttributes(item) };
}
