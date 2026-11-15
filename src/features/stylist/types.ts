import type { WardrobeCategory } from '../planner/types';

export type Level = 1 | 2 | 3 | 4 | 5;

export type ColorFamily =
  | 'black'
  | 'white'
  | 'grey'
  | 'beige'
  | 'brown'
  | 'blue'
  | 'green'
  | 'red'
  | 'pink'
  | 'yellow'
  | 'orange'
  | 'purple'
  | 'metallic';

export type EffectiveGender = 'male' | 'female' | 'unisex' | 'unknown';

export type Activity = 'everyday' | 'athletic' | 'swim' | 'lounge' | 'sleep';

export type Silhouette = 'fitted' | 'regular' | 'relaxed' | 'oversized';
export type GarmentLength = 'cropped' | 'regular' | 'long';
export type Texture =
  | 'knit'
  | 'denim'
  | 'leather'
  | 'suede'
  | 'silk_satin'
  | 'cotton'
  | 'wool_tailored'
  | 'sheer_lace'
  | 'technical'
  | 'sequin_embellished'
  | 'fur_shearling'
  | 'other';
export type VisualWeight = 'light' | 'medium' | 'heavy';
export type Metal = 'gold' | 'silver' | 'mixed' | 'none';
export type StyleRole = 'base' | 'statement' | 'layer';
/** The mood a piece reads as, judged from its photo. */
export type Aesthetic = 'classic' | 'minimal' | 'edgy' | 'sporty' | 'romantic' | 'glam' | 'boho' | 'street' | 'preppy';
/** Garments an outfit set already includes (a suit: outerwear and bottom). */
export type SetPart = 'top' | 'bottom' | 'outerwear' | 'dress';

export interface StylistAttributes {
  /** 1 athletic/lounge, 2 casual, 3 smart casual, 4 business, 5 formal/evening */
  formality: Level;
  /**
   * Highest formality a versatile item suits (jeans worn casual to evening).
   * Absent means `formality`; never below `formality`.
   */
  formalityMax?: Level;
  /** 1 hot weather only ... 5 deep winter */
  warmth: Level;
  colorFamily: ColorFamily;
  /** False only when colorFamily is a default (no colour given and none in the name). */
  colorKnown?: boolean;
  colorValue: 'light' | 'mid' | 'dark';
  /** black, white, grey, beige, brown, navy, denim blue */
  isNeutral: boolean;
  patternScale: 'solid' | 'small' | 'bold';
  statement: boolean;
  coverage: 'low' | 'medium' | 'high';
  activity: Activity;
  effectiveGender: EffectiveGender;
  /**
   * Style facts for whole-outfit judgement. Optional so older records and
   * hand-built attributes stay valid; resolution always fills them.
   */
  silhouette?: Silhouette;
  length?: GarmentLength;
  texture?: Texture;
  /** How heavy a piece looks; mainly footwear and bags. */
  visualWeight?: VisualWeight;
  /** Hardware or metallic finish family. */
  metal?: Metal;
  /** Part the piece plays in a look. */
  role?: StyleRole;
  /** Mood read from the photo (stylist version 3). Absent on older tags. */
  aesthetic?: Aesthetic;
  /** True for an all-over logo or monogram; resolution then makes patternScale bold. */
  hasLogoPrint?: boolean;
  /** Outfit sets only: the garments the set already includes. */
  setContents?: SetPart[];
  source: 'override' | 'model' | 'heuristic';
}

export interface DayRequirement {
  /** YYYY-MM-DD */
  date: string;
  /** Inclusive band */
  formality: [Level, Level];
  warmth: [Level, Level];
  outerwearRequired: boolean;
  /** Only 'everyday' | 'athletic' | 'swim' are produced for days. */
  activity: Activity;
  modest: boolean;
  comfortFirst: boolean;
  /** Event desired look, free text. */
  look?: string;
  /** Day is not planned. */
  skip?: 'uniform';
  /** Human summary, e.g. "Interview, 41°F" */
  label: string;
}

export type HardRuleCode =
  | 'composition'
  | 'gender'
  | 'formality_band'
  | 'formality_spread'
  | 'warmth_band'
  | 'outerwear_required'
  | 'activity'
  | 'modesty'
  | 'rotation'
  | 'ownership';

export interface Violation {
  code: HardRuleCode;
  date: string;
  itemId?: string;
  detail: string;
}

export interface StylistItem {
  id: string;
  name: string;
  category: WardrobeCategory;
  attrs: StylistAttributes;
}
