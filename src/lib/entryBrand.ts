import { colors } from '../constants/colors';

export type IntroSignal = 'sharp' | 'relaxed' | 'elevated' | 'experimental';

export const entryPalette = {
  ink: colors.primary,
  ivory: colors.background.off,
  warmStone: colors.surfaceVariant,
  warmStoneDeep: '#D1D5DB',
  mutedMetallic: colors.primary,
  paper: colors.background.main,
  panel: '#EEF2F7',
  border: colors.border.light,
  text: colors.text.primary,
  textMuted: colors.text.secondary,
  textSoft: colors.text.tertiary,
  white: colors.white,
  shadow: 'rgba(17, 24, 39, 0.12)',
  overlay: 'rgba(17, 24, 39, 0.26)',
} as const;

export const entryBrand = {
  name: 'Glook',
  tagline: 'Look like you mean it.',
  splash: {
    eyebrow: 'First launch',
    headline: 'Confidence lands before the first purchase.',
    subtitle:
      'Glook starts by putting you in the right frame of mind, then builds the profile behind your best decisions.',
  },
  auth: {
    eyebrow: 'Glook access',
    signInTitle: 'Return to the look you trust.',
    signInSubtitle:
      'Sign in to keep your profile, saved choices, and the momentum you already built.',
    signUpTitle: 'Make your profile portable.',
    signUpSubtitle:
      'Create an account so Glook can keep your look profile, not just this session.',
  },
  onboarding: {
    eyebrow: 'Look profile',
    introTitle: 'Build the profile behind your best looks.',
    introSubtitle:
      'A few quick choices and we tailor everything after this around how you want to show up.',
  },
} as const;

export interface IntroSignalCopy {
  label: string;
  bridgeEyebrow: string;
  bridgeTitle: string;
  bridgeSubtitle: string;
  onboardingTitle: string;
  onboardingSubtitle: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
}

const defaultIntroSignalCopy: IntroSignalCopy = {
  label: 'Intentional',
  bridgeEyebrow: 'A confident starting point',
  bridgeTitle: 'We will build your profile around how you want to feel when you walk in.',
  bridgeSubtitle:
    'A few quick choices next, and Glook turns that feeling into better decisions without guessing for you.',
  onboardingTitle: entryBrand.onboarding.introTitle,
  onboardingSubtitle: entryBrand.onboarding.introSubtitle,
  welcomeTitle: 'Your Glook profile is ready.',
  welcomeSubtitle:
    'You can refine any of this later. For now, your starting point is set and ready to travel with you.',
};

const signalCopy: Record<IntroSignal, IntroSignalCopy> = {
  sharp: {
    label: 'Sharp',
    bridgeEyebrow: 'Chosen lane: Sharp',
    bridgeTitle: 'We will start from precise, tailored confidence.',
    bridgeSubtitle:
      'Your questionnaire will stay focused on clarity, polish, and the kind of choices that look deliberate at first glance.',
    onboardingTitle: 'Let’s build a profile with sharper edges.',
    onboardingSubtitle:
      'Start with the essentials. We will keep the recommendations precise, polished, and confident.',
    welcomeTitle: 'Your Glook profile is cut with a sharper line.',
    welcomeSubtitle:
      'You have a clean starting point for polished choices, clearer silhouettes, and less second-guessing.',
  },
  relaxed: {
    label: 'Relaxed',
    bridgeEyebrow: 'Chosen lane: Relaxed',
    bridgeTitle: 'We will start from calm, grounded ease.',
    bridgeSubtitle:
      'Your questionnaire will shape a profile that feels effortless, wearable, and easy to trust on ordinary days.',
    onboardingTitle: 'Let’s build a profile that feels easy to wear.',
    onboardingSubtitle:
      'Start with the essentials. We will keep the recommendations grounded, effortless, and easy to return to.',
    welcomeTitle: 'Your Glook profile is set to move with ease.',
    welcomeSubtitle:
      'You now have a grounded starting point for choices that feel natural, confident, and never overworked.',
  },
  elevated: {
    label: 'Elevated',
    bridgeEyebrow: 'Chosen lane: Elevated',
    bridgeTitle: 'We will start from refined, intentional polish.',
    bridgeSubtitle:
      'Your questionnaire will guide a profile that feels composed, premium, and ready for moments that ask for more.',
    onboardingTitle: 'Let’s build a profile with a more elevated finish.',
    onboardingSubtitle:
      'Start with the essentials. We will keep the recommendations polished, refined, and intentionally pulled together.',
    welcomeTitle: 'Your Glook profile now leans elevated.',
    welcomeSubtitle:
      'You have a refined starting point for more polished choices, cleaner finishes, and a stronger sense of occasion.',
  },
  experimental: {
    label: 'Experimental',
    bridgeEyebrow: 'Chosen lane: Experimental',
    bridgeTitle: 'We will start from bold curiosity and creative range.',
    bridgeSubtitle:
      'Your questionnaire will shape a profile that leaves room for contrast, surprise, and more expressive styling choices.',
    onboardingTitle: 'Let’s build a profile that leaves room to surprise yourself.',
    onboardingSubtitle:
      'Start with the essentials. We will keep the recommendations expressive, unexpected, and still wearable.',
    welcomeTitle: 'Your Glook profile is ready for more expressive choices.',
    welcomeSubtitle:
      'You now have a starting point that supports contrast, experimentation, and looks that still feel intentional.',
  },
};

export function getIntroSignalCopy(introSignal?: IntroSignal): IntroSignalCopy {
  if (!introSignal) {
    return defaultIntroSignalCopy;
  }

  return signalCopy[introSignal];
}
