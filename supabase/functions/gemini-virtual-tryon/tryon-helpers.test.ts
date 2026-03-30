import {
  buildTryOnPrompt,
  extractFinalImageFromResponse,
  planTryOnPasses,
  validateFrameLock,
} from './tryon-helpers';

describe('try-on helpers', () => {
  const threeItemScenarios: Array<{
    name: string;
    garments: Array<{ category: 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'bag' }>;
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
    expect(prompt).toContain('The second image is garment reference 1: Tailored Trousers (bottom).');
    expect(prompt).toContain('The third image is garment reference 2: White Shirt (top).');
    expect(prompt).toContain('The fourth image is garment reference 3: Leather Boots (shoes).');
    expect(prompt).toContain('Stable layer order for the garments in this pass: bottom -> top -> shoes.');
    expect(prompt).toContain('Output must match the first image dimensions exactly: 1200x1800.');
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

  it('rejects materially reframed outputs', () => {
    const validation = validateFrameLock({
      source: { width: 832, height: 1248 },
      output: { width: 1024, height: 1024 },
      requestedAspectRatio: '2:3',
    });

    expect(validation.valid).toBe(false);
    expect(validation.mode).toBe('mismatch');
  });
});
