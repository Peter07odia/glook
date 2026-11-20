import type { ImageSourcePropType } from 'react-native';

type GuideGender = 'female' | 'male';

export const goodPhoto = {
  female: require('../../../assets/photo-guide/women-good.jpg'),
  male: require('../../../assets/photo-guide/men-good.jpg'),
} satisfies Record<GuideGender, ImageSourcePropType>;

const exampleLabels = [
  ['No mirror selfies', 'Avoid: mirror selfie'],
  ['Face hidden', 'Avoid: face hidden by sunglasses and a hat, with chin raised'],
  ['Baggy clothes', 'Avoid: baggy clothes'],
  ['Dark or busy background', 'Avoid: backlighting and a busy background'],
  ['Cropped', 'Avoid: cropped head and feet'],
] as const;

const avoidPhotos = {
  female: [
    require('../../../assets/photo-guide/women-dont-mirror.jpg'),
    require('../../../assets/photo-guide/women-dont-face-hidden.jpg'),
    require('../../../assets/photo-guide/women-dont-baggy.jpg'),
    require('../../../assets/photo-guide/women-dont-dark.jpg'),
    require('../../../assets/photo-guide/women-dont-cropped.jpg'),
  ],
  male: [
    require('../../../assets/photo-guide/men-dont-mirror.jpg'),
    require('../../../assets/photo-guide/men-dont-face-hidden.jpg'),
    require('../../../assets/photo-guide/men-dont-baggy.jpg'),
    require('../../../assets/photo-guide/men-dont-dark.jpg'),
    require('../../../assets/photo-guide/men-dont-cropped.jpg'),
  ],
} satisfies Record<GuideGender, ImageSourcePropType[]>;

export const photoGuideTips = [
  'Head to feet in the photo',
  'Ask a friend, or use a timer with the phone at chest height',
  'Face the camera, chin level, eyes visible',
  'Fitted clothes so your shape shows',
  'Daylight on your face, plain wall behind',
  'No filters or Portrait mode',
];

export function getPhotoGuide(gender?: string | null) {
  const goodExamples: GuideGender[] = gender === 'female' || gender === 'male' ? [gender] : ['female', 'male'];
  const avoid = avoidPhotos[gender === 'male' ? 'male' : 'female'];
  return {
    goodExamples: goodExamples.map(example => ({
      id: example,
      source: goodPhoto[example],
      accessibilityLabel: `Good example: ${example === 'female' ? 'woman' : 'man'} shown head to feet, facing camera`,
    })),
    avoidExamples: exampleLabels.map(([label, accessibilityLabel], index) => ({
      label, accessibilityLabel, source: avoid[index],
    })),
  };
}

export function checkPhotoSize(width: number, height: number): 'ok' | 'too-small' | 'landscape' {
  if (!Number.isFinite(width) || !Number.isFinite(height) || Math.min(width, height) < 1000) {
    return 'too-small';
  }
  return width > height ? 'landscape' : 'ok';
}
