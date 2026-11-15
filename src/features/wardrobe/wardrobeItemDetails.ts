import type { CategoryType } from '../../services/itemCategorizationService';
import { WARDROBE_CATEGORY_OPTIONS } from '../../constants/wardrobeCategories';
import { WARDROBE_SHADES } from '../../constants/wardrobeColorPalette';

export const WARDROBE_ITEM_NAME_MAX_LENGTH = 80;
export const WARDROBE_ITEM_BRAND_MAX_LENGTH = 60;
export const WARDROBE_BRAND_SUGGESTION_LIMIT = 6;

// Every shade the picker offers; each maps to a filter family (see wardrobeColorPalette).
export const WARDROBE_COLOR_OPTIONS: readonly string[] = WARDROBE_SHADES.map(shade => shade.value);
export const WARDROBE_SEASON_OPTIONS = ['spring', 'summer', 'fall', 'winter'] as const;
export const WARDROBE_OCCASION_OPTIONS = [
  'casual', 'work', 'formal', 'party', 'travel', 'outdoor', 'workout',
] as const;

export type WardrobeAttributeKey = 'colors' | 'seasons' | 'occasions';
export type WardrobeAttributes = Record<WardrobeAttributeKey, string[]>;

export const WARDROBE_ATTRIBUTE_OPTIONS: Record<WardrobeAttributeKey, readonly string[]> = {
  colors: WARDROBE_COLOR_OPTIONS,
  seasons: WARDROBE_SEASON_OPTIONS,
  occasions: WARDROBE_OCCASION_OPTIONS,
};

const ATTRIBUTE_KEYS: WardrobeAttributeKey[] = ['colors', 'seasons', 'occasions'];

export type StylistLevel = 1 | 2 | 3 | 4 | 5;

/** Gem stylist corrections; each key is only present when the user set it. */
export interface WardrobeStylistOverrides {
  formality?: StylistLevel;
  warmth?: StylistLevel;
  gender?: 'male' | 'female' | 'unisex';
}

export const STYLIST_LEVEL_LABELS = {
  formality: ['Sporty', 'Casual', 'Smart casual', 'Business', 'Formal'],
  warmth: ['Very light', 'Light', 'Medium', 'Warm', 'Very warm'],
} as const;

export const STYLIST_GENDER_LABELS = [
  { value: 'female', label: 'Women' },
  { value: 'male', label: 'Men' },
  { value: 'unisex', label: 'Anyone' },
] as const;

export interface WardrobeDetailsUpdate {
  title: string;
  brand: string | null;
  // Optional so callers that only edit name/brand leave the category untouched.
  category?: CategoryType | null;
  // Optional for the same reason: only sent when the user changed a tag.
  attributes?: WardrobeAttributes;
  // Optional: only the stylist values the user changed.
  stylist?: WardrobeStylistOverrides;
}

const isStylistLevel = (value: unknown): value is StylistLevel => (
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5
);
const STYLIST_GENDERS = ['male', 'female', 'unisex'] as const;

export function normalizeStylistOverrides(value: unknown): WardrobeStylistOverrides {
  const source = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const result: WardrobeStylistOverrides = {};
  if (isStylistLevel(source.formality)) result.formality = source.formality;
  if (isStylistLevel(source.warmth)) result.warmth = source.warmth;
  if ((STYLIST_GENDERS as readonly unknown[]).includes(source.gender)) {
    result.gender = source.gender as WardrobeStylistOverrides['gender'];
  }
  return result;
}

/**
 * The personal attribute_overrides object after an edit. Tags (colours,
 * seasons, occasions) and stylist values are merged into what is saved,
 * so editing one never erases the other.
 */
export function mergeAttributeOverrides(
  existing: unknown,
  attributes?: WardrobeAttributes,
  stylist?: WardrobeStylistOverrides,
): Record<string, unknown> {
  const source = (existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}) as Record<string, unknown>;
  const merged: Record<string, unknown> = {};
  for (const key of ATTRIBUTE_KEYS) {
    if (Array.isArray(source[key])) merged[key] = normalizeWardrobeAttributes(source)[key];
  }
  Object.assign(merged, normalizeStylistOverrides(source));
  if (attributes) Object.assign(merged, normalizeWardrobeAttributes(attributes));
  if (stylist) Object.assign(merged, normalizeStylistOverrides(stylist));
  return merged;
}

/** Only the stylist keys whose value differs from what the editor started with. */
export function changedStylistOverrides(
  original: WardrobeStylistOverrides | undefined,
  draft: WardrobeStylistOverrides | undefined,
): WardrobeStylistOverrides {
  const before = normalizeStylistOverrides(original);
  const after = normalizeStylistOverrides(draft);
  const changed: WardrobeStylistOverrides = {};
  if (after.formality !== undefined && after.formality !== before.formality) changed.formality = after.formality;
  if (after.warmth !== undefined && after.warmth !== before.warmth) changed.warmth = after.warmth;
  if (after.gender !== undefined && after.gender !== before.gender) changed.gender = after.gender;
  return changed;
}

const stylistKey = (value: WardrobeStylistOverrides | undefined): string => {
  const n = normalizeStylistOverrides(value);
  return `${n.formality ?? ''}|${n.warmth ?? ''}|${n.gender ?? ''}`;
};

