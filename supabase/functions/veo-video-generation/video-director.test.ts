import {
  buildFashionVideoPrompt,
  getCompatibleVideoPresetIds,
  normalizeVideoAnalysis,
  SAFE_VIDEO_ANALYSIS,
  selectVideoPreset,
  VIDEO_DIRECTOR_VERSION,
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
  outfit: [],
};

const ALL_PRESETS: VideoPresetId[] = [
  'editorial_three_beat',
  'crane_down_hero',
  'orbit_reveal',
  'runway_walk_track',
  'fabric_breeze_arc',
  'detail_cut_sequence',
  'portrait_editorial',
  'seated_editorial',
];

const PLANTED_FEET: VideoPresetId[] = ['detail_cut_sequence', 'crane_down_hero'];

describe('image-aware fashion video director (v2 editorial)', () => {
  it('is versioned v2 so generated rows can be compared with v1', () => {
    expect(VIDEO_DIRECTOR_VERSION).toBe('fashion-video-v2');
  });

  it('gives low-confidence images the camera-driven cut sequence only', () => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, confidence: 0.64 })).toEqual(['detail_cut_sequence']);
    expect(getCompatibleVideoPresetIds(SAFE_VIDEO_ANALYSIS)).toEqual(['detail_cut_sequence']);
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
      outfit: [],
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
      outfit: [],
    });
    expect(normalizeVideoAnalysis({ confidence: -2 }).confidence).toBe(0);
    expect(normalizeVideoAnalysis({ confidence: Number.NaN }).confidence).toBe(0);
  });

  it('uses the seated preset for seated stance or framing', () => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, stance: 'seated' })).toEqual(['seated_editorial']);
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, framing: 'seated' })).toEqual(['seated_editorial']);
  });

  it('uses portrait-friendly presets for non-full-body framing', () => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, framing: 'portrait' })).toEqual([
      'portrait_editorial',
      'detail_cut_sequence',
    ]);
  });

  it.each([
    ['heels', { footwear: 'heels' as const }],
    ['unknown footwear', { footwear: 'unknown' as const }],
    ['crossed legs', { stance: 'crossed_legs' as const }],
    ['limited space', { movement_space: 'limited' as const }],
    ['walking in heels', { stance: 'walking' as const, footwear: 'heels' as const }],
  ])('keeps feet planted for %s', (_label, override) => {
    const analysis = { ...balancedAnalysis, ...override };
    expect(getCompatibleVideoPresetIds(analysis)).toEqual(PLANTED_FEET);
    const selected = Array.from({ length: 40 }, (_, i) => selectVideoPreset(analysis, `planted-${i}`).id);
    expect(selected).not.toContain('runway_walk_track');
    expect(selected).not.toContain('orbit_reveal');
  });

  it('offers the full editorial range for a balanced full-body stance', () => {
    const compatible = getCompatibleVideoPresetIds(balancedAnalysis);
    expect(compatible).toEqual(['editorial_three_beat', 'crane_down_hero', 'orbit_reveal']);
    const selected = new Set(Array.from({ length: 60 }, (_, i) => selectVideoPreset(balancedAnalysis, `bal-${i}`).id));
    expect(selected.size).toBe(3);
  });

  it('drops the orbit when motion risk is high', () => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, motion_risk: 'high' })).not.toContain('orbit_reveal');
  });

  it('allows the runway walk only when walking with ample space and safe footwear', () => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, stance: 'walking' })).toContain('runway_walk_track');
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, stance: 'walking', footwear: 'athletic' })).toContain('runway_walk_track');
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, stance: 'walking', motion_risk: 'high' })).not.toContain('runway_walk_track');
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, stance: 'walking', movement_space: 'limited' })).not.toContain('runway_walk_track');
  });

  it.each(['flowy', 'layered'] as const)('adds the fabric breeze for stable %s garments but not while walking', (garment_motion) => {
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, garment_motion })).toContain('fabric_breeze_arc');
    expect(getCompatibleVideoPresetIds({ ...balancedAnalysis, garment_motion, stance: 'walking' })).not.toContain('fabric_breeze_arc');
  });

  it('returns the same preset for the same seed', () => {
    expect(selectVideoPreset(balancedAnalysis, 'seed')).toEqual(selectVideoPreset(balancedAnalysis, 'seed'));
  });

  it('never repeats the previous style when another safe style exists', () => {
    for (const previous of getCompatibleVideoPresetIds(balancedAnalysis)) {
      const picks = Array.from({ length: 30 }, (_, i) => selectVideoPreset(balancedAnalysis, `regen-${i}`, previous).id);
      expect(picks).not.toContain(previous);
      expect(picks.every(id => getCompatibleVideoPresetIds(balancedAnalysis).includes(id))).toBe(true);
    }
  });

  it('reuses the only safe style when nothing else is compatible', () => {
    expect(selectVideoPreset(SAFE_VIDEO_ANALYSIS, 'x', 'detail_cut_sequence').id).toBe('detail_cut_sequence');
  });

  it('ignores unknown or legacy v1 previous presets', () => {
    expect(getCompatibleVideoPresetIds(balancedAnalysis)).toContain(
      selectVideoPreset(balancedAnalysis, 'legacy', 'pose_hold_push_in').id,
    );
    expect(selectVideoPreset(balancedAnalysis, 'n', null).id).toBe(selectVideoPreset(balancedAnalysis, 'n').id);
  });

  it('names every outfit layer in the prompt so close-ups cannot invent garments', () => {
    const prompt = buildFashionVideoPrompt('fabric_breeze_arc', [
      'blue varsity jacket, white leather sleeves, cherub patches',
      '  hoodie under the jacket:   white hood, navy body ',
      '',
    ]);
    const blocks = prompt.split('\n\n');
    expect(blocks).toHaveLength(8);
    expect(blocks[1]).toBe(
      'Outfit, identical in every shot including close-ups (outermost layer first):\n'
      + '- blue varsity jacket, white leather sleeves, cherub patches\n'
      + '- hoodie under the jacket: white hood, navy body',
    );
    expect(prompt).toMatch(/add, remove or recolour any layer/);
  });

  it('caps and cleans the outfit list from analysis', () => {
    const outfit = normalizeVideoAnalysis({ outfit: [...Array(15)].map((_, i) => `item ${i}`).concat([42 as unknown as string]) }).outfit;
    expect(outfit).toHaveLength(10);
    expect(normalizeVideoAnalysis({ outfit: 'jacket' }).outfit).toEqual([]);
  });

  it('isolates the preset table from caller mutation', () => {
    const first = selectVideoPreset(SAFE_VIDEO_ANALYSIS, 'm');
    const before = buildFashionVideoPrompt(first.id);
    (first.shots as string[]).push('corrupted');
    expect(selectVideoPreset(SAFE_VIDEO_ANALYSIS, 'm').shots).not.toContain('corrupted');
    expect(buildFashionVideoPrompt(first.id)).toBe(before);
  });

  it.each(ALL_PRESETS)('builds an Omni-style multi-shot prompt for %s', (presetId) => {
    const prompt = buildFashionVideoPrompt(presetId);
    const blocks = prompt.split('\n\n');

    expect(blocks).toHaveLength(7); // no outfit block without an outfit
    expect(blocks[0]).toBe('Use this image as the first frame. It shows the person and the outfit for every shot.');
    const shotLines = blocks[2].split('\n');
    expect(shotLines).toHaveLength(3);
    expect(shotLines[0]).toMatch(/^\[0-\d+s\] /);
    expect(shotLines[2]).toMatch(/^\[\d+-8s\] /);
    expect(shotLines.slice(1).some(line => /\bCut\b/.test(line))).toBe(true);
    expect(prompt).toMatch(/Keep the person's face, body, hairstyle and skin tone identical in every shot/);
    expect(prompt).toMatch(/Keep the exact backdrop and lighting from the image in every shot/);
    expect(prompt).toMatch(/^Do not change the backdrop/m);
    expect(prompt).not.toMatch(/lighting may be refined|cinematic lighting/i);
    expect(blocks[6]).toBe('Silent video: no music, no dialogue, no sound effects, no ambient sound.');
    expect(prompt).not.toMatch(/single continuous|no scene cuts|Avoid:/i);
  });
});
