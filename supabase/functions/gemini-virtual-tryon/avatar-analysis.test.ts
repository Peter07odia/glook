import {
  AVATAR_PROMPT_VERSION,
  AVATAR_FIDELITY_CLAUSE,
  AVATAR_FACE_FIDELITY_CLAUSE,
  AVATAR_WHITE_BACKGROUND_INSTRUCTION,
  buildAvatarMultiReferenceInstruction,
  buildBodyOnlyAvatarPrompt,
  getAvatarBaseClothingInstruction,
  normalizeAvatarImageSize,
  normalizeAvatarSourceAnalysis,
  resolveAvatarPromptGender,
  shouldPreferRetryIdentityAttempt,
} from './avatar-analysis';

describe('avatar analysis helpers', () => {
  it('normalizes Gemini analysis into a safe default shape', () => {
    const analysis = normalizeAvatarSourceAnalysis({
      image_quality: 'fail',
      detected_presentation: 'masculine',
      confidence: 1.4,
      person_count: '2',
      face_visible: false,
      full_body_visible: false,
      recommend_reupload: true,
      reupload_reason: 'Face is cropped',
    });

    expect(analysis).toMatchObject({
      image_quality: 'fail',
      detected_presentation: 'masculine',
      confidence: 1,
      person_count: 2,
      face_visible: false,
      full_body_visible: false,
      recommend_reupload: true,
      reupload_reason: 'Face is cropped',
    });
  });

  it('lets high-confidence Gemini presentation override profile gender quietly', () => {
    expect(resolveAvatarPromptGender({
      profileGender: 'female',
      detectedPresentation: 'masculine',
      confidence: 0.92,
    })).toBe('male');

    expect(resolveAvatarPromptGender({
      profileGender: 'male',
      detectedPresentation: 'feminine',
      confidence: 0.9,
    })).toBe('female');
  });

  it('falls back to profile gender, then neutral, when analysis is uncertain', () => {
    expect(resolveAvatarPromptGender({
      profileGender: 'female',
      detectedPresentation: 'unknown',
      confidence: 0.2,
    })).toBe('female');

    expect(resolveAvatarPromptGender({
      profileGender: 'prefer-not-to-say',
      detectedPresentation: 'androgynous',
      confidence: 0.4,
    })).toBe('neutral');
  });

  it('uses visual presentation over conflicting profile at medium confidence', () => {
    expect(resolveAvatarPromptGender({
      profileGender: 'female',
      detectedPresentation: 'masculine',
      confidence: 0.55,
    })).toBe('male');
  });

  it('uses pants-based, non-skirt base clothing for every avatar route', () => {
    const male = getAvatarBaseClothingInstruction('male').toLowerCase();
    const female = getAvatarBaseClothingInstruction('female').toLowerCase();
    const neutral = getAvatarBaseClothingInstruction('neutral').toLowerCase();

    for (const instruction of [male, female, neutral]) {
      expect(instruction).toContain('full-length');
      expect(instruction).toContain('pants');
      expect(instruction).not.toContain('skirt');
      expect(instruction).not.toContain('shorts');
    }
  });

  it('returns gender-specific body-preserving outfit instructions', () => {
    const female = getAvatarBaseClothingInstruction('female');
    const male = getAvatarBaseClothingInstruction('male');
    const neutral = getAvatarBaseClothingInstruction('neutral');

    expect(female).toMatch(/dove-gray|dove gray/i);
    expect(female).toMatch(/legging|slim pants/i);
    expect(female).not.toMatch(/white crew-neck t-shirt/i);
    expect(male).toMatch(/dove-gray|dove gray/i);
    expect(male).toMatch(/t-shirt/i);
    expect(neutral).toMatch(/dove-gray|dove gray/i);
    expect(female).toMatch(/natural lines|follow the body/i);
  });

  it('exposes a prompt version and fidelity/background/multi-ref fragments', () => {
    expect(AVATAR_PROMPT_VERSION).toMatch(/^avatar-v\d/);
    expect(AVATAR_FIDELITY_CLAUSE).toMatch(/waist/i);
    expect(AVATAR_FIDELITY_CLAUSE).toMatch(/do not slim/i);
    expect(AVATAR_FACE_FIDELITY_CLAUSE).toMatch(/smile/i);
    expect(AVATAR_FACE_FIDELITY_CLAUSE).toMatch(/teeth/i);
    expect(AVATAR_FACE_FIDELITY_CLAUSE).toMatch(/jawline/i);
    expect(AVATAR_FACE_FIDELITY_CLAUSE).toMatch(/do not (slim|sculpt)/i);
    expect(AVATAR_WHITE_BACKGROUND_INSTRUCTION).toMatch(/#FFFFFF/i);
    expect(AVATAR_WHITE_BACKGROUND_INSTRUCTION).toMatch(/no (gray|cast shadow)/i);
    expect(buildAvatarMultiReferenceInstruction(true)).toMatch(/first image/i);
    expect(buildAvatarMultiReferenceInstruction(false)).toBe('');
  });

  it('defaults avatar image generation to 4K and rejects unsupported sizes', () => {
    expect(normalizeAvatarImageSize(undefined)).toBe('4K');
    expect(normalizeAvatarImageSize('4K')).toBe('4K');
    expect(normalizeAvatarImageSize('2k')).toBe('2K');
    expect(normalizeAvatarImageSize('bad-size')).toBe('4K');
  });

  describe('shouldPreferRetryIdentityAttempt', () => {
    const attempt = (samePerson: boolean, confidence: number, validated: boolean) => ({
      samePerson,
      confidence,
      validated,
    });

    it('prefers the retry when it validates and the first attempt did not', () => {
      expect(shouldPreferRetryIdentityAttempt(attempt(false, 0.4, false), attempt(true, 0.9, true))).toBe(true);
    });

    it('keeps the first attempt when it validates and the retry does not', () => {
      expect(shouldPreferRetryIdentityAttempt(attempt(true, 0.9, true), attempt(false, 0.3, false))).toBe(false);
    });

    it('prefers same-person verdicts when neither attempt validates', () => {
      expect(shouldPreferRetryIdentityAttempt(attempt(false, 0.9, false), attempt(true, 0.5, false))).toBe(true);
      expect(shouldPreferRetryIdentityAttempt(attempt(true, 0.5, false), attempt(false, 0.9, false))).toBe(false);
    });

    it('breaks ties on confidence and keeps the first attempt on equal scores', () => {
      expect(shouldPreferRetryIdentityAttempt(attempt(true, 0.5, false), attempt(true, 0.7, false))).toBe(true);
      expect(shouldPreferRetryIdentityAttempt(attempt(true, 0.7, false), attempt(true, 0.5, false))).toBe(false);
      expect(shouldPreferRetryIdentityAttempt(attempt(true, 0.6, false), attempt(true, 0.6, false))).toBe(false);
    });
  });

  describe('body-only avatar prompt', () => {
    const analysis = normalizeAvatarSourceAnalysis({
      image_quality: 'warn', detected_presentation: 'masculine', confidence: 0.9,
      issues: ['bulky jacket'],
    });

    it('works from one photo and never refers to a selfie or second image', () => {
      const prompt = buildBodyOnlyAvatarPrompt({ gender: 'male', sourceAnalysis: analysis });
      expect(prompt).toMatch(/real person in this photo/i);
      expect(prompt).not.toMatch(/selfie|second image|IMAGE 2/i);
    });

    it('keeps the head, gaze, and neck exactly as photographed so the face is copied, not re-imagined', () => {
      const prompt = buildBodyOnlyAvatarPrompt({ gender: 'male' });
      expect(prompt).toMatch(/same head angle and tilt/i);
      expect(prompt).toMatch(/do not turn, tilt, raise or lower the head/i);
      expect(prompt).toMatch(/keep the neck exactly as it appears in the photo/i);
      expect(prompt).toMatch(/do not re-imagine, idealize or replace it/i);
      expect(prompt).not.toMatch(/chin level/i);
    });

    it('removes clothing bulk without adding muscle or thickening facial hair', () => {
      const prompt = buildBodyOnlyAvatarPrompt({ gender: 'male' });
      expect(prompt).toMatch(/subtract that added bulk/i);
      expect(prompt).toMatch(/do not add muscle/i);
      expect(prompt).toMatch(/do not make facial hair thicker, darker/i);
      expect(prompt).toMatch(/arms relaxed/i);
    });

    it('uses the gendered base outfit, white background, and source analysis', () => {
      const female = buildBodyOnlyAvatarPrompt({ gender: 'female', sourceAnalysis: analysis });
      expect(female).toContain(getAvatarBaseClothingInstruction('female'));
      expect(female).toContain(AVATAR_WHITE_BACKGROUND_INSTRUCTION);
      expect(female).toMatch(/key issues: bulky jacket/);
    });

    it('lets a custom intro replace the default opening but keeps every rule', () => {
      const prompt = buildBodyOnlyAvatarPrompt({ gender: 'neutral', override: '  Custom intro.  ' });
      expect(prompt.startsWith('Custom intro.')).toBe(true);
      expect(prompt).toMatch(/same head angle and tilt/i);
    });

    it('uses a natural long-lens studio camera and the realism rule', () => {
      const prompt = buildBodyOnlyAvatarPrompt({ gender: 'male' });
      expect(prompt).toMatch(/85 mm portrait lens/);
      expect(prompt).toMatch(/camera at waist height/);
      expect(prompt).toMatch(/no wide-angle distortion/);
      expect(prompt).toMatch(/PHOTOGRAPHIC REALISM/);
    });

    it('is versioned as the body-only prompt', () => {
      expect(AVATAR_PROMPT_VERSION).toMatch(/body-only/);
    });
  });
});