// Keeps only known values, in the picker's order, without duplicates.
export function normalizeWardrobeAttributes(value: unknown): WardrobeAttributes {
  const source = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const result = {} as WardrobeAttributes;
  for (const key of ATTRIBUTE_KEYS) {
    const picked = new Set(
      (Array.isArray(source[key]) ? source[key] as unknown[] : [])
        .filter((entry): entry is string => typeof entry === 'string')
        .map(entry => entry.trim().toLowerCase()),
    );
    result[key] = WARDROBE_ATTRIBUTE_OPTIONS[key].filter(option => picked.has(option));
  }
  return result;
}

export function areWardrobeAttributesEqual(
  a: WardrobeAttributes | undefined,
  b: WardrobeAttributes | undefined,
): boolean {
  const left = normalizeWardrobeAttributes(a);
  const right = normalizeWardrobeAttributes(b);
  return ATTRIBUTE_KEYS.every(key => left[key].join('|') === right[key].join('|'));
}

export function toggleWardrobeAttribute(
  attributes: WardrobeAttributes | undefined,
  key: WardrobeAttributeKey,
  value: string,
): WardrobeAttributes {
  const current = normalizeWardrobeAttributes(attributes);
  const selected = current[key].includes(value)
    ? current[key].filter(entry => entry !== value)
    : [...current[key], value];
  return normalizeWardrobeAttributes({ ...current, [key]: selected });
}

const isCategoryType = (value: unknown): value is CategoryType => (
  WARDROBE_CATEGORY_OPTIONS.some(option => option.type === value)
);

const normalizeCategory = (value: unknown): CategoryType | null => (
  isCategoryType(value) ? value : null
);

export function normalizeWardrobeDetails(
  changes: WardrobeDetailsUpdate,
): WardrobeDetailsUpdate {
  const title = changes.title.trim();
  const brand = changes.brand?.trim() || null;

  if (!title) throw new Error('Product name is required');
  if (title.length > WARDROBE_ITEM_NAME_MAX_LENGTH) {
    throw new Error(`Product name must be ${WARDROBE_ITEM_NAME_MAX_LENGTH} characters or fewer`);
  }
  if (brand && brand.length > WARDROBE_ITEM_BRAND_MAX_LENGTH) {
    throw new Error(`Brand must be ${WARDROBE_ITEM_BRAND_MAX_LENGTH} characters or fewer`);
  }

  const category = normalizeCategory(changes.category);
  return {
    title,
    brand,
    ...(category ? { category } : {}),
    ...(changes.attributes ? { attributes: normalizeWardrobeAttributes(changes.attributes) } : {}),
    ...(changes.stylist && Object.keys(normalizeStylistOverrides(changes.stylist)).length
      ? { stylist: normalizeStylistOverrides(changes.stylist) }
      : {}),
  };
}

export function isWardrobeDetailsDirty(
  original: WardrobeDetailsUpdate,
  draft: WardrobeDetailsUpdate,
): boolean {
  const normalizedOriginal = {
    title: original.title.trim(),
    brand: original.brand?.trim() || null,
    category: normalizeCategory(original.category),
  };
  const normalizedDraft = {
    title: draft.title.trim(),
    brand: draft.brand?.trim() || null,
    category: normalizeCategory(draft.category),
  };

  return normalizedOriginal.title !== normalizedDraft.title
    || normalizedOriginal.brand !== normalizedDraft.brand
    || normalizedOriginal.category !== normalizedDraft.category
    || !areWardrobeAttributesEqual(original.attributes, draft.attributes)
    || stylistKey(original.stylist) !== stylistKey(draft.stylist);
}

// "Levi's", "levis" and "LÉVIS" all compare as "levis".
const brandSearchKey = (value: string): string => value
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const compactKey = (value: string): string => brandSearchKey(value).replace(/ /g, '');

export function mergeBrandNames(...sources: Array<Array<string | null | undefined>>): string[] {
  const byKey = new Map<string, string>();
  for (const source of sources) {
    for (const name of source) {
      const trimmed = typeof name === 'string' ? name.trim() : '';
      if (!trimmed || trimmed === 'Unknown Brand') continue;
      const key = compactKey(trimmed);
      if (key && !byKey.has(key)) byKey.set(key, trimmed);
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

export function suggestBrands(
  query: string,
  brands: string[],
  limit = WARDROBE_BRAND_SUGGESTION_LIMIT,
): string[] {
  const typed = compactKey(query);
  if (!typed) return [];

  const ranked: Array<{ name: string; rank: number }> = [];
  for (const name of brands) {
    const words = brandSearchKey(name);
    const compact = words.replace(/ /g, '');
    // Once the brand is typed exactly there is nothing left to suggest.
    if (compact === typed) return [];

    let rank = -1;
    if (compact.startsWith(typed)) rank = 0;
    else if (words.split(' ').some(word => word.startsWith(typed))) rank = 1;
    else if (typed.length >= 3 && compact.includes(typed)) rank = 2;
    if (rank >= 0) ranked.push({ name, rank });
  }

  return ranked
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(entry => entry.name);
}
