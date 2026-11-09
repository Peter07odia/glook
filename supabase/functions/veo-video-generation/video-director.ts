export type VideoFraming = 'full_body' | 'three_quarter' | 'portrait' | 'seated' | 'unknown';
export type VideoStance = 'stable_parallel' | 'crossed_legs' | 'walking' | 'seated' | 'unknown';
export type VideoFootwear = 'heels' | 'flats' | 'athletic' | 'unknown';
export type GarmentMotion = 'fitted' | 'structured' | 'flowy' | 'layered' | 'unknown';
export type RiskLevel = 'low' | 'medium' | 'high';
export type MovementSpace = 'ample' | 'limited' | 'unknown';
export type VideoPresetId =
  | 'pose_hold_push_in'
  | 'subtle_shift_locked'
  | 'three_quarter_pivot'
  | 'single_step_track'
  | 'fabric_response_locked'
  | 'seated_upper_body';

export interface VideoImageAnalysis {
  framing: VideoFraming;
  stance: VideoStance;
  footwear: VideoFootwear;
  garment_motion: GarmentMotion;
  movement_space: MovementSpace;
  hands_risk: RiskLevel;
  motion_risk: RiskLevel;
  confidence: number;
}

export interface VideoPreset {
  id: VideoPresetId;
  subjectMotion: string;
  camera: string;
}

export const VIDEO_DIRECTOR_VERSION = 'fashion-video-v1';

export const SAFE_VIDEO_ANALYSIS: VideoImageAnalysis = {
  framing: 'unknown',
  stance: 'unknown',
  footwear: 'unknown',
  garment_motion: 'unknown',
  movement_space: 'unknown',
  hands_risk: 'high',
  motion_risk: 'high',
  confidence: 0,
};

const VIDEO_FRAMINGS: readonly VideoFraming[] = ['full_body', 'three_quarter', 'portrait', 'seated', 'unknown'];
const VIDEO_STANCES: readonly VideoStance[] = ['stable_parallel', 'crossed_legs', 'walking', 'seated', 'unknown'];
const VIDEO_FOOTWEAR: readonly VideoFootwear[] = ['heels', 'flats', 'athletic', 'unknown'];
const GARMENT_MOTIONS: readonly GarmentMotion[] = ['fitted', 'structured', 'flowy', 'layered', 'unknown'];
const RISK_LEVELS: readonly RiskLevel[] = ['low', 'medium', 'high'];
const MOVEMENT_SPACES: readonly MovementSpace[] = ['ample', 'limited', 'unknown'];

const isAllowed = <T extends string>(value: unknown, allowed: readonly T[]): value is T =>
  typeof value === 'string' && allowed.includes(value as T);

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};

const clampConfidence = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
};

export const normalizeVideoAnalysis = (input: unknown): VideoImageAnalysis => {
  const value = asRecord(input);

  return {
    framing: isAllowed(value.framing, VIDEO_FRAMINGS) ? value.framing : SAFE_VIDEO_ANALYSIS.framing,
    stance: isAllowed(value.stance, VIDEO_STANCES) ? value.stance : SAFE_VIDEO_ANALYSIS.stance,
    footwear: isAllowed(value.footwear, VIDEO_FOOTWEAR) ? value.footwear : SAFE_VIDEO_ANALYSIS.footwear,
    garment_motion: isAllowed(value.garment_motion, GARMENT_MOTIONS)
      ? value.garment_motion
      : SAFE_VIDEO_ANALYSIS.garment_motion,
    movement_space: isAllowed(value.movement_space, MOVEMENT_SPACES)
      ? value.movement_space
      : SAFE_VIDEO_ANALYSIS.movement_space,
    hands_risk: isAllowed(value.hands_risk, RISK_LEVELS) ? value.hands_risk : SAFE_VIDEO_ANALYSIS.hands_risk,
    motion_risk: isAllowed(value.motion_risk, RISK_LEVELS) ? value.motion_risk : SAFE_VIDEO_ANALYSIS.motion_risk,
    confidence: clampConfidence(value.confidence),
  };
};

