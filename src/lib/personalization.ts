import type { Profile } from '../types/database.types';

export type ItemTarget = 'male' | 'female' | 'unisex' | 'unknown';
export type PersonalizationGender = Profile['gender'];
export type PersonalizationSurface =
  | 'search'
  | 'chat-search'
  | 'trending'
  | 'feed'
  | 'discover'
  | 'similar'
  | 'planner-match'
  | 'recommendation';

export interface PersonalizationProfileSource {
  gender?: PersonalizationGender | 'other' | string | null;
  styles?: string[] | null;
  preferredStyles?: string[] | null;
  brands?: string[] | null;
  preferredBrands?: string[] | null;
  favoriteColors?: string[] | null;
  sizes?: {
    tops?: string | null;
    bottoms?: string | null;
    shoes?: string | null;
  } | null;
  fitPreference?: string | null;
  budgetRange?: string | null;
}

export interface PersonalizationProfile {
  gender: PersonalizationGender | null;
  strictGenderFiltering: boolean;
  allowedCatalogTargets: Array<'male' | 'female' | 'unisex'>;
  allowedExternalTargets: ItemTarget[];
  queryGenderToken: 'men' | 'women' | null;
  preferredStyles: string[];
  preferredBrands: string[];
  favoriteColors: string[];
  sizes: {
    tops?: string;
    bottoms?: string;
    shoes?: string;
  };
  fitPreference: string | null;
  budgetRange: string | null;
  summary: string;
  signature: string;
}

export interface PersonalizationSummaryOptions {
  label?: string;
}

export interface PersonalizationUserPreferences {
  gender: PersonalizationGender | null;
  strictGenderFiltering: boolean;
  allowedItemTargets: ItemTarget[];
  preferredStyles: string[];
  preferredBrands: string[];
  favoriteColors: string[];
  sizes: {
    tops?: string;
    bottoms?: string;
    shoes?: string;
  };
  fitPreference: string | null;
  budgetRange: string | null;
  summary: string;
}

type SearchResultLike = {
  title?: string;
  url?: string;
  siteName?: string;
  description?: string;
};

const MEN_QUERY_PATTERN = /\b(men|mens|men's|male)\b/i;
const WOMEN_QUERY_PATTERN = /\b(women|womens|women's|female|ladies|lady)\b/i;
const UNISEX_QUERY_PATTERN = /\b(unisex|gender[-\s]?neutral|all[-\s]?gender|all genders|for everyone)\b/i;

const normalizeStringArray = (value: string[] | null | undefined): string[] => {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const item of value ?? []) {
    if (typeof item !== 'string') {
      continue;
    }

    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }

    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    normalized.push(trimmed);
  }

  return normalized;
};

export const normalizePersonalizationGender = (
  value: PersonalizationGender | 'other' | string | null | undefined
): PersonalizationGender | null => {
  if (!value) {
    return null;
  }

  const normalized = String(value).trim().toLowerCase();

  if (!normalized) {
    return null;
  }

  if (['male', 'm', 'men'].includes(normalized)) {
    return 'male';
  }

  if (['female', 'f', 'women', 'woman'].includes(normalized)) {
    return 'female';
  }

  if (['non-binary', 'nonbinary', 'nb', 'other'].includes(normalized)) {
    return 'non-binary';
  }

  if (['prefer-not-to-say', 'prefer_not_to_say', 'prefer not to say'].includes(normalized)) {
    return 'prefer-not-to-say';
  }

  return null;
};

