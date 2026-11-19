export type VideoFraming = 'full_body' | 'three_quarter' | 'portrait' | 'seated' | 'unknown';
export type VideoStance = 'stable_parallel' | 'crossed_legs' | 'walking' | 'seated' | 'unknown';
export type VideoFootwear = 'heels' | 'flats' | 'athletic' | 'unknown';
export type GarmentMotion = 'fitted' | 'structured' | 'flowy' | 'layered' | 'unknown';
export type RiskLevel = 'low' | 'medium' | 'high';
export type MovementSpace = 'ample' | 'limited' | 'unknown';
export type VideoPresetId =
  | 'editorial_three_beat'
  | 'crane_down_hero'
  | 'orbit_reveal'
  | 'runway_walk_track'
  | 'fabric_breeze_arc'
  | 'detail_cut_sequence'
  | 'portrait_editorial'
  | 'seated_editorial';

export interface VideoImageAnalysis {
  framing: VideoFraming;
  stance: VideoStance;
  footwear: VideoFootwear;
  garment_motion: GarmentMotion;
  movement_space: MovementSpace;
  hands_risk: RiskLevel;
  motion_risk: RiskLevel;
  confidence: number;
  /** Visible garments and accessories, outermost layer first, as plain descriptions. */
  outfit: string[];
}

export interface VideoPreset {
  id: VideoPresetId;
  /** Timed shot list; each beat names its framing, camera move and subject action. */
  shots: readonly string[];
}

export const VIDEO_DIRECTOR_VERSION = 'fashion-video-v2';

export const SAFE_VIDEO_ANALYSIS: VideoImageAnalysis = {
  framing: 'unknown',
  stance: 'unknown',
  footwear: 'unknown',
  garment_motion: 'unknown',
  movement_space: 'unknown',
  hands_risk: 'high',
  motion_risk: 'high',
  confidence: 0,
  outfit: [],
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

const MAX_OUTFIT_ITEMS = 10;
const MAX_OUTFIT_ITEM_LENGTH = 300;

const normalizeOutfit = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map(item => item.replace(/\s+/g, ' ').trim().slice(0, MAX_OUTFIT_ITEM_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_OUTFIT_ITEMS);
};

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
    outfit: normalizeOutfit(value.outfit),
  };
};

const VIDEO_PRESETS: Record<VideoPresetId, VideoPreset> = {
  // Full-body, confident stance: the signature three-shot fashion film.
  editorial_three_beat: {
    id: 'editorial_three_beat',
    shots: [
      '[0-3s] Wide hero: low-angle dolly-in on the full body; the subject shifts weight and lifts their chin toward the lens.',
      '[3-5s] Cut to a medium detail shot: lateral tracking slide across the outfit, highlighting fabric texture, fit and accessories; the subject adjusts a sleeve, lapel or bag strap.',
      '[5-8s] Cut to a close three-quarter shot: slow arc around the subject as they turn their head and look back over the shoulder into the lens, then hold.',
    ],
  },
  // Subject stays planted; the energy comes from the camera. Heel-safe.
  crane_down_hero: {
    id: 'crane_down_hero',
    shots: [
      '[0-3s] Starting on the opening frame, the camera cranes up into a high angle looking down over the outfit.',
      '[3-5s] The camera cranes back down to eye level for a full-body hero frame as the subject changes pose with a confident hand-on-hip or pocket gesture.',
      '[5-8s] Cut to a medium close-up: slow push-in as the subject gives a direct, assured look into the lens.',
    ],
  },
  orbit_reveal: {
    id: 'orbit_reveal',
    shots: [
      '[0-4s] Full body: the camera orbits about 90 degrees around the subject while they turn their shoulders to follow it, revealing the side silhouette of the outfit.',
      '[4-6s] Cut to a close detail: rack focus from a texture or accessory detail to the subject\'s face.',
      '[6-8s] Cut back to a full-body frame: the subject settles into a final editorial pose; slow push-in.',
    ],
  },
  runway_walk_track: {
    id: 'runway_walk_track',
    shots: [
      '[0-4s] Front tracking shot: the subject walks toward the camera with a confident runway stride while the low camera tracks backward.',
      '[4-6s] Cut to a side-profile tracking shot at hip height following the walk, showing how the garment moves.',
      '[6-8s] Cut to a front medium shot: the subject stops, plants their feet and holds a pose looking into the lens.',
    ],
  },
  fabric_breeze_arc: {
    id: 'fabric_breeze_arc',
    shots: [
      '[0-3s] Full body: a gentle breeze moves the fabric naturally while the camera arcs slowly around the subject.',
      '[3-5s] Cut to a low-angle medium shot of the fabric in motion; the subject turns their torso gently.',
      '[5-8s] Cut to a three-quarter portrait: slow push-in as the subject turns their face toward the light.',
    ],
  },
  // Safest dynamic option: three framings, minimal body motion.
  detail_cut_sequence: {
    id: 'detail_cut_sequence',
    shots: [
      '[0-3s] Full-body frame: slow push-in while the subject makes a subtle weight shift.',
      '[3-5s] Cut to a close detail shot: a slow slide across fabric texture, stitching and accessories.',
      '[5-8s] Cut to a medium portrait: the subject turns their head slightly and meets the lens; the camera eases in.',
    ],
  },
  portrait_editorial: {
    id: 'portrait_editorial',
    shots: [
      '[0-3s] Medium frame: a slow handheld-feel push-in as the subject lifts their gaze to the lens.',
      '[3-5s] Cut to a close detail of the neckline, collar or accessories with a rack focus.',
      '[5-8s] Cut to a profile shot: the camera arcs slightly as the subject turns back toward the lens.',
    ],
  },
  seated_editorial: {
    id: 'seated_editorial',
    shots: [
      '[0-3s] Seated wide: a slow lateral slide across the composition; the subject keeps their seated pose and shifts their shoulders.',
      '[3-5s] Cut to a close-up of the hands, shoes or accessories with a gentle rack focus.',
      '[5-8s] Cut to a medium portrait: slow push-in as the subject turns their chin and looks into the lens.',
    ],
  },
};

