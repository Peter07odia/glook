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
}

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
  /** Competing-color warning (e.g. "red + mustard") — set by outfitValidator */
  clashWarning?: string;
  /** Over-filled slots (e.g. ['2 bags']) — set by outfitValidator */
  duplicateSlots?: string[];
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
