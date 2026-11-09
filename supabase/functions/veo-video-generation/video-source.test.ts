import {
  buildVideoSourceMetadata,
  canonicalizeVideoSource,
  normalizeOptionalString,
} from './video-source';

describe('video source canonicalization', () => {
  it('normalizes only nonempty strings', () => {
    expect(normalizeOptionalString('  scene  ')).toBe('scene');
    expect(normalizeOptionalString('   ')).toBeNull();
    expect(normalizeOptionalString({ value: 'scene' })).toBeNull();
    expect(normalizeOptionalString(['scene'])).toBeNull();
  });

  it('uses the owned variation image and canonical variation metadata', () => {
    expect(canonicalizeVideoSource({
      requestedImageUrl: ' https://images/variation.png ',
      parentImageUrl: 'https://images/original.png',
      variation: {
        id: ' variation-1 ',
        variation_type: ' color ',
        variation_value: ' crimson ',
        image_url: 'https://images/variation.png',
        metadata: { colorName: ' Ruby Red ' },
      },
    })).toEqual({
      ok: true,
      source: {
        imageUrl: 'https://images/variation.png',
        originalImageUrl: 'https://images/original.png',
        variationId: 'variation-1',
        variationType: 'color',
        variationValue: 'crimson',
        variationLabel: 'Ruby Red',
      },
    });
  });

  it('keeps the canonical base image when the parent row currently shows the selected variation', () => {
    expect(canonicalizeVideoSource({
      requestedImageUrl: 'https://images/variation.png',
      parentImageUrl: 'https://images/variation.png',
      canonicalBaseImageUrl: 'https://images/base.png',
      variation: {
        id: 'variation-1',
        variation_type: 'scene',
        variation_value: 'rooftop',
        image_url: 'https://images/variation.png',
        metadata: null,
      },
    })).toEqual({
      ok: true,
      source: {
        imageUrl: 'https://images/variation.png',
        originalImageUrl: 'https://images/base.png',
        variationId: 'variation-1',
        variationType: 'scene',
        variationValue: 'rooftop',
        variationLabel: 'rooftop',
      },
    });
  });

  it('maps the canonical source to the exact Edge metadata used by polling', () => {
    expect(buildVideoSourceMetadata({
      imageUrl: 'https://images/variation.png',
      originalImageUrl: 'https://images/base.png',
      variationId: 'variation-1',
      variationType: 'scene',
      variationValue: 'rooftop',
      variationLabel: 'Rooftop',
    })).toEqual({
      video_variation_id: 'variation-1',
      video_variation_type: 'scene',
      video_variation_value: 'rooftop',
      video_variation_label: 'Rooftop',
      video_original_image_url: 'https://images/base.png',
      video_variation_image_url: 'https://images/variation.png',
    });
  });

  it('rejects an image that does not match the owned variation', () => {
    expect(canonicalizeVideoSource({
      requestedImageUrl: 'https://attacker.invalid/image.png',
      parentImageUrl: 'https://images/original.png',
      variation: {
        id: 'variation-1',
        variation_type: 'scene',
        variation_value: 'rooftop',
        image_url: 'https://images/variation.png',
        metadata: null,
      },
    })).toEqual({
      ok: false,
      code: 'VIDEO_SOURCE_MISMATCH',
      message: 'Requested image does not match the selected variation',
    });
  });

  it('uses the owned parent image when no variation is selected', () => {
    expect(canonicalizeVideoSource({
      requestedImageUrl: 'https://images/original.png',
      parentImageUrl: 'https://images/original.png',
      variation: null,
    })).toEqual({
      ok: true,
      source: {
        imageUrl: 'https://images/original.png',
        originalImageUrl: 'https://images/original.png',
        variationId: null,
        variationType: null,
        variationValue: null,
        variationLabel: null,
      },
    });
  });

  it('accepts the original image after a variation replaced the parent image', () => {
    expect(canonicalizeVideoSource({
      requestedImageUrl: 'https://images/base.png',
      parentImageUrl: 'https://images/latest-pose.png',
      canonicalBaseImageUrl: 'https://images/base.png',
      variation: null,
    })).toEqual({
      ok: true,
      source: {
        imageUrl: 'https://images/base.png',
        originalImageUrl: 'https://images/base.png',
        variationId: null,
        variationType: null,
        variationValue: null,
        variationLabel: null,
      },
    });
  });

  it('still rejects an arbitrary image when a base image exists', () => {
    expect(canonicalizeVideoSource({
      requestedImageUrl: 'https://attacker.invalid/image.png',
      parentImageUrl: 'https://images/latest-pose.png',
      canonicalBaseImageUrl: 'https://images/base.png',
      variation: null,
    })).toEqual({
      ok: false,
      code: 'VIDEO_SOURCE_MISMATCH',
      message: 'Requested image does not match the try-on result',
    });
  });

  it('rejects an arbitrary image when no variation is selected', () => {
    expect(canonicalizeVideoSource({
      requestedImageUrl: 'https://attacker.invalid/image.png',
      parentImageUrl: 'https://images/original.png',
      variation: null,
    })).toEqual({
      ok: false,
      code: 'VIDEO_SOURCE_MISMATCH',
      message: 'Requested image does not match the try-on result',
    });
  });
});
