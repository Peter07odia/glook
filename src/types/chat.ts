export type OutfitCategory = 'primary' | 'layer' | 'bottom' | 'shoe' | 'bag' | 'accessory';

export type OutfitItemStatus = 'pending' | 'collecting' | 'suggested' | 'accepted' | 'skipped';

export interface OutfitItemPlan {
  category: OutfitCategory;
  status: OutfitItemStatus;
  query?: string;
  itemId?: string;
  title?: string;
  brand?: string;
  price?: string;
  imageUrl?: string;
  notes?: string;
  updatedAt?: string;
}

export type OutfitPlan = Record<OutfitCategory, OutfitItemPlan>;

export interface ChatIntent {
  occasion?: string;
  mainItem?: string;
  secondaryItems: string[];
  palette: string[];
  styleVibes: string[];
  fitNotes: string[];
  brandPreferences: string[];
  budget?: string;
  contextKeywords: string[];
  confirmed: boolean;
  needsClarification: boolean;
  lastActor?: 'user' | 'assistant';
  lastUtterance?: string;
  lastUpdatedAt: number;
}

export interface ChatIntentDefaults {
  budget?: string;
  styles?: string[];
  brands?: string[];
  colors?: string[];
}
