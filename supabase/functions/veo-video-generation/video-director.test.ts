import {
  buildFashionVideoPrompt,
  getCompatibleVideoPresetIds,
  normalizeVideoAnalysis,
  SAFE_VIDEO_ANALYSIS,
  selectVideoPreset,
  type VideoImageAnalysis,
  type VideoPresetId,
} from './video-director';

const balancedAnalysis: VideoImageAnalysis = {
  framing: 'full_body',
  stance: 'stable_parallel',
  footwear: 'flats',
  garment_motion: 'structured',
  movement_space: 'ample',
  hands_risk: 'low',
  motion_risk: 'low',
  confidence: 0.92,
};

const expectedPresetText: Record<VideoPresetId, { motion: string; camera: string }> = {
  pose_hold_push_in: {
    motion: 'Preserve the starting stance; add one subtle weight/shoulder shift, natural blink, slight chin turn, then settle.',
    camera: 'Stable eye-level full-body frame with one extremely slow push-in; head and both feet remain visible.',
  },
  subtle_shift_locked: {
    motion: 'Make one restrained weight shift, allow shoulders and free hand to settle, then hold.',
    camera: 'Locked stabilized composition preserving the source framing.',
  },
  three_quarter_pivot: {
    motion: 'Make one balanced 20-to-30-degree pivot into a three-quarter pose, then hold with grounded feet.',
    camera: 'Locked eye-level full-body framing.',
  },
  single_step_track: {
    motion: 'Take one controlled natural step, transfer weight, then settle.',
    camera: 'One slow backward tracking move maintaining full-body framing.',
  },
  fabric_response_locked: {
    motion: 'Make one small torso turn with subtle realistic fabric response, then hold.',
    camera: 'Locked full-body framing without orbit, pan, or zoom.',
  },
  seated_upper_body: {
    motion: 'Keep lower body fixed; make one slight shoulder/chin turn, then settle.',
    camera: 'One minimal push-in preserving the seated composition.',
  },
};

const fidelity = 'Preserve the exact identity, face, expression, body proportions, hairstyle, skin tone, garment construction, fit, length, colors, patterns, footwear, scene, and lighting from the source image.';
const avoid = 'Avoid: walking unless explicitly directed, spinning, 360-degree rotation, warped limbs or hands, extra fingers, sliding or floating feet, face morphing, body deformation, garment changes, camera shake, rapid zoom, cuts, shot changes, reframing, cropped head, or cropped feet.';

