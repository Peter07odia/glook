import {
  buildFashionVideoPrompt,
  getCompatibleVideoPresetIds,
  normalizeVideoAnalysis,
  selectVideoPreset,
  type VideoImageAnalysis,
  type VideoPresetId,
} from './video-director';

const balancedAnalysis: VideoImageAnalysis = {
  framing: 'full_body',
  stance: 'stable_parallel',
  footwear: 'flats',
  garmentMotion: 'structured',
  motionRisk: 'low',
  movementSpace: 'ample',
  confidence: 0.92,
};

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
      garmentMotion: 'billowing',
      motionRisk: 'extreme',
      movementSpace: 'crowded',
      confidence: 3,
    })).toEqual({
      framing: 'unknown',
      stance: 'unknown',
      footwear: 'unknown',
      garmentMotion: 'unknown',
      motionRisk: 'high',
      movementSpace: 'unknown',
      confidence: 1,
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

  it.each<VideoPresetId>([
    'pose_hold_push_in',
    'subtle_shift_locked',
    'three_quarter_pivot',
    'single_step_track',
    'fabric_response_locked',
    'seated_upper_body',
  ])('builds one continuous, source-faithful prompt for %s', (presetId) => {
    const prompt = buildFashionVideoPrompt(presetId);

    expect(prompt.match(/^Subject motion:/gm)).toHaveLength(1);
    expect(prompt.match(/^Camera:/gm)).toHaveLength(1);
    expect(prompt.match(/^Fidelity:/gm)).toHaveLength(1);
    expect(prompt.match(/^Avoid:/gm)).toHaveLength(1);
    expect(prompt).toContain('Single continuous 8-second luxury fashion lookbook shot.');
    expect(prompt).toContain('exact identity, face, expression, body proportions, hairstyle, skin tone');
    expect(prompt).toContain('garment construction, fit, length, colors, patterns, footwear');
    expect(prompt).toContain('source scene and lighting');
    expect(prompt).not.toMatch(/\b360\b|macro insert|crane sweep|cutaway/i);
  });
});