export const buildPersonalizationProfile = (
  source?: PersonalizationProfileSource | null
): PersonalizationProfile => {
  const gender = normalizePersonalizationGender(source?.gender);
  const preferredStyles = normalizeStringArray(source?.preferredStyles ?? source?.styles);
  const preferredBrands = normalizeStringArray(source?.preferredBrands ?? source?.brands);
  const favoriteColors = normalizeStringArray(source?.favoriteColors);
  const sizes = {
    tops: source?.sizes?.tops?.trim() || undefined,
    bottoms: source?.sizes?.bottoms?.trim() || undefined,
    shoes: source?.sizes?.shoes?.trim() || undefined,
  };

  const strictGenderFiltering = gender === 'male' || gender === 'female';
  const queryGenderToken = gender === 'male' ? 'men' : gender === 'female' ? 'women' : null;
  const allowedCatalogTargets = strictGenderFiltering
    ? ([gender, 'unisex'] as Array<'male' | 'female' | 'unisex'>)
    : [];
  const allowedExternalTargets = strictGenderFiltering
    ? ([gender, 'unisex', 'unknown'] as ItemTarget[])
    : (['male', 'female', 'unisex', 'unknown'] as ItemTarget[]);

  const profile: PersonalizationProfile = {
    gender,
    strictGenderFiltering,
    allowedCatalogTargets,
    allowedExternalTargets,
    queryGenderToken,
    preferredStyles,
    preferredBrands,
    favoriteColors,
    sizes,
    fitPreference: source?.fitPreference?.trim() || null,
    budgetRange: source?.budgetRange?.trim() || null,
    summary: '',
    signature: '',
  };

  profile.summary = buildPersonalizationSummary(profile);
  profile.signature = [
    profile.gender ?? 'unknown',
    profile.strictGenderFiltering ? 'strict' : 'broad',
    profile.preferredStyles.join(','),
    profile.preferredBrands.join(','),
    profile.favoriteColors.join(','),
    profile.sizes.tops ?? '',
    profile.sizes.bottoms ?? '',
    profile.sizes.shoes ?? '',
    profile.fitPreference ?? '',
    profile.budgetRange ?? '',
  ].join('|');

  return profile;
};

export const buildPersonalizationSummary = (
  profile: PersonalizationProfile,
  options: PersonalizationSummaryOptions = {}
): string => {
  const label = options.label ?? 'Personalization profile';
  const parts: string[] = [];

  if (profile.gender === 'male') {
    parts.push('gender targeting: men + unisex');
  } else if (profile.gender === 'female') {
    parts.push('gender targeting: women + unisex');
  } else if (profile.gender === 'non-binary') {
    parts.push('gender targeting: broad mix, no strict gender exclusion');
  } else if (profile.gender === 'prefer-not-to-say') {
    parts.push('gender targeting: broad mix, preference not specified');
  } else {
    parts.push('gender targeting: broad mix, no saved preference');
  }

  if (profile.preferredStyles.length > 0) {
    parts.push(`styles: ${profile.preferredStyles.join(', ')}`);
  }

  if (profile.preferredBrands.length > 0) {
    parts.push(`brands: ${profile.preferredBrands.join(', ')}`);
  }

  if (profile.favoriteColors.length > 0) {
    parts.push(`favorite colors: ${profile.favoriteColors.join(', ')}`);
  }

  const sizeParts = [
    profile.sizes.tops ? `tops ${profile.sizes.tops}` : null,
    profile.sizes.bottoms ? `bottoms ${profile.sizes.bottoms}` : null,
    profile.sizes.shoes ? `shoes ${profile.sizes.shoes}` : null,
  ].filter(Boolean);

  if (sizeParts.length > 0) {
    parts.push(`sizes: ${sizeParts.join(', ')}`);
  }

  if (profile.fitPreference) {
    parts.push(`fit: ${profile.fitPreference}`);
  }

  if (profile.budgetRange) {
    parts.push(`budget: ${profile.budgetRange}`);
  }

  return `${label}: ${parts.join('; ')}.`;
};

export const buildAiUserPreferences = (
  profile: PersonalizationProfile
): PersonalizationUserPreferences => ({
  gender: profile.gender,
  strictGenderFiltering: profile.strictGenderFiltering,
  allowedItemTargets: profile.allowedExternalTargets,
  preferredStyles: profile.preferredStyles,
  preferredBrands: profile.preferredBrands,
  favoriteColors: profile.favoriteColors,
  sizes: profile.sizes,
  fitPreference: profile.fitPreference,
  budgetRange: profile.budgetRange,
  summary: profile.summary,
});

