import { FashionSuggestion } from '../../services/fashionSuggestionsService';
import { SearchResult } from '../../services/search';
import { VisionAnalysisResult } from '../../types/vision';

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
}

export type SearchIntent = 'direct_search' | 'inspiration';
