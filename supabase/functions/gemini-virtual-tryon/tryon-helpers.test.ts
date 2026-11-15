import fs from 'fs';
import path from 'path';
import {
  buildQueuedTryOnMetadata,
  buildTryOnPrompt,
  buildTryOnVariationPrompt,
  MAX_DETAIL_VIEWS_PER_GARMENT,
  NATURAL_PHOTO_CLAUSE,
  SCENE_INTEGRATION_CLAUSE,
  VARIATION_CAMERA_LOCK_CLAUSE,
  shouldUseMainVariationRoute,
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
    expect(prompt).toContain('long portrait lens (about 85 mm) positioned 15-20 feet away');
    expect(prompt).toContain('BACKGROUND LOCK: Preserve the first image background exactly.');
  });

  it('emits a fit-reference role line and advances the image ordinal when a reference is present', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'dress', name: 'Swirl Maxi Dress', hasReferenceImage: true, referenceRole: 'fit_reference' },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    // Image 1 = avatar, image 2 = primary (flat) garment, image 3 = the fit reference.
    expect(prompt).toContain('The second image is garment reference 1: dress, shown flat.');
    // Flat image is scoped to pattern/color/texture only when a fit reference exists.
    expect(prompt).toContain('source of truth for the garment\'s PATTERN, PRINT, COLORS, and FABRIC TEXTURE only');
    // Reference image is the FIT authority with positive, leading instructions.
    expect(prompt).toContain('The third image shows the SAME dress worn on a real body. THIS IMAGE IS THE AUTHORITY FOR FIT.');
    expect(prompt).toContain('If this image and the flat image disagree about length, tightness, or shape, THIS image wins.');
    expect(prompt).toContain('Do not change the garment into a looser or shorter version than shown here.');
    // Identity/pose must still be fenced off so the source model does not bleed in.
    expect(prompt).toContain('keep the person\'s own face, body shape, skin tone, hair, pose, and background from the first image');
  });

  it('keeps ordinals correct for a later garment when an earlier garment carries a reference', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'top', name: 'Ribbed Tank', hasReferenceImage: true, referenceRole: 'fit_reference' },
        { category: 'bottom', name: 'Wide Trousers' },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    // Layer order puts bottom first (image 2). Top is image 3, its reference
    // image 4, so the second garment's primary must land on image 5? No — only
    // the top carries a reference. Order: avatar(1), bottom(2), top(3), top-ref(4).
    expect(prompt).toContain('The second image is garment reference 1: bottom.');
    expect(prompt).toContain('The third image is garment reference 2: top, shown flat.');
    expect(prompt).toContain('The fourth image shows the SAME top worn on a real body. THIS IMAGE IS THE AUTHORITY FOR FIT.');
  });

  it('numbers extra product views after the fit reference and limits them to construction detail', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'dress', name: 'Swirl Maxi Dress', hasReferenceImage: true, referenceRole: 'fit_reference', detailViewCount: 2 },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('The third image shows the SAME dress worn on a real body.');
    expect(prompt).toContain('The fourth image is another product photo of the SAME dress from a different angle');
    expect(prompt).toContain('The fifth image is another product photo of the SAME dress from a different angle');
    expect(prompt).toContain('not any person, face, body, pose, or background');
  });

  it('keeps later garments numbered correctly after a garment with extra views', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'top', name: 'Ribbed Tank', detailViewCount: 1 },
        { category: 'bottom', name: 'Wide Leg Trousers' },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    // Every image position is named once, in order, whatever the layering order of the garments.
    const ordinals = [...prompt.matchAll(/^- The (\w+) image (?:is|shows)/gm)].map(m => m[1]);
    expect(ordinals).toEqual(['first', 'second', 'third', 'fourth']);
    expect(prompt.match(/another product photo of the SAME/g)).toHaveLength(1);
  });

  it('caps extra product views per garment', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'dress', name: 'Dress', detailViewCount: 9 }],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });
    expect(prompt.match(/another product photo of the SAME/g)).toHaveLength(MAX_DETAIL_VIEWS_PER_GARMENT);
  });

  it('omits the reference line when hasReferenceImage is false (single-image fallback)', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'dress', name: 'Swirl Maxi Dress', referenceRole: 'fit_reference', hasReferenceImage: false },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('The second image is garment reference 1: dress.');
    expect(prompt).not.toContain('worn on a model');
  });

  it('adds face and body fidelity clauses to every try-on prompt', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'dress', name: 'Black Mini Dress' }],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('FACE FIDELITY:');
    expect(prompt).toContain('BODY FIDELITY:');
    // The novel body-inference rule: newly exposed limbs keep the covered volume.
    expect(prompt).toContain('render those limbs at the volume the covered silhouette implies');
    expect(prompt).toContain('Do not slim the body, narrow the hips, thin the legs');
    expect(prompt).toContain('do not make the person look more conventionally attractive');
  });

  it('describes the face identity reference as image 2 and shifts garment ordinals when present', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'top', name: 'White Shirt' },
        { category: 'bottom', name: 'Tailored Trousers' },
      ],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
      hasFaceReference: true,
    });

    expect(prompt).toContain('The second image is a close-up identity reference of the SAME person');
    expect(prompt).toContain('Ignore its clothing, background, lighting, pose, framing, and hair styling');
    // Garment ordinals shift by one: bottom sorts before top.
    expect(prompt).toContain('The third image is garment reference 1: bottom.');
    expect(prompt).toContain('The fourth image is garment reference 2: top.');
  });

  it('keeps fit-reference ordinals correct when a face reference is also present', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'dress', name: 'Swirl Maxi Dress', hasReferenceImage: true, referenceRole: 'fit_reference' },
      ],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
      hasFaceReference: true,
    });

    // 1 = avatar, 2 = face reference, 3 = flat garment, 4 = fit reference.
    expect(prompt).toContain('The third image is garment reference 1: dress, shown flat.');
    expect(prompt).toContain('The fourth image shows the SAME dress worn on a real body.');
  });

  it('does not mention a face reference when none is provided', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'top', name: 'White Shirt' }],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).not.toContain('close-up identity reference');
    expect(prompt).toContain('The second image is garment reference 1: top.');
  });

  it('bakes a pose directive into the prompt and stops preserving the original pose', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'dress', name: 'Swirl Maxi Dress' }],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
      poseDirective: 'confident fashion pose, one hand on waist, other arm down naturally, legs crossed in front, elegant posture',
    });

    // The new pose is applied...
    expect(prompt).toContain('Re-pose the person into this exact pose');
    expect(prompt).toContain('legs crossed in front');
    // ...and the conflicting "preserve pose" instruction is removed.
    expect(prompt).toContain('The body POSE is the one exception');
    expect(prompt).not.toContain('Preserve the same face, hair, skin tone, body shape, pose, and background from the first image.');
    // Garment fidelity must be protected while re-posing.
    expect(prompt).toContain('Do not change the garments, their fit, length, color, or pattern when changing the pose.');
  });

  it('preserves the original pose when no pose directive is given', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'dress', name: 'Swirl Maxi Dress' }],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('Preserve the same face, hair, skin tone, body shape, pose, and background from the first image.');
    expect(prompt).not.toContain('Re-pose the person');
  });

  it('locks base try-on output to the clean avatar background instead of inventing floor smears', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'outfit_set', name: 'Coordinated green set' }],
      baseFrame: { width: 1024, height: 1536 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('BACKGROUND LOCK: Preserve the first image background exactly.');
    expect(prompt).toContain('pure white edge to edge');
    expect(prompt).toContain('Do not add gray/grey floor bands');
    expect(prompt).toContain('shadow smears around the legs, feet, or image edges');
    expect(prompt).toContain('otherwise preserve the first image\'s clean background without adding floor marks');
    expect(prompt).not.toContain('Make the location feel physically real around the person with plausible ground contact, shadows, scale, and depth.');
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

  it('allows supplemental shoes to be applied with a coordinated outfit set', () => {
    const prompt = buildTryOnPrompt({
      garments: [
        { category: 'outfit_set', name: 'Coordinated linen set' },
        { category: 'shoes', name: 'Neutral heels' },
      ],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('garment reference 1: outfit_set.');
    expect(prompt).toContain('garment reference 2: shoes.');
    expect(prompt).toContain('Supplemental shoe or accessory references in this request may still replace shoes or accessories');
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

  it('prevents base leggings or pants from showing below dress hems', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'dress', name: 'Black Midi Dress' }],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });

    expect(prompt).toContain('Do not leave leggings, tights, pants, or base-layer fabric visible below the dress hem');
    expect(prompt).toContain('visible skin/bare legs');
  });

  it('builds scene variation prompts with realistic wider camera composition', () => {
    const prompt = buildTryOnVariationPrompt({ targetScene: 'neutral-studio' });

    expect(prompt).toContain('Generate the image in this new scene: "neutral-studio"');
    expect(prompt).toContain('Subject should occupy roughly 55-65% of the image height');
    expect(prompt).toContain('long portrait lens (about 85 mm) positioned 15-20 feet away');
    expect(prompt).toContain('Make the location feel physically real around the person');
    expect(prompt).toContain('Do not paste the person onto a backdrop or make them look composited');
    expect(prompt).toContain('Align both feet to the scene ground plane');
    expect(prompt).toContain('Cast natural contact shadows from the shoes onto the floor or street');
    expect(prompt).toContain('Match camera height, focal length, perspective lines, depth of field, and subject scale to the environment');
    expect(prompt).toContain('Relight the person and garments with the scene light direction, color temperature, and ambient bounce');
    expect(prompt).not.toContain('The second image is the exact background environment');
  });

  it('locks fixed scene variations to the supplied plate and its placement metadata', () => {
    const prompt = buildTryOnVariationPrompt({
      targetScene: 'paris-cafe',
      fixedScene: {
        name: 'Parisian Café Terrace',
        plateUrl: 'https://example.com/paris-cafe.png',
        placement: 'standing on the open pavement in front of the terrace',
        camera: 'standing eye level, 50 mm lens, warm late-afternoon light from the right',
      },
    });

    expect(prompt).toContain('The second image is the exact background environment');
    expect(prompt).toContain('standing on the open pavement in front of the terrace');
    expect(prompt).toContain('standing eye level, 50 mm lens');
    expect(prompt).toContain('Align both feet precisely to the visible ground plane');
    expect(prompt).toContain('Cast natural contact shadows from the shoes onto the ground');
    expect(prompt).toContain('The person from the first image is the only new foreground subject');
    expect(prompt).toContain('Keep every background person already present in the plate exactly where they are');
    expect(prompt).not.toContain('Generate the image in this new scene');
  });

  it('includes the body fidelity clause in variation prompts', () => {
    const prompt = buildTryOnVariationPrompt({ targetPose: 'hands in pockets' });

    expect(prompt).toContain('BODY FIDELITY:');
    expect(prompt).toContain('Do not slim the body, narrow the hips, thin the legs');
  });

  it('locks pose variations to the existing background and scene', () => {
    const prompt = buildTryOnVariationPrompt({ targetPose: 'Confident stance' });

    expect(prompt).toContain('Keep the exact same background, environment, floor, walls, props, shadows, lighting, camera angle, and framing');
    expect(prompt).toContain('Do not change the room, studio, outdoor setting, backdrop, weather, time of day, or location');
    expect(prompt).toContain('Change only the body positioning');
    expect(prompt).not.toContain('Make the location feel physically real around the person');
    expect(prompt).not.toContain('Use an eye-level or slight waist-level long portrait lens (about 85 mm) positioned 15-20 feet away');
  });

  it('routes a single regular item to 4K try-on output', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'top', name: 'Cotton Graphic T-Shirt' }],
      config: {
        singleItemModel: 'gemini-3-pro-image',
        highQualityModel: 'gemini-3-pro-image',
        setModel: 'gemini-3-pro-image',
        multiItemModel: 'gemini-3-pro-image',
        highQualityImageSize: '4K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-3-pro-image',
      imageSize: '4K',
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
        highQualityImageSize: '4K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-3.1-flash-image-preview',
      imageSize: '4K',
      reason: 'single_item_precise_top',
      qualityMode: 'high_quality',
    });
  });

  it('routes dresses to the quality route because they replace both top and bottom', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'dress', name: 'Black Midi Dress' }],
      config: {
        singleItemModel: 'gemini-2.5-flash-image',
        highQualityModel: 'gemini-3-pro-image',
        setModel: 'gemini-3-pro-image',
        multiItemModel: 'gemini-3-pro-image',
        highQualityImageSize: '4K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-3-pro-image',
      imageSize: '4K',
      reason: 'dress_replacement',
      qualityMode: 'high_quality',
    });
  });

  it('routes dress plus shoes to the quality route instead of the two-item fast route', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'dress' }, { category: 'shoes' }],
      config: {
        singleItemModel: 'gemini-2.5-flash-image',
        highQualityModel: 'gemini-3-pro-image',
        setModel: 'gemini-3-pro-image',
        multiItemModel: 'gemini-3-pro-image',
        highQualityImageSize: '4K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-3-pro-image',
      imageSize: '4K',
      reason: 'dress_replacement',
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

  it('uses OpenAI for avatar generation while retaining Gemini for try-on and variations', () => {
    const indexSource = fs.readFileSync(path.join(__dirname, 'index.ts'), 'utf8');

    expect(indexSource).toContain("Deno.env.get('GEMINI_IMAGE_MODEL') || 'gemini-3-pro-image'");
    expect(indexSource).toContain("Deno.env.get('GEMINI_TRYON_MODEL') || 'gemini-3-pro-image'");
    expect(indexSource).toContain("Deno.env.get('GEMINI_SINGLE_ITEM_TRYON_MODEL') || Deno.env.get('GEMINI_TRYON_MODEL') || 'gemini-3-pro-image'");
    expect(indexSource).toContain("Deno.env.get('GEMINI_HIGH_QUALITY_TRYON_MODEL') || 'gemini-3-pro-image'");
    expect(indexSource).toContain("Deno.env.get('GEMINI_MULTI_ITEM_TRYON_MODEL') || 'gemini-3-pro-image'");
    expect(indexSource).toContain("Deno.env.get('GEMINI_HIGH_QUALITY_IMAGE_SIZE') || '4K'");
    expect(indexSource).toContain("Deno.env.get('GEMINI_VARIATION_MODEL') || 'gemini-2.5-flash-image'");
    expect(indexSource).toContain("from './openai-avatar.ts'");
    expect(indexSource).toContain('fetchOpenAICompatibleImageDataUrl');
    expect(indexSource).toContain("Deno.env.get('OPENAI_AVATAR_MODEL') || 'gpt-image-2'");
    expect(indexSource).toContain("Deno.env.get('OPENAI_AVATAR_SIZE') || '1024x1536'");
    expect(indexSource).toContain("Deno.env.get('OPENAI_AVATAR_QUALITY') || 'medium'");
    expect(indexSource).toContain('const generateAvatarAttempt = () => generateOpenAIAvatar({');
    expect(indexSource).toContain('await generateAvatarAttempt()');
    expect(indexSource).toContain('shouldPreferRetryIdentityAttempt(verdict, retryVerdict)');
    expect(indexSource).toContain('face_reference_attached: attachedReferenceViews.face');
    expect(indexSource).toContain('await fetchOpenAICompatibleImageDataUrl(userPhotoUrl)');

    const avatarBlock = indexSource.slice(
      indexSource.indexOf("if (operation === 'create_avatar')"),
      indexSource.indexOf("} else if (operation === 'virtual_tryon')"),
    );
    expect(avatarBlock).not.toContain('scoreAvatarAgainstSource({');
  });

  it('routes pose and scene variations through the main try-on model with 4K image config', () => {
    const indexSource = fs.readFileSync(path.join(__dirname, 'index.ts'), 'utf8');
    const variationBlock = indexSource.slice(
      indexSource.indexOf("} else if (operation === 'generate_variation')"),
      indexSource.indexOf('const variationImageData = extractFinalImageFromResponse(geminiResp);'),
    );

    expect(indexSource).toContain("Deno.env.get('GEMINI_POSE_SCENE_VARIATION_MODEL') || DEFAULT_TRYON_MODEL");
    expect(indexSource).toContain("Deno.env.get('GEMINI_VARIATION_IMAGE_SIZE') || '1K'");
    expect(variationBlock).toContain('const usesMainVariationRoute = shouldUseMainVariationRoute({ targetPose, targetScene, targetColor });');
    expect(variationBlock).toContain('usesMainVariationRoute ? POSE_SCENE_VARIATION_MODEL : DEFAULT_VARIATION_MODEL');
    expect(variationBlock).toContain('imageSize: usesMainVariationRoute ? VARIATION_IMAGE_SIZE : undefined');
    expect(variationBlock).toContain('const sceneDefinition = targetScene ? getTryOnScene(targetScene) : null;');
    expect(variationBlock).toContain('await urlToBase64(sceneDefinition.plateUrl)');
    expect(variationBlock).toContain('...(scenePlatePart ? [scenePlatePart] : [])');
    expect(variationBlock).toContain('fixedScene: scenePlateBase64 ? sceneDefinition : null');
    expect(variationBlock).not.toContain('Scene plate unavailable, falling back to text scene');
  });

  it('keeps the live-probed imageConfig shape for Gemini image options', () => {
    const indexSource = fs.readFileSync(path.join(__dirname, 'index.ts'), 'utf8');

    expect(indexSource).toContain('gemini-3-pro-image requires the `imageConfig` shape');
    expect(indexSource).toContain('generationConfig.imageConfig = {};');
    expect(indexSource).toContain('generationConfig.imageConfig.aspectRatio = options.aspectRatio;');
    expect(indexSource).toContain('generationConfig.imageConfig.imageSize = options.imageSize;');
    expect(indexSource).not.toContain('generationConfig.responseFormat = { image: {} };');
  });

  it('routes two separate items to 4K try-on output', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'top' }, { category: 'bottom' }],
      config: {
        singleItemModel: 'gemini-3-pro-image',
        highQualityModel: 'gemini-3-pro-image',
        setModel: 'gemini-3-pro-image',
        multiItemModel: 'gemini-3-pro-image',
        highQualityImageSize: '4K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-3-pro-image',
      imageSize: '4K',
      reason: 'two_item_fast',
      qualityMode: 'fast',
    });
  });

  it('routes outfit sets and 3+ separate items to 4K output', () => {
    const config = {
      singleItemModel: 'gemini-3-pro-image',
      highQualityModel: 'gemini-3-pro-image',
      setModel: 'gemini-3-pro-image',
      multiItemModel: 'gemini-3-pro-image',
      highQualityImageSize: '4K',
    };

    expect(selectTryOnModelRouting({
      garments: [{ category: 'outfit_set' }],
      config,
    })).toMatchObject({
      model: 'gemini-3-pro-image',
      imageSize: '4K',
      reason: 'outfit_set_fast',
    });

    expect(selectTryOnModelRouting({
      garments: [{ category: 'top' }, { category: 'bottom' }, { category: 'shoes' }],
      config,
    })).toMatchObject({
      model: 'gemini-3-pro-image',
      imageSize: '4K',
      reason: 'three_plus_item',
    });
  });

  it('requests 4K even when outfit sets use the same active try-on model', () => {
    const routing = selectTryOnModelRouting({
      garments: [{ category: 'outfit_set' }],
      config: {
        singleItemModel: 'gemini-3-pro-image',
        highQualityModel: 'gemini-3-pro-image',
        setModel: 'gemini-3-pro-image',
        multiItemModel: 'gemini-3-pro-image',
        highQualityImageSize: '4K',
      },
    });

    expect(routing).toEqual({
      model: 'gemini-3-pro-image',
      imageSize: '4K',
      reason: 'outfit_set_fast',
      qualityMode: 'fast',
    });
  });

  it.each(threeItemScenarios)('plans one round by default for $name', ({ garments }) => {
    const plan = planTryOnPasses(garments);

    expect(plan.processingStrategy).toBe('single_pass');
    expect(plan.passCount).toBe(1);
    expect(plan.passes[0].garments).toHaveLength(garments.length);
  });

  it('only runs the identity check after the result is saved, and never fails the try-on with it', () => {
    const indexSource = fs.readFileSync(path.join(__dirname, 'index.ts'), 'utf8');
    const jobSource = indexSource.slice(
      indexSource.indexOf('async function processVirtualTryOnJob('),
      indexSource.indexOf('async function executeTryOnPass('),
    );
    const passSource = indexSource.slice(
      indexSource.indexOf('async function executeTryOnPass('),
      indexSource.indexOf('// Main Handler'),
    );

    expect(passSource).not.toContain('performIdentityValidation');
    expect(indexSource).not.toContain("'IDENTITY_LOCK_MISMATCH'");
    expect(jobSource.indexOf('await markWidgetJobReady'))
      .toBeLessThan(jobSource.indexOf('await recordAdvisoryIdentityCheck'));
  });

  it('leaves the selfie out of try-ons and uses one round unless a setting enables them', () => {
    const indexSource = fs.readFileSync(path.join(__dirname, 'index.ts'), 'utf8');

    expect(indexSource).toContain("isEnabledSetting('GEMINI_TRYON_FACE_REFERENCE')");
    expect(indexSource).not.toContain('GEMINI_TRYON_FIT_REFERENCE');
    expect(indexSource).toContain("garment.referenceRole === 'fit_reference' && !!garment.referenceImageUrl");
    expect(indexSource).toContain("allowTwoPass: isEnabledSetting('GEMINI_TRYON_TWO_PASS')");
  });

  it.each(threeItemScenarios)('plans two-pass execution for $name', ({ garments, expectedPasses }) => {
    const plan = planTryOnPasses(garments, { allowTwoPass: true });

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

describe('shouldUseMainVariationRoute', () => {
  it.each([
    [{ targetPose: 'hands in pockets' }],
    [{ targetScene: 'soho-street' }],
    [{ targetColor: '#C8A27A' }],
  ])('routes %j to the main variation path', (input) => {
    expect(shouldUseMainVariationRoute(input)).toBe(true);
  });

  it('keeps an angle-only variation on the default path', () => {
    expect(shouldUseMainVariationRoute({ targetAngle: 'side view' } as never)).toBe(false);
  });
});

describe('accessory prompts', () => {
  const baseFrame = { width: 1024, height: 1536 };
  const prompt = (accessoryType?: string) => buildTryOnPrompt({
    garments: [{ category: 'bag', name: 'Item', accessoryType } as never],
    baseFrame,
    passIndex: 1,
    passCount: 1,
    baseImageRole: 'avatar_reference',
  });

  it('describes glasses as glasses and places them on the face', () => {
    const text = prompt('glasses');
    expect(text).toContain('garment reference 1: glasses');
    expect(text).toContain("on the person's face");
    expect(text).not.toContain('bag/accessory in a natural worn');
  });

  it('places a necklace around the neck', () => {
    expect(prompt('necklace')).toContain('around the neck');
  });

  it('keeps the bag wording for older apps that send no type', () => {
    const text = prompt();
    expect(text).toContain('garment reference 1: bag');
    expect(text).toContain('bag/accessory in a natural worn');
  });

  it('ignores an unrecognized type', () => {
    expect(prompt('spaceship')).toContain('garment reference 1: bag');
  });

  it('passes the accessory type from the request into the prompt input', () => {
    const indexSource = fs.readFileSync(path.join(__dirname, 'index.ts'), 'utf8');
    expect(indexSource).toContain('accessoryType: garment.accessoryType');
  });
});

describe('natural photo look', () => {
  it('asks every try-on for a real, unretouched studio photo', () => {
    const prompt = buildTryOnPrompt({
      garments: [{ category: 'top', name: 'White Shirt' }],
      baseFrame: { width: 1200, height: 1800 },
      passIndex: 1,
      passCount: 1,
      baseImageRole: 'avatar_reference',
    });
    expect(prompt).toContain(NATURAL_PHOTO_CLAUSE);
    expect(NATURAL_PHOTO_CLAUSE).toMatch(/not AI art/);
    expect(NATURAL_PHOTO_CLAUSE).toMatch(/do not airbrush/i);
  });

  it('keeps pose and color edits on the same camera, light, and sharpness', () => {
    const pose = buildTryOnVariationPrompt({ targetPose: 'Walking towards camera' });
    const color = buildTryOnVariationPrompt({ targetColor: 'Navy' });
    for (const prompt of [pose, color]) {
      expect(prompt).toContain(NATURAL_PHOTO_CLAUSE);
      expect(prompt).toContain(VARIATION_CAMERA_LOCK_CLAUSE);
    }
    expect(VARIATION_CAMERA_LOCK_CLAUSE).toMatch(/same sharpness/);
    expect(color).toMatch(/Keep the person's pose and the background exactly as they are/);
  });

  it('integrates the person into scenes with matching light, shadow, grade, camera and an untouched face', () => {
    const scene = buildTryOnVariationPrompt({ targetScene: 'neutral-studio' });
    expect(scene).toContain(NATURAL_PHOTO_CLAUSE);
    expect(scene).toContain(SCENE_INTEGRATION_CLAUSE);
    expect(SCENE_INTEGRATION_CLAUSE).toMatch(/follow the shadows/);
    expect(SCENE_INTEGRATION_CLAUSE).toMatch(/lamp post/);
    expect(SCENE_INTEGRATION_CLAUSE).toMatch(/must not look cleaner, crisper/);
    expect(SCENE_INTEGRATION_CLAUSE).toMatch(/same camera height and lens/);
    expect(SCENE_INTEGRATION_CLAUSE).toMatch(/weight slightly on one leg/);
    expect(SCENE_INTEGRATION_CLAUSE).toMatch(/facial features, face shape, expression, skin tone and identity must stay exactly/);
  });
});

