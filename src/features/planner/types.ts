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

export interface PlannedDay {
  date: string; // YYYY-MM-DD
  slots: Partial<Record<PlannerSlotKey, PlannerSlotItem>>;
  note?: string;
}

export type PlannerDayStatus = 'empty' | 'partial' | 'ready';

export interface PlannerDaySummary {
  date: string;
  status: PlannerDayStatus;
  filledSlots: number;
}
