import fs from 'fs';
import path from 'path';
import {
  buildQueuedTryOnMetadata,
  buildTryOnPrompt,
  buildTryOnVariationPrompt,
  checkFetchedImageResponse,
  extractFinalImageFromResponse,
  planTryOnPasses,
  selectTryOnModelRouting,
  validateFrameLock,
} from './tryon-helpers';

describe('try-on helpers', () => {
  const threeItemScenarios: Array<{
    name: string;
    garments: Array<{ category: 'outfit_set' | 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'bag' }>;
    expectedPasses: string[][];
  }> = [
    {
      name: 'top + bottom + outerwear',
      garments: [
        { category: 'top' },
        { category: 'bottom' },
        { category: 'outerwear' },
      ],
      expectedPasses: [['bottom', 'top'], ['outerwear']],
    },
    {
      name: 'top + bottom + shoes',
      garments: [
        { category: 'shoes' },
        { category: 'top' },
        { category: 'bottom' },
      ],
      expectedPasses: [['bottom', 'top'], ['shoes']],
    },
    {
      name: 'dress + shoes + bag',
      garments: [
        { category: 'bag' },
        { category: 'dress' },
        { category: 'shoes' },
      ],
      expectedPasses: [['dress'], ['shoes', 'bag']],
    },
  ];

  it('ignores thought images and returns the last rendered image from the first candidate', () => {
    const response = {
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              {
                inlineData: {
                  mimeType: 'image/png',
                  data: 'thought-image',
                },
                thought: true,
              },
              {
                text: 'hidden reasoning text',
                thought: true,
              },
              {
                inlineData: {
                  mimeType: 'image/png',
                  data: 'rendered-image-1',
                },
              },
              {
                inlineData: {
                  mimeType: 'image/png',
                  data: 'rendered-image-2',
                },
              },
            ],
          },
        },
      ],
    };

    expect(extractFinalImageFromResponse(response)).toBe('data:image/png;base64,rendered-image-2');
  });

  it('builds a prompt with explicit image role mapping and stable category order', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'shoes', name: 'Leather Boots' },
        { category: 'top', name: 'White Shirt' },
        { category: 'bottom', name: 'Tailored Trousers' },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 2,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('The first image is the avatar identity, pose, background, lighting, and frame reference.');
    expect(prompt).toContain('The second image is garment reference 1: bottom.');
    expect(prompt).toContain('The third image is garment reference 2: top.');
    expect(prompt).toContain('The fourth image is garment reference 3: shoes.');
    expect(prompt).toContain('Stable layer order for the garments in this pass: bottom -> top -> shoes.');
    expect(prompt).toContain('Output must match the first image dimensions exactly: 1200x1800.');
    expect(prompt).toContain('Subject should occupy roughly 55-65% of the image height');
    expect(prompt).toContain('camera positioned 10-15 feet away');
  });

  it('treats a coordinated outfit set as one combined garment input', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'outfit_set', name: 'Coordinated linen set' }],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });
    const plan = planTryOnPasses([{ category: 'outfit_set' }]);

    expect(plan.passes[0].garments.map((garment) => garment.category)).toEqual(['outfit_set']);
    expect(prompt).toContain('garment reference 1: outfit_set.');
    expect(prompt).toContain('complete coordinated outfit set');
    expect(prompt).toContain('Dress the person in EVERY piece of this set');
    expect(prompt).toContain('fully remove and replace the original clothing');
  });

  it('keeps product titles out of generation text so the garment image stays source of truth', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        {
          category: 'dress',
          name: 'Fashion Nova Long Sleeve Snatched Off Shoulder Channing Maxi Dress',
        },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('garment reference 1: dress.');
    expect(prompt).toContain('The garment image is the source of truth');
    expect(prompt).not.toContain('Fashion Nova');
    expect(prompt).not.toContain('Long Sleeve');
    expect(prompt).not.toContain('Off Shoulder');
    expect(prompt).not.toContain('Channing');
  });

  it('instructs try-on to replace base garments for matching clothing categories', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'dress', name: 'Black Knit Dress' },
        { category: 'top', name: 'White Shirt' },
        { category: 'bottom', name: 'Tailored Trousers' },
        { category: 'shoes', name: 'Leather Boots' },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('Replace the existing top and bottom garments completely');
    expect(prompt).toContain('Replace the existing upper-body garment completely');
    expect(prompt).toContain('Replace the existing lower-body garment completely');
    expect(prompt).toContain('Replace the existing shoes completely');
    expect(prompt).toContain('Same-category garment references are replacements, not overlays');
  });

  it('builds scene variation prompts with realistic wider camera composition', () => {
    const prompt = buildTryOnVariationPrompt({ targetScene: 'Urban Street' });

    expect(prompt).toContain('Generate the image in this new scene: "Urban Street"');
    expect(prompt).toContain('Subject should occupy roughly 55-65% of the image height');
    expect(prompt).toContain('camera positioned 10-15 feet away');
    expect(prompt).toContain('Make the location feel physically real around the person');
  });

  it('locks pose variations to the existing background and scene', () => {
    const prompt = buildTryOnVariationPrompt({ targetPose: 'Confident stance' });

    expect(prompt).toContain('Keep the exact same background, environment, floor, walls, props, shadows, lighting, camera angle, and framing');
    expect(prompt).toContain('Do not change the room, studio, outdoor setting, backdrop, weather, time of day, or location');
    expect(prompt).toContain('Change only the body positioning');
    expect(prompt).not.toContain('Make the location feel physically real around the person');
    expect(prompt).not.toContain('Use an eye-level or slight waist-level camera positioned 10-15 feet away');
  });

  it('routes a single regular item to the fast 1K model', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'top', name: 'Cotton Graphic T-Shirt' }],
      config: {
        singleItemModel: 'gemini-2.5-flash-image',
        highQualityModel: 'gemini-3.1-flash-image-preview',
        setModel: 'gemini-3.1-flash-image-preview',
        multiItemModel: 'gemini-3.1-flash-image-preview',
        highQualityImageSize: '2K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-2.5-flash-image',
      imageSize: null,
      reason: 'single_item_fast',
      qualityMode: 'fast',
    });
  });

  it('routes precision-sensitive single tops to the quality route', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'top', name: "Men's Slim-Fit Dress Shirt" }],
      config: {
        singleItemModel: 'gemini-2.5-flash-image',
        highQualityModel: 'gemini-3.1-flash-image-preview',
        setModel: 'gemini-3.1-flash-image-preview',
        multiItemModel: 'gemini-3.1-flash-image-preview',
        highQualityImageSize: '2K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-3.1-flash-image-preview',
      imageSize: '2K',
      reason: 'single_item_precise_top',
      qualityMode: 'high_quality',
    });
  });

  it('adds controlled construction cues for dress shirts without dumping full product titles', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'top', name: "Men's Slim-Fit Dress Shirt" }],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('Target garment construction cues');
    expect(prompt).toContain('collared button-front dress shirt');
    expect(prompt).toContain('long sleeves');
    expect(prompt).toContain('a T-shirt must become the referenced shirt construction');
    expect(prompt).not.toContain("Men's Slim-Fit Dress Shirt");
  });

  it('persists a base variation snapshot when async try-on completion writes the result', () => {
    const indexSource = fs.readFileSync(path.join(__dirname, 'index.ts'), 'utf8');
    const completionBlock = indexSource.slice(
      indexSource.indexOf("processing_status: 'completed'"),
      indexSource.indexOf("console.log('✅ Async virtual try-on job completed:")
    );

    expect(completionBlock).toContain("from('virtual_tryon_variations').insert");
    expect(completionBlock).toContain("variation_type: 'base'");
    expect(completionBlock).toContain("variation_value: 'Original'");
    expect(completionBlock).toContain('image_url: publicUrl');
  });

  it('routes two separate items to the fast 2.5 model', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'top' }, { category: 'bottom' }],
      config: {
        singleItemModel: 'gemini-2.5-flash-image',
        highQualityModel: 'gemini-2.5-flash-image',
        setModel: 'gemini-3.1-flash-image-preview',
        multiItemModel: 'gemini-3.1-flash-image-preview',
        highQualityImageSize: '2K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-2.5-flash-image',
      imageSize: null,
      reason: 'two_item_fast',
      qualityMode: 'fast',
    });
  });

  it('routes outfit sets and 3+ separate items to the 2K quality model', () => {
    const config = {
      singleItemModel: 'gemini-2.5-flash-image',
      highQualityModel: 'gemini-2.5-flash-image',
      setModel: 'gemini-3.1-flash-image-preview',
      multiItemModel: 'gemini-3.1-flash-image-preview',
      highQualityImageSize: '2K',
    };

    expect(selectTryOnModelRouting({
      garments: [{ category: 'outfit_set' }],
      config,
    })).toMatchObject({
      model: 'gemini-3.1-flash-image-preview',
      imageSize: '2K',
      reason: 'outfit_set',
    });

    expect(selectTryOnModelRouting({
      garments: [{ category: 'top' }, { category: 'bottom' }, { category: 'shoes' }],
      config,
    })).toMatchObject({
      model: 'gemini-3.1-flash-image-preview',
      imageSize: '2K',
      reason: 'three_plus_item',
    });
  });

  it('keeps outfit sets on the fast 2.5 route without high-quality image sizing when set model is 2.5', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'outfit_set' }],
      config: {
        singleItemModel: 'gemini-2.5-flash-image',
        highQualityModel: 'gemini-2.5-flash-image',
        setModel: 'gemini-2.5-flash-image',
        multiItemModel: 'gemini-3.1-flash-image-preview',
        highQualityImageSize: '2K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-2.5-flash-image',
      imageSize: null,
      reason: 'outfit_set_fast',
      qualityMode: 'fast',
    });
  });

  it.each(threeItemScenarios)('plans two-pass execution for $name', ({ garments, expectedPasses }) => {
    const plan = planTryOnPasses(garments);

    expect(plan.processingStrategy).toBe('three_item_two_pass');
    expect(plan.passCount).toBe(2);
    expect(plan.passes.map((pass) => pass.garments.map((garment) => garment.category))).toEqual(expectedPasses);
  });

  it('accepts canonical Gemini output sizes when frame is preserved by uniform scale', () => {
    const validation = validateFrameLock({
      source: { width: 832, height: 1248 },
      output: { width: 848, height: 1264 },
      requestedAspectRatio: '2:3',
    });

    expect(validation.valid).toBe(true);
    expect(validation.mode).toBe('uniform_scale_preserved');
  });

  it('accepts lower-resolution try-on output from a 4K avatar when aspect frame is preserved', () => {
    const validation = validateFrameLock({
      source: { width: 2160, height: 3240 },
      output: { width: 832, height: 1248 },
      requestedAspectRatio: '2:3',
    });

    expect(validation.valid).toBe(true);
    expect(validation.mode).toBe('uniform_scale_preserved');
  });

  it('rejects materially reframed outputs', () => {
    const validation = validateFrameLock({
      source: { width: 832, height: 1248 },
      output: { width: 1024, height: 1024 },
      requestedAspectRatio: '2:3',
    });

    expect(validation.valid).toBe(false);
    expect(validation.mode).toBe('mismatch');
  });

  it('builds queued metadata before async try-on generation finishes', () => {
    const metadata = buildQueuedTryOnMetadata({
      baseFrame: { width: 832, height: 1248 },
      executionPlan: {
        processingStrategy: 'single_pass',
        passCount: 1,
      },
      frameLockTarget: { valid: true, mode: 'exact', reason: 'same frame' },
      identityLock: {
        enabled: true,
        strict: true,
        threshold: 0.85,
        validator_model: 'gemini-2.5-flash',
        validated: false,
      },
      workflowMode: 'one_shot_outfit',
      targetAspectRatio: '2:3',
      sourceAvatarUrl: 'https://example.com/base.png',
      identityReferenceAvatarUrl: 'https://example.com/avatar.png',
      requestMetadata: { attempt_number: 1 },
    });

    expect((metadata.async_job as any).status).toBe('processing');
    expect(metadata.processingStrategy).toBe('single_pass');
    expect(metadata.passCount).toBe(1);
    expect(metadata.pass_validation_summary).toEqual([]);
    expect(metadata.output_frame).toBeNull();
    expect(metadata.request_metadata).toEqual({ attempt_number: 1 });
  });
});