describe('image-aware fashion video director', () => {
  it('keeps crossed legs in heels pose-safe and never selects walking or pivot motion', () => {
    const analysis: VideoImageAnalysis = {
      ...balancedAnalysis,
      stance: 'crossed_legs',
      footwear: 'heels',
    };

    expect(selectVideoPreset(analysis, 'a').id).toBe('pose_hold_push_in');

    const selectedIds = Array.from({ length: 20 }, (_, index) =>
      selectVideoPreset(analysis, `crossed-heels-${index}`).id,
    );
    expect(selectedIds).not.toContain('single_step_track');
    expect(selectedIds).not.toContain('three_quarter_pivot');
  });

  it('uses only the safest pose hold when image-analysis confidence is low', () => {
    const analysis = { ...balancedAnalysis, confidence: 0.64 };

    expect(getCompatibleVideoPresetIds(analysis)).toEqual(['pose_hold_push_in']);
    expect(selectVideoPreset(analysis, 'any-seed').id).toBe('pose_hold_push_in');
  });

  it('normalizes unknown enum values to safe defaults and clamps confidence', () => {
    expect(normalizeVideoAnalysis({
      framing: 'wide',
      stance: 'jumping',
      footwear: 'boots',
      garment_motion: 'billowing',
      movement_space: 'crowded',
      hands_risk: 'extreme',
      motion_risk: 'extreme',
      confidence: 3,
    })).toEqual({
      framing: 'unknown',
      stance: 'unknown',
      footwear: 'unknown',
      garment_motion: 'unknown',
      movement_space: 'unknown',
      hands_risk: 'high',
      motion_risk: 'high',
      confidence: 1,
    });

    expect(SAFE_VIDEO_ANALYSIS).toEqual({
      framing: 'unknown',
      stance: 'unknown',
      footwear: 'unknown',
      garment_motion: 'unknown',
      movement_space: 'unknown',
      hands_risk: 'high',
      motion_risk: 'high',
      confidence: 0,
    });
    expect(normalizeVideoAnalysis({ confidence: -2 }).confidence).toBe(0);
    expect(normalizeVideoAnalysis({ confidence: Number.NaN }).confidence).toBe(0);
  });

  it('allows a balanced full-body stable stance to use only compatible safe options', () => {
    const compatible = getCompatibleVideoPresetIds(balancedAnalysis);

    expect(compatible).toEqual([
      'pose_hold_push_in',
      'subtle_shift_locked',
      'three_quarter_pivot',
    ]);

    const selected = Array.from({ length: 50 }, (_, index) =>
      selectVideoPreset(balancedAnalysis, `balanced-${index}`).id,
    );
    expect(selected).toContain('three_quarter_pivot');
    expect(selected.every((id) => compatible.includes(id))).toBe(true);
  });

  it('returns the same compatible preset for the same seed', () => {
    expect(selectVideoPreset(balancedAnalysis, 'stable-seed')).toEqual(
      selectVideoPreset(balancedAnalysis, 'stable-seed'),
    );
  });

  it('uses the seated preset for seated stance or framing', () => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, stance: 'seated' })).toEqual([
      'seated_upper_body',
    ]);
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, framing: 'seated' })).toEqual([
      'seated_upper_body',
    ]);
  });

  it('locks non-full-body images to a subtle shift', () => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, framing: 'portrait' })).toEqual([
      'subtle_shift_locked',
    ]);
  });

  it('allows a single tracked step only for walking with ample space and low motion risk', () => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, stance: 'walking' })).toEqual([
      'pose_hold_push_in',
      'subtle_shift_locked',
      'single_step_track',
    ]);
    expect(getCompatibleVideoPresetIds({
      ...balancedAnalysis,
      stance: 'walking',
      movement_space: 'limited',
    })).not.toContain('single_step_track');
    expect(getCompatibleVideoPresetIds({
      ...balancedAnalysis,
      stance: 'walking',
      motion_risk: 'medium',
    })).not.toContain('single_step_track');
  });

  it('restricts unknown footwear to pose-safe options across stances and seeds', () => {
    const analyses = [
      { ...balancedAnalysis, footwear: 'unknown' as const },
      { ...balancedAnalysis, footwear: 'unknown' as const, stance: 'walking' as const },
    ];

    for (const analysis of analyses) {
      expect(getCompatibleVideoPresetIds(analysis)).toEqual([
        'pose_hold_push_in',
        'subtle_shift_locked',
      ]);
      const selected = Array.from({ length: 40 }, (_, index) =>
        selectVideoPreset(analysis, `unknown-feet-${analysis.stance}-${index}`).id,
      );
      expect(selected).not.toContain('three_quarter_pivot');
      expect(selected).not.toContain('single_step_track');
    }
  });

  it('does not use fabric response while walking in a flowy garment', () => {
    expect(getCompatibleVideoPresetIds({
      ...balancedAnalysis,
      stance: 'walking',
      garment_motion: 'flowy',
    })).not.toContain('fabric_response_locked');
  });

  it.each(['flowy', 'layered'] as const)('allows locked fabric response for stable %s garments', (garment_motion) => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, garment_motion })).toContain(
      'fabric_response_locked',
    );
  });

  it.each<VideoPresetId>([
    'pose_hold_push_in',
    'subtle_shift_locked',
    'three_quarter_pivot',
    'single_step_track',
    'fabric_response_locked',
    'seated_upper_body',
  ])('builds one continuous, source-faithful prompt for %s', (presetId) => {
    const prompt = buildFashionVideoPrompt(presetId);
    const blocks = prompt.split('\n\n');

    expect(blocks).toHaveLength(6);
    expect(blocks[5]).toBe('Audio: Completely silent video with no audio. No music, no dialogue, no speech, no sound effects, no ambient sound.');
    expect(blocks[0]).toBe('Shot contract: Single continuous 8-second luxury fashion lookbook shot.');
    expect(blocks[1]).toBe(`Subject motion: ${expectedPresetText[presetId].motion}`);
    expect(blocks[2]).toBe(`Camera: ${expectedPresetText[presetId].camera}`);
    expect(blocks[3]).toBe(`Fidelity: ${fidelity}`);
    expect(blocks[4]).toBe(avoid);
    expect(prompt.match(/^Subject motion:/gm)).toHaveLength(1);
    expect(prompt.match(/^Camera:/gm)).toHaveLength(1);
    expect(prompt).not.toMatch(/macro insert|crane sweep|cutaway/i);
  });

  it('isolates later selections and prompts from caller mutation', () => {
    const presetId: VideoPresetId = 'pose_hold_push_in';
    const selected = selectVideoPreset({ ...balancedAnalysis, confidence: 0.1 }, 'mutation-seed');
    const expectedPrompt = buildFashionVideoPrompt(presetId);

    try {
      selected.subjectMotion = 'corrupted motion';
      selected.camera = 'corrupted camera';

      expect(selectVideoPreset({ ...balancedAnalysis, confidence: 0.1 }, 'mutation-seed')).toEqual({
        id: presetId,
        subjectMotion: expectedPresetText[presetId].motion,
        camera: expectedPresetText[presetId].camera,
      });
      expect(buildFashionVideoPrompt(presetId)).toBe(expectedPrompt);
    } finally {
      selected.subjectMotion = expectedPresetText[presetId].motion;
      selected.camera = expectedPresetText[presetId].camera;
    }
  });
});
