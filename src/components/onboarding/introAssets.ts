import type { IntroSignal } from '../../lib/entryBrand';
import type { AssetBackedImageSlot } from '../entry/AssetBackedImage';

export const introAssets = {
  heroEditorial: {
    primary: require('../../../assets/onboarding/hero-editorial.png'),
    fallback: require('../../../assets/welcome-screen.png'),
  },
  confidenceCollage: {
    primary: require('../../../assets/onboarding/confidence-collage.png'),
    fallback: require('../../../assets/splash.png'),
  },
  moodCards: {
    sharp: {
      primary: require('../../../assets/onboarding/mood-sharp.png'),
      fallback: require('../../../assets/styles/professional-portrait-female.png'),
    },
    relaxed: {
      primary: require('../../../assets/onboarding/mood-relaxed.png'),
      fallback: require('../../../assets/styles/casual-attire-female.png'),
    },
    elevated: {
      primary: require('../../../assets/onboarding/mood-elevated.png'),
      fallback: require('../../../assets/styles/glamorous-style-portrait-female.png'),
    },
    experimental: {
      primary: require('../../../assets/onboarding/mood-experimental.png'),
      fallback: require('../../../assets/styles/streetwear-style-portrait-female.png'),
    },
  } satisfies Record<IntroSignal, AssetBackedImageSlot>,
} as const;
