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
  colorValue: 'light' | 'mid' | 'dark';
  /** black, white, grey, beige, brown, navy, denim blue */
  isNeutral: boolean;
  patternScale: 'solid' | 'small' | 'bold';
  statement: boolean;
  coverage: 'low' | 'medium' | 'high';
  activity: Activity;
  effectiveGender: EffectiveGender;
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