export const getCompatibleVideoPresetIds = (input: unknown): VideoPresetId[] => {
  const analysis = normalizeVideoAnalysis(input);

  // Uncertain images still get cuts and camera motion, but almost no body motion.
  if (analysis.confidence < 0.65) return ['detail_cut_sequence'];
  if (analysis.stance === 'seated' || analysis.framing === 'seated') return ['seated_editorial'];
  if (analysis.framing !== 'full_body') return ['portrait_editorial', 'detail_cut_sequence'];
  if (
    analysis.stance === 'crossed_legs'
    || analysis.footwear === 'heels'
    || analysis.footwear === 'unknown'
    || analysis.movement_space === 'limited'
  ) {
    // Feet stay planted; the camera carries the energy.
    return ['detail_cut_sequence', 'crane_down_hero'];
  }

  const compatible: VideoPresetId[] = ['editorial_three_beat', 'crane_down_hero'];
  if (analysis.motion_risk !== 'high') compatible.push('orbit_reveal');
  if (
    analysis.stance === 'walking'
    && analysis.movement_space === 'ample'
    && analysis.motion_risk !== 'high'
  ) {
    compatible.push('runway_walk_track');
  }
  if (
    analysis.stance !== 'walking'
    && (analysis.garment_motion === 'flowy' || analysis.garment_motion === 'layered')
  ) {
    compatible.push('fabric_breeze_arc');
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

const isVideoPresetId = (value: unknown): value is VideoPresetId =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(VIDEO_PRESETS, value);

/**
 * Picks a compatible preset. `avoidPresetId` is the style of the previous video
 * for this look, so a regeneration shows a different style whenever more than
 * one style is safe for the image.
 */
export const selectVideoPreset = (
  analysis: unknown,
  seed: string,
  avoidPresetId?: unknown,
): VideoPreset => {
  const compatible = getCompatibleVideoPresetIds(analysis);
  const fresh = isVideoPresetId(avoidPresetId)
    ? compatible.filter(id => id !== avoidPresetId)
    : compatible;
  const pool = fresh.length ? fresh : compatible;
  const selectedId = pool[stableStringHash(String(seed)) % pool.length];
  const preset = VIDEO_PRESETS[selectedId];
  return { id: preset.id, shots: [...preset.shots] };
};

export const buildFashionVideoPrompt = (
  presetId: VideoPresetId,
  outfit: readonly string[] = [],
): string => {
  const preset = VIDEO_PRESETS[presetId];
  // Close-ups re-render garments the wide source frame only partly shows (an
  // inner layer, a hem), so name every piece exactly; otherwise Omni guesses.
  const items = normalizeOutfit([...outfit]);
  const outfitBlock = items.length
    ? `Outfit, identical in every shot including close-ups (outermost layer first):\n${items.map(item => `- ${item}`).join('\n')}`
    : null;

  // Omni guidance: give the image an explicit role, describe motion rather than
  // re-describing the photo, use [start-end s] timecodes for shots, and phrase
  // negatives as plain "Do not" instructions (there is no negative-prompt field).
  return [
    'Use this image as the first frame. It shows the person and the outfit for every shot.',
    outfitBlock,
    'An 8-second luxury fashion campaign film made of three shots with clean cuts:',
    preset.shots.join('\n'),
    'Look: editorial campaign film, shallow depth of field, subtle film grain, smooth stabilized camera moves.',
    'Keep the person\'s face, body, hairstyle and skin tone identical in every shot, and keep every garment, colour, pattern, accessory and the footwear exactly as in the image. Keep the exact backdrop and lighting from the image in every shot, including close-ups.',
    'Do not change the backdrop or add walls, windows, shadows, props or scenery. Do not morph the face, change the outfit, add, remove or recolour any layer, add people, add on-screen text or logos, spin the subject, distort hands or limbs, or let feet slide or float.',
    'Silent video: no music, no dialogue, no sound effects, no ambient sound.',
  ].filter(Boolean).join('\n\n');
};
