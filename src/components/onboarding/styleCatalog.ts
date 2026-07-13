import type { ImageSourcePropType } from 'react-native';
import { STYLE_ONTOLOGY } from '../../features/style/styleOntology';

export interface OnboardingStyle {
  id: string;
  label: string;
  description: string;
  maleImage: ImageSourcePropType;
  femaleImage: ImageSourcePropType;
}

// Style ids/labels/descriptions come from the shared ontology
// (src/features/style/styleOntology.ts) so onboarding, chat, vision, and
// search never drift. Only the gender preview images live here, keyed by id.
// `id` is persisted to profile stylePreferences.styles and fed verbatim into
// search queries, so multi-word ids use spaces, never hyphens.
const STYLE_IMAGES: Record<string, { maleImage: ImageSourcePropType; femaleImage: ImageSourcePropType }> = {
  'casual': {
    maleImage: require('../../../assets/styles/casual-male.png'),
    femaleImage: require('../../../assets/styles/casual-female.png'),
  },
  'smart casual': {
    maleImage: require('../../../assets/styles/smart-casual-male.png'),
    femaleImage: require('../../../assets/styles/smart-casual-female.png'),
  },
  'streetwear': {
    maleImage: require('../../../assets/styles/streetwear-male.png'),
    femaleImage: require('../../../assets/styles/streetwear-female.png'),
  },
  'minimalist': {
    maleImage: require('../../../assets/styles/minimalist-male.png'),
    femaleImage: require('../../../assets/styles/minimalist-female.png'),
  },
  'classic': {
    maleImage: require('../../../assets/styles/classic-male.png'),
    femaleImage: require('../../../assets/styles/classic-female.png'),
  },
  'athleisure': {
    maleImage: require('../../../assets/styles/athleisure-male.png'),
    femaleImage: require('../../../assets/styles/athleisure-female.png'),
  },
  'professional': {
    maleImage: require('../../../assets/styles/professional-male.png'),
    femaleImage: require('../../../assets/styles/professional-female.png'),
  },
  'preppy': {
    maleImage: require('../../../assets/styles/preppy-male.png'),
    femaleImage: require('../../../assets/styles/preppy-female.png'),
  },
  'vintage': {
    maleImage: require('../../../assets/styles/vintage-male.png'),
    femaleImage: require('../../../assets/styles/vintage-female.png'),
  },
  'bohemian': {
    maleImage: require('../../../assets/styles/bohemian-male.png'),
    femaleImage: require('../../../assets/styles/bohemian-female.png'),
  },
  'edgy': {
    maleImage: require('../../../assets/styles/edgy-male.png'),
    femaleImage: require('../../../assets/styles/edgy-female.png'),
  },
  'romantic': {
    maleImage: require('../../../assets/styles/romantic-male.png'),
    femaleImage: require('../../../assets/styles/romantic-female.png'),
  },
  'glamorous': {
    maleImage: require('../../../assets/styles/glamorous-male.png'),
    femaleImage: require('../../../assets/styles/glamorous-female.png'),
  },
  'quiet luxury': {
    maleImage: require('../../../assets/styles/quiet-luxury-male.png'),
    femaleImage: require('../../../assets/styles/quiet-luxury-female.png'),
  },
  'eclectic': {
    maleImage: require('../../../assets/styles/eclectic-male.png'),
    femaleImage: require('../../../assets/styles/eclectic-female.png'),
  },
};

export const onboardingStyles: OnboardingStyle[] = STYLE_ONTOLOGY.map((style) => {
  const images = STYLE_IMAGES[style.id];
  if (!images) {
    throw new Error(`styleCatalog: missing preview images for style id "${style.id}"`);
  }
  return {
    id: style.id,
    label: style.label,
    description: style.description,
    maleImage: images.maleImage,
    femaleImage: images.femaleImage,
  };
});
