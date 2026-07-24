export type AvatarImageQuality = 'pass' | 'warn' | 'fail';
export type AvatarDetectedPresentation = 'masculine' | 'feminine' | 'androgynous' | 'unknown';
export type AvatarPromptGender = 'male' | 'female' | 'neutral';
export type AvatarImageSize = '1K' | '2K' | '4K';

export const AVATAR_PROMPT_VERSION = 'avatar-v4-2026-06-14';

export const AVATAR_FIDELITY_CLAUSE =
  'Preserve the subject\'s natural body proportions — bust, waist, hip width, shoulder ' +
  'width, torso length, and leg proportions. Do not slim, smooth, beautify, age, de-age, ' +
  'or alter body type, ethnicity, or skin tone. No compression or shapewear effect.';

export const AVATAR_FACE_FIDELITY_CLAUSE =
  'Reproduce the face as a near-identical match to the source photo. Keep the EXACT same ' +
  'smile and expression — the same smile width, mouth openness, and amount of teeth shown — ' +
  'do not neutralize, narrow, or restyle it into a generic model smile. Preserve cheek ' +
  'fullness, eye shape and spacing, eyebrow shape, lip shape and fullness, nose shape, and ' +
  'jawline exactly as they appear in the source. Do not slim or sculpt the face, and do not ' +
  'make the person look more conventionally attractive than the source photo.';

export const AVATAR_WHITE_BACKGROUND_INSTRUCTION =
  'The background MUST be solid pure white (#FFFFFF, RGB 255,255,255) filling the entire ' +
  'frame edge to edge. Absolutely NO gray, NO beige, NO studio-lighting gradient or ' +
  'vignette, NO wall, NO floor seam, NO cast shadow on the background, NO props. The person ' +
  'is cleanly isolated on flat pure white for a floating try-on-canvas look.';

export function buildAvatarMultiReferenceInstruction(hasAdditionalViews: boolean): string {
  if (!hasAdditionalViews) return '';
  return (
    'The first image is the definitive face and identity reference. Use the additional ' +
    'view(s) to accurately reconstruct body shape, proportions, and posture.'
  );
}

export interface AvatarSourceAnalysis {
  image_quality: AvatarImageQuality;
  detected_presentation: AvatarDetectedPresentation;
  confidence: number;
  person_count: number;
  face_visible: boolean;
  full_body_visible: boolean;
  lighting: 'good' | 'dim' | 'harsh' | 'unknown';
  pose_quality: 'good' | 'usable' | 'bad' | 'unknown';
  background_quality: 'clean' | 'busy' | 'unknown';
  recommend_reupload: boolean;
  reupload_reason: string | null;
  strengths: string[];
  issues: string[];
}

const asString = (value: unknown): string => typeof value === 'string' ? value.trim() : '';

const clampConfidence = (value: unknown): number => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return Math.max(0, Math.min(1, numeric));
};

const normalizeStringList = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
};

const normalizeImageQuality = (value: unknown): AvatarImageQuality => {
  const normalized = asString(value).toLowerCase();
  return normalized === 'pass' || normalized === 'warn' || normalized === 'fail' ? normalized : 'warn';
};

const normalizePresentation = (value: unknown): AvatarDetectedPresentation => {
  const normalized = asString(value).toLowerCase();
  if (normalized === 'masculine' || normalized === 'male') {
    return 'masculine';
  }
  if (normalized === 'feminine' || normalized === 'female') {
    return 'feminine';
  }
  if (normalized === 'androgynous' || normalized === 'neutral') {
    return 'androgynous';
  }
  return 'unknown';
};

export function normalizeAvatarSourceAnalysis(raw: any): AvatarSourceAnalysis {
  const imageQuality = normalizeImageQuality(raw?.image_quality);
  const confidence = clampConfidence(raw?.confidence);
  const personCount = Number(raw?.person_count);
  const reuploadReason = asString(raw?.reupload_reason);

  return {
    image_quality: imageQuality,
    detected_presentation: normalizePresentation(raw?.detected_presentation),
    confidence,
    person_count: Number.isFinite(personCount) ? Math.max(0, Math.round(personCount)) : 0,
    face_visible: raw?.face_visible === true,
    full_body_visible: raw?.full_body_visible === true,
    lighting: ['good', 'dim', 'harsh'].includes(asString(raw?.lighting).toLowerCase())
      ? asString(raw?.lighting).toLowerCase() as AvatarSourceAnalysis['lighting']
      : 'unknown',
    pose_quality: ['good', 'usable', 'bad'].includes(asString(raw?.pose_quality).toLowerCase())
      ? asString(raw?.pose_quality).toLowerCase() as AvatarSourceAnalysis['pose_quality']
      : 'unknown',
    background_quality: ['clean', 'busy'].includes(asString(raw?.background_quality).toLowerCase())
      ? asString(raw?.background_quality).toLowerCase() as AvatarSourceAnalysis['background_quality']
      : 'unknown',
    recommend_reupload: raw?.recommend_reupload === true || imageQuality === 'fail',
    reupload_reason: reuploadReason || null,
    strengths: normalizeStringList(raw?.strengths),
    issues: normalizeStringList(raw?.issues),
  };
}

