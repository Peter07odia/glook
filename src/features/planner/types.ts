export type WardrobeCategory =
  | 'tops'
  | 'bottoms'
  | 'outfit_set'
  | 'outerwear'
  | 'dresses'
  | 'footwear'
  | 'accessories';

export interface FrozenStyleMetadata {
  primaryColor?: string;
  secondaryColor?: string;
  materials?: string[];
  patterns?: string[];
  occasions?: string[];
  seasons?: string[];
  styles?: string[];
  fitType?: string;
}

export interface DailyWeatherSnapshot {
  date: string;
  condition: string;
  tempHighF: number;
  tempLowF: number;
  tempHighC: number;
  tempLowC: number;
  chanceOfRain: number;
  iconUrl?: string;
  symbolName: string;
  fetchedAt: number;
}

/** Individual item within a planned outfit */
export interface OutfitItem {
  id: string;
  name: string;
  image?: string;
  brand?: string;
  price?: number;
  source: 'wardrobe' | 'suggestion';
  /** Original URL for suggested items (for purchasing) */
  url?: string;
  /** id of the matched wardrobe item when source === 'wardrobe' — set by enrichOutfitItems */
  wardrobeItemId?: string;
  /** Vision-backed category for current records; inferred only while normalizing legacy snapshots. */
  category?: WardrobeCategory;
  /** Suggestions become eligible for try-on only after the user explicitly accepts them. */
  acceptedSuggestion?: boolean;
  /** Distinguishes owned wardrobe records from outfit-only accepted suggestions. */
  ownershipSource?: 'owned' | 'accepted_suggestion';
  /** Minimal immutable metadata used for display, rules, and snapshot validation. */
  styleMetadata?: FrozenStyleMetadata;
}

export type WornStatus = 'worn' | 'changed' | 'skipped';

/** A complete planned outfit for a date */
export interface PlannedOutfit {
  /** Display name e.g. "Urban Ease", "Casual Grey Denim" */
  name: string;
  /** All items in this outfit */
  items: OutfitItem[];
  /** Sum of item prices (if available) */
  totalPrice?: number;
  /** Weather note for this day e.g. "72°F Sunny" */
  weatherNote?: string;
  /** Exact-date WeatherAPI forecast stored for widget rendering. */
  weather?: DailyWeatherSnapshot;
  /** When this outfit was planned */
  createdAt: number;
  /** Styling rationale explaining why this outfit works */
  rationale?: string;
  /** Occasion tags for this day (e.g. "work", "dinner") */
  occasions?: string[];
  /** Transition items for multi-occasion days (e.g. swap blazer for cardigan) */
  transitionItems?: OutfitItem[];
  /** Slots the outfit is missing (e.g. ['shoes']) — set by outfitValidator */
  missingSlots?: string[];
  /**
   * A layer offered, not worn: on a day that needs no outerwear the planner
   * suggests its best owned layer here ("Add" moves it into items).
   */
  optionalLayer?: OutfitItem;
  /** Competing-color warning (e.g. "red + mustard") — set by outfitValidator */
  clashWarning?: string;
  /** Over-filled slots (e.g. ['2 bags']) — set by outfitValidator */
  duplicateSlots?: string[];
  /** Whether this approved outfit should generate the daily iOS widget try-on */
  widgetTryOnEnabled?: boolean;
  /** Whether the user wore this outfit; set from the planner's "Did you wear this?" prompt. */
  wornStatus?: WornStatus;
}

/** A day in the planner calendar */
export interface PlannedDay {
  date: string; // YYYY-MM-DD
  outfit?: PlannedOutfit;
  note?: string;
}

export type PlannerDayStatus = 'empty' | 'planned';

export interface PlannerDaySummary {
  date: string;
  status: PlannerDayStatus;
  /** Number of items in the outfit */
  itemCount: number;
}

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type WeeklyDressCode =
  | 'casual'
  | 'smart-casual'
  | 'business-casual'
  | 'business-professional'
  | 'formal'
  | 'uniform'
  | 'surprise-me';

export type WeeklyEventType =
  | 'meeting'
  | 'presentation'
  | 'interview'
  | 'dinner'
  | 'date-night'
  | 'wedding-party'
  | 'worship'
  | 'errands';

export type WeeklyTravelType =
  | 'business-trip'
  | 'flight-day'
  | 'road-trip'
  | 'beach'
  | 'city-break'
  | 'outdoors';

export type WeeklySpecialPreference =
  | 'comfort-first'
  | 'modest'
  | 'minimal'
  | 'statement-looks'
  | 'surprise-me';

export interface WeeklyPlanningContext {
  workdays?: WeekdayKey[];
  noWork?: boolean;
  dressCode?: WeeklyDressCode;
  events: Array<{ type: WeeklyEventType; days: WeekdayKey[]; lookPreference?: string }>;
  travel: Array<{ type: WeeklyTravelType; days: WeekdayKey[] }>;
  special: WeeklySpecialPreference[];
  surpriseMe?: boolean;
  /** A single day planned from chat: the vibe the user picked (formality band and desired look). */
  dayStyle?: { formality?: [number, number]; look?: string };
}

export interface WardrobePlanningItem {
  wardrobeItemId: string;
  name: string;
  category: WardrobeCategory;
  image?: string;
  flatLayImage?: string;
  brand?: string;
  ownershipSource: 'owned';
  styleMetadata?: FrozenStyleMetadata;
}

export interface WeeklyPlanDraftDay {
  date: string;
  outfit: PlannedOutfit;
}

export interface WeeklyPlanDraft {
  guideVersion: string;
  days: WeeklyPlanDraftDay[];
}

export interface VisionReviewResult {
  accepted: boolean;
  score: number;
  issues: string[];
  rationale?: string;
}

export interface OutfitCandidateVisionInput {
  id: string;
  name: string;
  image?: string;
  category?: WardrobeCategory;
}

export interface OutfitCandidateVisionScore {
  id: string;
  accepted: boolean;
  score: number;
  issues: string[];
  rationale?: string;
}

export interface OutfitCandidateVisionRanking {
  available: boolean;
  rankings: OutfitCandidateVisionScore[];
}

// ─── Legacy slot types (kept for backwards compatibility during migration) ───

export type PlannerSlotKey =
  | 'top'
  | 'bottom'
  | 'outerwear'
  | 'dress'
  | 'shoes'
  | 'bag'
  | 'accessories'
  | 'wildcard';

export const PLANNER_SLOT_ORDER: PlannerSlotKey[] = [
  'top',
  'bottom',
  'outerwear',
  'dress',
  'shoes',
  'bag',
  'accessories',
  'wildcard'
];

export interface PlannerSlotItem {
  id: string;
  name: string;
  image?: string;
  source: 'wardrobe' | 'suggestion' | 'placeholder';
  notes?: string;
}
