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

export const DEFAULT_MODEL_FALLBACK_ID = 'default-george';

const findModelById = (id: string): DefaultModel | undefined =>
  DEFAULT_MODELS.find(model => model.id === id);

const getFallbackModel = (gender?: string): DefaultModel => {
  const fallback = findModelById(DEFAULT_MODEL_FALLBACK_ID) ?? DEFAULT_MODELS[0];
  if (!gender) {
    return fallback;
  }

  const normalizedGender = gender.toLowerCase();
  if (['female', 'woman', 'womens', 'feminine'].includes(normalizedGender)) {
    return findModelById('default-gabriella') ?? fallback;
  }
  if (['male', 'man', 'mens', 'masculine'].includes(normalizedGender)) {
    return findModelById('default-george') ?? fallback;
  }

  return fallback;
};

// Body type to model mapping for recommendations
export const BODY_TYPE_TO_MODEL: Record<string, string> = {
  petite: 'default-briana',
  small: 'default-briana',
  slim: 'default-carl',
  'female-petite': 'default-briana',
  'male-slim': 'default-carl',
  average: 'default-gabriella',
  medium: 'default-gabriella',
  standard: 'default-george',
  'average-female': 'default-gabriella',
  'average-male': 'default-george',
  athletic: 'default-ocean',
  fit: 'default-ocean',
  toned: 'default-ocean',
  'female-athletic': 'default-ocean',
  'male-athletic': 'default-jamie',
  curvy: 'default-sabrina',
  plus: 'default-sabrina',
  'full-figured': 'default-sabrina',
  large: 'default-mathew',
  broad: 'default-mathew',
  'male-broad': 'default-mathew',
  xl: 'default-mathew',
  xxl: 'default-mathew',
  male: 'default-george',
  man: 'default-george',
  mens: 'default-george',
  female: 'default-gabriella',
  woman: 'default-gabriella',
  womens: 'default-gabriella'
};

const extractTokens = (value: string): string[] =>
  value
    .replace(/[^a-z0-9]+/gi, ' ')
    .toLowerCase()
    .split(' ')
    .filter(Boolean);

const getModelFromSize = (sizeValue: string): DefaultModel | undefined => {
  const tokens = extractTokens(sizeValue);
  const hasToken = (...candidates: string[]) =>
    candidates.some(candidate => tokens.includes(candidate));

  if (hasToken('xxxl', '3xl', 'xxl', '2xl', 'plus', 'extended', 'supreme')) {
    return findModelById('default-mathew');
  }
  if (hasToken('xl', 'extra', 'extra-large')) {
    return findModelById('default-mathew');
  }
  if (hasToken('l', 'large')) {
    return findModelById('default-sabrina') ?? findModelById('default-mathew');
  }
  if (hasToken('m', 'medium')) {
    return findModelById('default-george') ?? findModelById('default-gabriella');
  }
  if (hasToken('s', 'small')) {
    return findModelById('default-briana');
  }
  if (hasToken('xs', 'xxs', 'petite')) {
    return findModelById('default-briana');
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
    const sizeModel = getModelFromSize(clothingSize);
    if (sizeModel) {
      return sizeModel;
    }
  }

  return fallbackModel;
};
