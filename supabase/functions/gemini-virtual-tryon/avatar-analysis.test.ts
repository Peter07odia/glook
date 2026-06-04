import {
  getAvatarBaseClothingInstruction,
  normalizeAvatarImageSize,
  normalizeAvatarSourceAnalysis,
  resolveAvatarPromptGender,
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

  it('uses the same pants-based base clothing for every avatar route', () => {
    const male = getAvatarBaseClothingInstruction('male').toLowerCase();
    const female = getAvatarBaseClothingInstruction('female').toLowerCase();
    const neutral = getAvatarBaseClothingInstruction('neutral').toLowerCase();

    expect(male).toBe(female);
    expect(female).toBe(neutral);
    expect(neutral).toContain('full-length');
    expect(neutral).toContain('pants');
    expect(neutral).toContain('two separate pant legs');
    expect(neutral).not.toContain('skirt');
    expect(neutral).not.toContain('shorts');
    expect(neutral).not.toContain('leggings');
  });

  it('defaults avatar image generation to 4K and rejects unsupported sizes', () => {
    expect(normalizeAvatarImageSize(undefined)).toBe('4K');
    expect(normalizeAvatarImageSize('4K')).toBe('4K');
    expect(normalizeAvatarImageSize('2k')).toBe('2K');
    expect(normalizeAvatarImageSize('bad-size')).toBe('4K');
  });
});