export const matchesGenderTarget = (
  profile: PersonalizationProfile,
  itemTarget: ItemTarget | string | null | undefined
): boolean => {
  if (!profile.strictGenderFiltering) {
    return true;
  }

  const normalizedTarget = normalizeItemTarget(itemTarget);
  if (normalizedTarget === 'unknown') {
    return false;
  }

  return profile.allowedCatalogTargets.includes(normalizedTarget);
};

export const buildCatalogGenderTargets = (
  profile: PersonalizationProfile
): Array<'male' | 'female' | 'unisex'> | null => {
  if (!profile.strictGenderFiltering || profile.allowedCatalogTargets.length === 0) {
    return null;
  }

  return profile.allowedCatalogTargets;
};

export const normalizeItemTarget = (
  value: ItemTarget | string | null | undefined
): ItemTarget => {
  if (!value) {
    return 'unknown';
  }

  const normalized = String(value).trim().toLowerCase();

  if (normalized === 'male' || normalized === 'men') {
    return 'male';
  }

  if (normalized === 'female' || normalized === 'women' || normalized === 'woman') {
    return 'female';
  }

  if (
    ['unisex', 'gender-neutral', 'gender neutral', 'all genders', 'all-gender'].includes(
      normalized
    )
  ) {
    return 'unisex';
  }

  return 'unknown';
};

export const inferGenderSignalFromText = (...fragments: Array<string | null | undefined>): ItemTarget => {
  const text = fragments.filter(Boolean).join(' ').toLowerCase();

  if (!text.trim()) {
    return 'unknown';
  }

  if (UNISEX_QUERY_PATTERN.test(text)) {
    return 'unisex';
  }

  const hasMen = MEN_QUERY_PATTERN.test(text);
  const hasWomen = WOMEN_QUERY_PATTERN.test(text);

  if (hasMen && hasWomen) {
    return 'unisex';
  }

  if (hasMen) {
    return 'male';
  }

  if (hasWomen) {
    return 'female';
  }

  return 'unknown';
};

export const inferSearchResultGenderSignal = (result: SearchResultLike): ItemTarget => {
  return inferGenderSignalFromText(
    result.title,
    result.url,
    result.siteName,
    result.description
  );
};

export const shouldKeepExternalTarget = (
  profile: PersonalizationProfile,
  itemTarget: ItemTarget | string | null | undefined
): boolean => {
  const normalizedTarget = normalizeItemTarget(itemTarget);

  if (!profile.strictGenderFiltering) {
    return true;
  }

  if (normalizedTarget === 'unknown') {
    return true;
  }

  return profile.allowedExternalTargets.includes(normalizedTarget);
};

export const augmentSearchQuery = (
  query: string,
  profile: PersonalizationProfile | null | undefined,
  // Retained for API compatibility (every caller passes a surface) and for
  // future surface-specific tuning. Currently every surface gets identical
  // treatment: gender token only. See the note below.
  _surface: PersonalizationSurface
): string => {
  const baseQuery = query.trim();
  if (!baseQuery || !profile) {
    return baseQuery;
  }

  const additions: string[] = [];
  const hasExplicitGender = inferGenderSignalFromText(baseQuery) !== 'unknown';

  if (profile.queryGenderToken && !hasExplicitGender) {
    additions.push(profile.queryGenderToken);
  }

  // Style/brand injection has been removed for ALL surfaces. It previously ran
  // for 'trending'/'feed' and collapsed those browse feeds into a single
  // brand/style (every result became "... casual New Balance"). The gender
  // token above is the only narrowing applied. If a future surface wants
  // preference-weighted queries, branch on `_surface` here.
  //
  // Note: GoogleSearchService.search calls this on EVERY search using
  // options.surface, so this function — not the calling service — is the single
  // point that controls what gets appended.

  if (additions.length === 0) {
    return baseQuery;
  }

  return `${baseQuery} ${additions.join(' ')}`.replace(/\s+/g, ' ').trim();
};

export const getRotatingHint = (values: string[]): string | null => {
  if (values.length === 0) {
    return null;
  }

  if (values.length === 1) {
    return values[0];
  }

  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const weekNumber = Math.ceil(
    ((now.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getDay() + 1) / 7
  );
  const index = Math.abs(weekNumber) % values.length;
  return values[index];
};
