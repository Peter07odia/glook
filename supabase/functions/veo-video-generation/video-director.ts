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
  garmentMotion: GarmentMotion;
  motionRisk: RiskLevel;
  movementSpace: MovementSpace;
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
  garmentMotion: 'unknown',
  motionRisk: 'high',
  movementSpace: 'unknown',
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
    garmentMotion: isAllowed(value.garmentMotion, GARMENT_MOTIONS)
      ? value.garmentMotion
      : SAFE_VIDEO_ANALYSIS.garmentMotion,
    motionRisk: isAllowed(value.motionRisk, RISK_LEVELS) ? value.motionRisk : SAFE_VIDEO_ANALYSIS.motionRisk,
    movementSpace: isAllowed(value.movementSpace, MOVEMENT_SPACES)
      ? value.movementSpace
      : SAFE_VIDEO_ANALYSIS.movementSpace,
    confidence: clampConfidence(value.confidence),
  };
};

const VIDEO_PRESETS: Record<VideoPresetId, VideoPreset> = {
  pose_hold_push_in: {
    id: 'pose_hold_push_in',
    subjectMotion: 'Preserve the stance. Use only a subtle weight and shoulder shift, one natural blink, a small chin turn, then settle.',
    camera: 'Keep a stable eye-level full-body view with an extremely slow push-in, keeping the head and feet visible throughout.',
  },
  subtle_shift_locked: {
    id: 'subtle_shift_locked',
    subjectMotion: 'Use a restrained weight shift while the shoulders and free hand settle naturally.',
    camera: 'Lock the camera to the source framing for the entire shot.',
  },
  three_quarter_pivot: {
    id: 'three_quarter_pivot',
    subjectMotion: 'Perform one balanced 20-30 degree pivot with both feet grounded, then settle.',
    camera: 'Keep a locked, eye-level full-body view with the head and feet visible.',
  },
  single_step_track: {
    id: 'single_step_track',
    subjectMotion: 'Take one controlled step, then settle into a stable pose.',
    camera: 'Use one slow backward track that maintains the full body, including head and feet, in frame.',
  },
  fabric_response_locked: {
    id: 'fabric_response_locked',
    subjectMotion: 'Make one small torso turn that creates subtle, realistic fabric response, then settle.',
    camera: 'Keep a locked full-body camera with no orbit, pan, or zoom.',
  },
  seated_upper_body: {
    id: 'seated_upper_body',
    subjectMotion: 'Keep the lower body fixed and make only a slight shoulder and chin turn, then settle.',
    camera: 'Use a minimal push-in that preserves the complete seated frame.',
  },
};

export const getCompatibleVideoPresetIds = (input: unknown): VideoPresetId[] => {
  const analysis = normalizeVideoAnalysis(input);

  if (analysis.confidence < 0.65) return ['pose_hold_push_in'];
  if (analysis.stance === 'seated' || analysis.framing === 'seated') return ['seated_upper_body'];
  if (
    analysis.stance === 'crossed_legs'
    || analysis.footwear === 'heels'
    || analysis.movementSpace === 'limited'
  ) {
    return ['pose_hold_push_in', 'subtle_shift_locked'];
  }
  if (analysis.framing !== 'full_body') return ['subtle_shift_locked'];

  const compatible: VideoPresetId[] = ['pose_hold_push_in', 'subtle_shift_locked'];
  if (analysis.stance === 'stable_parallel' && analysis.motionRisk !== 'high') {
    compatible.push('three_quarter_pivot');
  }
  if (
    analysis.stance === 'walking'
    && analysis.movementSpace === 'ample'
    && analysis.motionRisk === 'low'
  ) {
    compatible.push('single_step_track');
  }
  if (analysis.garmentMotion === 'flowy' || analysis.garmentMotion === 'layered') {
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
  return VIDEO_PRESETS[selectedId];
};

export const buildFashionVideoPrompt = (presetId: VideoPresetId): string => {
  const preset = VIDEO_PRESETS[presetId];

  return [
    'Single continuous 8-second luxury fashion lookbook shot.',
    `Subject motion: ${preset.subjectMotion}`,
    `Camera: ${preset.camera}`,
    'Fidelity: Preserve the exact identity, face, expression, body proportions, hairstyle, skin tone, garment construction, fit, length, colors, patterns, footwear, source scene and lighting. Never replace or redesign the source scene or lighting.',
    'Avoid: Walking unless the subject motion explicitly directs the controlled step; spinning or full-circle rotation; warped limbs or hands; extra fingers; sliding or floating feet; face or body deformation; garment changes; camera shake; rapid zoom; cuts, shot changes, reframing, or a cropped head or feet.',
  ].join('\n\n');
};