const VIDEO_PRESETS: Record<VideoPresetId, VideoPreset> = {
  pose_hold_push_in: {
    id: 'pose_hold_push_in',
    subjectMotion: 'Preserve the starting stance; add one subtle weight/shoulder shift, natural blink, slight chin turn, then settle.',
    camera: 'Stable eye-level full-body frame with one extremely slow push-in; head and both feet remain visible.',
  },
  subtle_shift_locked: {
    id: 'subtle_shift_locked',
    subjectMotion: 'Make one restrained weight shift, allow shoulders and free hand to settle, then hold.',
    camera: 'Locked stabilized composition preserving the source framing.',
  },
  three_quarter_pivot: {
    id: 'three_quarter_pivot',
    subjectMotion: 'Make one balanced 20-to-30-degree pivot into a three-quarter pose, then hold with grounded feet.',
    camera: 'Locked eye-level full-body framing.',
  },
  single_step_track: {
    id: 'single_step_track',
    subjectMotion: 'Take one controlled natural step, transfer weight, then settle.',
    camera: 'One slow backward tracking move maintaining full-body framing.',
  },
  fabric_response_locked: {
    id: 'fabric_response_locked',
    subjectMotion: 'Make one small torso turn with subtle realistic fabric response, then hold.',
    camera: 'Locked full-body framing without orbit, pan, or zoom.',
  },
  seated_upper_body: {
    id: 'seated_upper_body',
    subjectMotion: 'Keep lower body fixed; make one slight shoulder/chin turn, then settle.',
    camera: 'One minimal push-in preserving the seated composition.',
  },
};

export const getCompatibleVideoPresetIds = (input: unknown): VideoPresetId[] => {
  const analysis = normalizeVideoAnalysis(input);

  if (analysis.confidence < 0.65) return ['pose_hold_push_in'];
  if (analysis.stance === 'seated' || analysis.framing === 'seated') return ['seated_upper_body'];
  if (
    analysis.stance === 'crossed_legs'
    || analysis.footwear === 'heels'
    || analysis.footwear === 'unknown'
    || analysis.movement_space === 'limited'
  ) {
    return ['pose_hold_push_in', 'subtle_shift_locked'];
  }
  if (analysis.framing !== 'full_body') return ['subtle_shift_locked'];

  const compatible: VideoPresetId[] = ['pose_hold_push_in', 'subtle_shift_locked'];
  if (analysis.stance === 'stable_parallel' && analysis.motion_risk !== 'high') {
    compatible.push('three_quarter_pivot');
  }
  if (
    analysis.stance === 'walking'
    && analysis.movement_space === 'ample'
    && analysis.motion_risk === 'low'
  ) {
    compatible.push('single_step_track');
  }
  if (
    analysis.stance === 'stable_parallel'
    && (analysis.garment_motion === 'flowy' || analysis.garment_motion === 'layered')
  ) {
    compatible.push('fabric_response_locked');
  }

  return compatible;
};

const stableStringHash = (value: string): number => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

export const selectVideoPreset = (analysis: unknown, seed: string): VideoPreset => {
  const compatible = getCompatibleVideoPresetIds(analysis);
  const selectedId = compatible[stableStringHash(String(seed)) % compatible.length];
  return { ...VIDEO_PRESETS[selectedId] };
};

export const buildFashionVideoPrompt = (presetId: VideoPresetId): string => {
  const preset = VIDEO_PRESETS[presetId];

  return [
    'Shot contract: Single continuous 8-second luxury fashion lookbook shot.',
    `Subject motion: ${preset.subjectMotion}`,
    `Camera: ${preset.camera}`,
    'Fidelity: Preserve the exact identity, face, expression, body proportions, hairstyle, skin tone, garment construction, fit, length, colors, patterns, footwear, scene, and lighting from the source image.',
    'Avoid: walking unless explicitly directed, spinning, 360-degree rotation, warped limbs or hands, extra fingers, sliding or floating feet, face morphing, body deformation, garment changes, camera shake, rapid zoom, cuts, shot changes, reframing, cropped head, or cropped feet.',
    'Audio: Completely silent video with no audio. No music, no dialogue, no speech, no sound effects, no ambient sound.',
  ].join('\n\n');
};
