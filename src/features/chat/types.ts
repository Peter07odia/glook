import { FashionSuggestion } from '../../services/fashionSuggestionsService';
import { SearchResult } from '../../services/search';
import { VisionAnalysisResult } from '../../types/vision';
import { PlannedOutfit } from '../planner/types';

export interface WeeklyPlanData {
  outfits: Record<string, PlannedOutfit>;   // dateKey -> enriched outfit
  savedDays: Record<string, boolean>;       // dateKey -> saved flag
}

export interface ChatMessage {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  isError?: boolean;
  isGreeting?: boolean;
  isSearching?: boolean;
  isExpanded?: boolean;
  searchResults?: SearchResult[];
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
  fashionSuggestions?: FashionSuggestion[];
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
}

export type SearchIntent = 'direct_search' | 'inspiration';
export type ExpectedResponseKind = 'regular' | 'outfit' | 'weekly_plan' | 'search';
