import type { ImageSourcePropType } from 'react-native';

export interface OnboardingStyle {
  id: string;
  label: string;
  description: string;
  maleImage: ImageSourcePropType;
  femaleImage: ImageSourcePropType;
}

// Single source of truth for onboarding/settings style choices.
// `id` is persisted to profile stylePreferences.styles and is fed verbatim
// into search queries (discoverFeedService) and personalization prompt text,
// so multi-word ids use spaces, never hyphens. Ordered most common first.
export const onboardingStyles: OnboardingStyle[] = [
  {
    id: 'casual',
    label: 'Casual',
    description: 'Relaxed pieces for everyday wear.',
    maleImage: require('../../../assets/styles/casual-male.png'),
    femaleImage: require('../../../assets/styles/casual-female.png'),
  },
  {
    id: 'smart casual',
    label: 'Smart Casual',
    description: 'Polished basics with a relaxed edge.',
    maleImage: require('../../../assets/styles/smart-casual-male.png'),
    femaleImage: require('../../../assets/styles/smart-casual-female.png'),
  },
  {
    id: 'streetwear',
    label: 'Streetwear',
    description: 'Relaxed, trend-led layers and silhouettes.',
    maleImage: require('../../../assets/styles/streetwear-male.png'),
    femaleImage: require('../../../assets/styles/streetwear-female.png'),
  },
  {
    id: 'minimalist',
    label: 'Minimalist',
    description: 'Simple lines and understated dressing.',
    maleImage: require('../../../assets/styles/minimalist-male.png'),
    femaleImage: require('../../../assets/styles/minimalist-female.png'),
  },
  {
    id: 'classic',
    label: 'Classic',
    description: 'Timeless staples that never go out of style.',
    maleImage: require('../../../assets/styles/classic-male.png'),
    femaleImage: require('../../../assets/styles/classic-female.png'),
  },
  {
    id: 'athleisure',
    label: 'Athleisure',
    description: 'Sport-inspired styling with clean basics.',
    maleImage: require('../../../assets/styles/athleisure-male.png'),
    femaleImage: require('../../../assets/styles/athleisure-female.png'),
  },
  {
    id: 'professional',
    label: 'Professional',
    description: 'Clean, polished looks for work and events.',
    maleImage: require('../../../assets/styles/professional-male.png'),
    femaleImage: require('../../../assets/styles/professional-female.png'),
  },
  {
    id: 'preppy',
    label: 'Preppy',
    description: 'Neat, collegiate-inspired and put-together.',
    maleImage: require('../../../assets/styles/preppy-male.png'),
    femaleImage: require('../../../assets/styles/preppy-female.png'),
  },
  {
    id: 'vintage',
    label: 'Vintage',
    description: 'Classic references with a retro feel.',
    maleImage: require('../../../assets/styles/vintage-male.png'),
    femaleImage: require('../../../assets/styles/vintage-female.png'),
  },
  {
    id: 'bohemian',
    label: 'Bohemian',
    description: 'Loose, expressive styling with texture.',
    maleImage: require('../../../assets/styles/bohemian-male.png'),
    femaleImage: require('../../../assets/styles/bohemian-female.png'),
  },
  {
    id: 'edgy',
    label: 'Edgy',
    description: 'Darker tones, sharp cuts, and attitude.',
    maleImage: require('../../../assets/styles/edgy-male.png'),
    femaleImage: require('../../../assets/styles/edgy-female.png'),
  },
  {
    id: 'romantic',
    label: 'Romantic',
    description: 'Soft textures, gentle colors, fine detail.',
    maleImage: require('../../../assets/styles/romantic-male.png'),
    femaleImage: require('../../../assets/styles/romantic-female.png'),
  },
  {
    id: 'glamorous',
    label: 'Glamorous',
    description: 'Sharper, dressier, more statement-led looks.',
    maleImage: require('../../../assets/styles/glamorous-male.png'),
    femaleImage: require('../../../assets/styles/glamorous-female.png'),
  },
  {
    id: 'quiet luxury',
    label: 'Quiet Luxury',
    description: 'Understated, refined, quality-first pieces.',
    maleImage: require('../../../assets/styles/quiet-luxury-male.png'),
    femaleImage: require('../../../assets/styles/quiet-luxury-female.png'),
  },
  {
    id: 'eclectic',
    label: 'Eclectic',
    description: 'Bold mixes of prints, eras, and color.',
    maleImage: require('../../../assets/styles/eclectic-male.png'),
    femaleImage: require('../../../assets/styles/eclectic-female.png'),
  },
];
