import { ImageSourcePropType } from 'react-native';

export interface DefaultModel {
  id: string;
  name: string;
  bodyType: string;
  gender: 'female' | 'male';
  localPath: ImageSourcePropType;
  description: string;
  avatar_type: 'generic';
  quality_score: number;
}

const buildModelDescription = (name: string, focus: string) => `${name} is tailored for ${focus}`;

// Only two default models are surfaced: Sabrina (female) and Carl (male).
// The other models' images still exist in assets/ but are intentionally not
// listed here so the app offers a minimal default set alongside the user's own avatar.
export const DEFAULT_MODELS: DefaultModel[] = [
  {
    id: 'default-sabrina',
    name: 'Sabrina',
    bodyType: 'curvy',
    gender: 'female',
    localPath: require('../../assets/new default models/Sabrina.png'),
    description: buildModelDescription('Sabrina', 'curvy shapes and plus-size styling'),
    avatar_type: 'generic',
    quality_score: 95
  },
  {
    id: 'default-carl',
    name: 'Carl',
    bodyType: 'male-slim',
    gender: 'male',
    localPath: require('../../assets/new default models/Carl.png'),
    description: buildModelDescription('Carl', 'slim menswear fits and tailored looks'),
    avatar_type: 'generic',
    quality_score: 95
  }
];

export const DEFAULT_MODEL_FALLBACK_ID = 'default-sabrina';
export const DEFAULT_MODEL_MALE_FALLBACK_ID = 'default-carl';

const LEGACY_DEFAULT_MODEL_ID_MAP: Record<string, string> = {
  'default-curvy': 'default-sabrina',
  'default-medium-large': 'default-sabrina',
  'default-briana': 'default-sabrina',
  'default-gabriella': 'default-sabrina',
  'default-ocean': 'default-sabrina',
  'default-george': 'default-carl',
  'default-jamie': 'default-carl',
  'default-mathew': 'default-carl',
};

const findModelById = (id: string): DefaultModel | undefined =>
  DEFAULT_MODELS.find(model => model.id === id);

export const isActiveDefaultModelId = (id: string | null | undefined): id is string =>
  typeof id === 'string' && Boolean(findModelById(id));

export const normalizeDefaultModelId = (
  id: string | null | undefined,
  gender?: string
): string => {
  if (id && isActiveDefaultModelId(id)) {
    return id;
  }

  if (id) {
    const mappedId = LEGACY_DEFAULT_MODEL_ID_MAP[id];
    if (mappedId && isActiveDefaultModelId(mappedId)) {
      return mappedId;
    }
  }

  const normalizedGender = gender?.toLowerCase();
  if (normalizedGender && ['male', 'man', 'mens', 'masculine'].includes(normalizedGender)) {
    return DEFAULT_MODEL_MALE_FALLBACK_ID;
  }

  return DEFAULT_MODEL_FALLBACK_ID;
};

const getFallbackModel = (gender?: string): DefaultModel => {
  const fallbackId = normalizeDefaultModelId(null, gender);
  return findModelById(fallbackId) ?? DEFAULT_MODELS[0];
};

// Body type to model mapping for recommendations
export const BODY_TYPE_TO_MODEL: Record<string, string> = {
  petite: 'default-sabrina',
  small: 'default-sabrina',
  slim: 'default-carl',
  'female-petite': 'default-sabrina',
  'male-slim': 'default-carl',
  average: 'default-sabrina',
  medium: 'default-sabrina',
  standard: 'default-sabrina',
  'average-female': 'default-sabrina',
  'average-male': 'default-carl',
  athletic: 'default-sabrina',
  fit: 'default-sabrina',
  toned: 'default-sabrina',
  'female-athletic': 'default-sabrina',
  'male-athletic': 'default-carl',
  curvy: 'default-sabrina',
  plus: 'default-sabrina',
  'full-figured': 'default-sabrina',
  large: 'default-carl',
  broad: 'default-carl',
  'male-broad': 'default-carl',
  xl: 'default-carl',
  xxl: 'default-carl',
  male: 'default-carl',
  man: 'default-carl',
  mens: 'default-carl',
  female: 'default-sabrina',
  woman: 'default-sabrina',
  womens: 'default-sabrina'
};

const extractTokens = (value: string): string[] =>
  value
    .replace(/[^a-z0-9]+/gi, ' ')
    .toLowerCase()
    .split(' ')
    .filter(Boolean);

const isMalePreference = (gender?: string): boolean => {
  const normalizedGender = gender?.toLowerCase();
  return Boolean(normalizedGender && ['male', 'man', 'mens', 'masculine'].includes(normalizedGender));
};

const getModelFromSize = (sizeValue: string, gender?: string): DefaultModel | undefined => {
  const tokens = extractTokens(sizeValue);
  const hasToken = (...candidates: string[]) =>
    candidates.some(candidate => tokens.includes(candidate));
  const sizeFallbackId = isMalePreference(gender)
    ? DEFAULT_MODEL_MALE_FALLBACK_ID
    : DEFAULT_MODEL_FALLBACK_ID;

  if (hasToken('xxxl', '3xl', 'xxl', '2xl', 'plus', 'extended', 'supreme')) {
    return findModelById(sizeFallbackId);
  }
  if (hasToken('xl', 'extra', 'extra-large')) {
    return findModelById(sizeFallbackId);
  }
  if (hasToken('l', 'large')) {
    return findModelById('default-sabrina');
  }
  if (hasToken('m', 'medium')) {
    return findModelById('default-sabrina');
  }
  if (hasToken('s', 'small')) {
    return findModelById('default-sabrina');
  }
  if (hasToken('xs', 'xxs', 'petite')) {
    return findModelById('default-sabrina');
  }

  return undefined;
};

// Get recommended model based on user preferences
export const getRecommendedModel = (userPreferences?: {
  bodyType?: string;
  clothingSize?: string;
  height?: string;
  gender?: string;
}): DefaultModel => {
  const fallbackModel = getFallbackModel(userPreferences?.gender);

  if (!userPreferences) {
    return fallbackModel;
  }

  const { bodyType, clothingSize } = userPreferences;

  if (bodyType) {
    const normalized = bodyType.toLowerCase();
    const mappedId = BODY_TYPE_TO_MODEL[normalized];
    if (mappedId) {
      const model = findModelById(mappedId);
      if (model) {
        return model;
      }
    }
  }

  if (clothingSize) {
    const sizeModel = getModelFromSize(clothingSize, userPreferences.gender);
    if (sizeModel) {
      return sizeModel;
    }
  }

  return fallbackModel;
};