const normalizeProfileGender = (value: unknown): AvatarPromptGender | null => {
  const normalized = asString(value).toLowerCase();
  if (['male', 'm', 'men'].includes(normalized)) {
    return 'male';
  }
  if (['female', 'f', 'women', 'woman'].includes(normalized)) {
    return 'female';
  }
  return null;
};

export function resolveAvatarPromptGender(params: {
  profileGender?: unknown;
  detectedPresentation?: unknown;
  confidence?: unknown;
}): AvatarPromptGender {
  const detectedPresentation = normalizePresentation(params.detectedPresentation);
  const confidence = clampConfidence(params.confidence);

  if (confidence >= 0.5) {
    if (detectedPresentation === 'masculine') {
      return 'male';
    }
    if (detectedPresentation === 'feminine') {
      return 'female';
    }
  }

  const profileGender = normalizeProfileGender(params.profileGender);
  if (profileGender) {
    return profileGender;
  }

  if (confidence >= 0.55) {
    if (detectedPresentation === 'masculine') {
      return 'male';
    }
    if (detectedPresentation === 'feminine') {
      return 'female';
    }
  }

  return 'neutral';
}

export function getAvatarBaseClothingInstruction(gender: AvatarPromptGender): string {
  const common =
    ' Keep the outfit unbranded, non-stylized, and practical for digital outfit overlays.' +
    ' The garments must follow the body\'s natural lines without compression or shapewear effect.';
  if (gender === 'female') {
    return (
      'Dress the person in a fitted dove-gray crew-neck or tank top and matte medium-gray ' +
      'full-length leggings or straight slim pants that follow the body\'s natural lines, ' +
      'with neutral low-profile shoes or barefoot.' + common
    );
  }
  if (gender === 'male') {
    return (
      'Dress the person in a fitted dove-gray crew-neck t-shirt and matte medium-gray ' +
      'straight slim full-length pants, with neutral low-profile shoes or barefoot.' + common
    );
  }
  return (
    'Dress the person in a fitted dove-gray crew-neck top and matte medium-gray ' +
    'straight slim full-length pants, with neutral low-profile shoes or barefoot.' + common
  );
}

export function normalizeAvatarImageSize(value: unknown): AvatarImageSize {
  const normalized = asString(value).toUpperCase();
  if (normalized === '1K' || normalized === '2K' || normalized === '4K') {
    return normalized;
  }
  return '4K';
}

export function buildAvatarSourceAnalysisPrompt(profileGender?: unknown): string {
  const profileContext = asString(profileGender) || 'not provided';
  return `Analyze this uploaded user photo before avatar generation.

Profile gender signal: ${profileContext}

Treat the profile signal as secondary metadata only. detected_presentation MUST be based on the uploaded image itself. If the profile signal conflicts with the image, report the visual presentation from the image.

Return ONLY strict JSON with this exact schema:
{
  "image_quality": "pass" | "warn" | "fail",
  "detected_presentation": "masculine" | "feminine" | "androgynous" | "unknown",
  "confidence": number,
  "person_count": number,
  "face_visible": boolean,
  "full_body_visible": boolean,
  "lighting": "good" | "dim" | "harsh" | "unknown",
  "pose_quality": "good" | "usable" | "bad" | "unknown",
  "background_quality": "clean" | "busy" | "unknown",
  "recommend_reupload": boolean,
  "reupload_reason": string | null,
  "strengths": string[],
  "issues": string[]
}

Rules:
- Mark "fail" if there is not exactly one person, the face is hidden, the image is very blurry, lighting makes identity hard to see, or the person is too cropped for a reliable avatar.
- Mark "warn" if the image is usable but would work better with a clearer face, brighter lighting, simpler background, or more body visibility.
- Mark "pass" only when identity, body shape, and pose are clear enough for a high resemblance full-body avatar.
- detected_presentation is for generation routing only; infer visual presentation from the image and use "unknown" when uncertain.
- Keep confidence between 0 and 1.
- reupload_reason must be short and user-friendly when image_quality is "fail" or "warn".`;
}

export interface AvatarIdentityAttemptVerdict {
  samePerson: boolean;
  confidence: number;
  validated: boolean;
}

/**
 * Decide whether an avatar regeneration attempt should replace the first
 * attempt after identity validation. Prefers a validated verdict, then a
 * same-person verdict, then the higher confidence; keeps the first attempt
 * on exact ties.
 */
export function shouldPreferRetryIdentityAttempt(
  first: AvatarIdentityAttemptVerdict,
  retry: AvatarIdentityAttemptVerdict,
): boolean {
  if (retry.validated !== first.validated) return retry.validated;
  if (retry.samePerson !== first.samePerson) return retry.samePerson;
  return retry.confidence > first.confidence;
}
