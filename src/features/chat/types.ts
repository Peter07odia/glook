import { FashionSuggestion } from '../../services/fashionSuggestionsService';
import { SearchResult } from '../../services/search';
import { VisionAnalysisResult } from '../../types/vision';
import { PlannedOutfit, WeeklyPlanningContext } from '../planner/types';
import type { AdviceAnswer } from './adviceAnswerParser';
import type { DayContextSession } from './dayPlanningContext';
import type { WeekWindowSession } from './weekWindow';
import type { WeeklyContextSession } from './weeklyPlanningContext';
import type { StylingJourney } from './journeys/model';

/** Shopping detail slots Gem can clarify, in priority order. */
export type ShoppingSlotId = 'fit' | 'occasion' | 'color' | 'budget';

export type ClarificationChipAction = 'select_slot' | 'confirm_yes' | 'confirm_no';

/** Structured chip rendered under a clarification message. Taps never round-trip through Gemini. */
export interface ClarificationChip {
  label: string;
  action: ClarificationChipAction;
  slot?: ShoppingSlotId;
  value?: string;
}

/** App-controlled slot-filling state for a pending shopping clarification. */
export interface ShoppingClarificationState {
  baseItem: string;
  originalQuery: string;
  selectedSlots: Partial<Record<ShoppingSlotId, string>>;
  askedSlots: ShoppingSlotId[];
  pendingSlot: ShoppingSlotId | null;
  awaitingDoneConfirmation: boolean;
}

export interface WeeklyPlanData {
  outfits: Record<string, PlannedOutfit>;   // dateKey -> enriched outfit
  savedDays: Record<string, boolean>;       // dateKey -> saved flag
  /** Context the plan was made with; enables "Try another look". Absent on older messages. */
  planningContext?: WeeklyPlanningContext;
  /** Saved looks of days now showing an unsaved "Try another look" draft, for "Keep saved look". */
  savedOutfits?: Record<string, PlannedOutfit>;
}

export interface ChatMessage {
  /** Versioned snapshot; the newest snapshot resumes guided styling after reopening chat. */
  stylingJourney?: StylingJourney;
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  isError?: boolean;
  isGreeting?: boolean;
  isSearching?: boolean;
  isExpanded?: boolean;
  searchResults?: SearchResult[];
  groupedSearchResults?: Array<{
    query: string;
    results: SearchResult[];
  }>;
  awaitingSearchClarification?: boolean;
  /** Structured chips for the chip-driven shopping clarification flow. */
  clarificationChips?: ClarificationChip[];
  /** Session-only, app-controlled weekly planning questions. */
  weeklyContextSession?: WeeklyContextSession;
  /** Session-only question for one calendar day ("Plan this day"): what the day is for. */
  dayContextSession?: DayContextSession;
  /** Session-only "which days?" step of a week plan when some days are already planned. */
  weekWindowSession?: WeekWindowSession;
  /** The week a weekly intake plans: its 7 days and the ones chosen (a saved day chosen is replanned). */
  weekPlan?: { dates: string[]; selected: string[] };
  /** Marks a search placeholder that should render skeleton cards while loading. */
  showsSearchSkeleton?: boolean;
  resultPresentation?: 'inline_list' | 'visual_grid';
  visibleSearchResultCount?: number;
  searchFeedback?: 'like' | 'dislike';
  awaitingComplementaryResponse?: boolean;
  complementarySuggestionsVisible?: boolean;
  feedbackAcknowledgement?: string;
  nextStartIndex?: number;
  productReference?: {
    id?: string;
    name?: string;
    brand?: string;
    image?: string;
    price?: number;
    currency?: string;
    source?: string;
    url?: string;
  };
  quickPrompts?: string[];
  styleSuggestions?: Array<{
    title: string;
    items: string[];
  }>;
  styleSuggestionResults?: Record<string, {
    groupedResults: Array<{
      query: string;
      results: SearchResult[];
    }>;
  }>;
  styleSuggestionSearches?: Record<string, boolean>;
  styleSuggestionSwapResults?: Record<string, {
    itemIndex: number;
    itemName: string;
    query: string;
    isSearching: boolean;
    results: SearchResult[];
  }>;
  fashionSuggestions?: FashionSuggestion[];
  adviceAnswer?: AdviceAnswer;
  stylingTips?: string[];
  recommendations?: any[];
  searchTerms?: string[];
  originalText?: string;
  hasSearchOffer?: boolean;
  showSearchFeedback?: boolean;
  searchFeedbackGiven?: boolean;
  currentSearchTerm?: string;
  imageAttachment?: {
    url: string;
    /** Local device URI of the attached photo, retained for in-session reverse image search. */
    uri?: string;
    visionAnalysis?: VisionAnalysisResult;
  };
  visionAnalysis?: VisionAnalysisResult;
  complementarySuggestions?: FashionSuggestion[];
  /** Set when Emma's response is a parseable weekly plan */
  isWeeklyPlan?: boolean;
  /** Whether the plan has already been saved to the planner */
  planSaved?: boolean;
  /** Structured per-day outfit data with enrichment and save state */
  weeklyPlanData?: WeeklyPlanData;
  /** Single outfit suggestion (non-weekly-plan) with enriched items */
  outfitData?: PlannedOutfit;
  /** Whether the single outfit has been saved to planner */
  outfitSaved?: boolean;
  /** Expected loading/rendering shape for the assistant response */
  expectedResponseKind?: ExpectedResponseKind;
  /** Model-visible description of the cards this message showed (Gem agent). */
  modelContext?: string;
}

export type SearchIntent = 'direct_search' | 'inspiration';
export type ExpectedResponseKind = 'regular' | 'outfit' | 'weekly_plan' | 'search';