describe('checkFetchedImageResponse', () => {
  it('rejects non-OK responses (stale/expired/404 source URL)', () => {
    // A 404 storage URL: the body is a JSON error, not an image. Before the fix
    // this body was base64-encoded and sent to Gemini, producing the opaque
    // "Unable to process input image" 500.
    expect(
      checkFetchedImageResponse({
        status: 400,
        ok: false,
        contentType: 'application/json; charset=utf-8',
      }),
    ).toMatch(/^SOURCE_IMAGE_UNAVAILABLE: source image returned HTTP 400/);
  });

  it('rejects a 200 response whose body is not an image', () => {
    expect(
      checkFetchedImageResponse({
        status: 200,
        ok: true,
        contentType: 'application/json',
      }),
    ).toMatch(/^SOURCE_IMAGE_NOT_AN_IMAGE/);
  });

  it('rejects an empty image body', () => {
    expect(
      checkFetchedImageResponse({
        status: 200,
        ok: true,
        contentType: 'image/png',
        byteLength: 0,
      }),
    ).toMatch(/^SOURCE_IMAGE_EMPTY/);
  });

  it('accepts a valid image/png response with bytes', () => {
    expect(
      checkFetchedImageResponse({
        status: 200,
        ok: true,
        contentType: 'image/png',
        byteLength: 1500520,
      }),
    ).toBeNull();
  });

  it('accepts an image response when content-type header is absent', () => {
    expect(
      checkFetchedImageResponse({
        status: 200,
        ok: true,
        contentType: null,
        byteLength: 1024,
      }),
    ).toBeNull();
  });
});
