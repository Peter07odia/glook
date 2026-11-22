import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Dimensions,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  Calendar,
  Search as SearchIcon,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
  Check,
  Pencil,
  Briefcase,
  PartyPopper,
  Heart,
  Plane,
  GlassWater,
  GraduationCap,
  Dumbbell,
  Sun,
  Newspaper,
  Square
} from 'lucide-react-native';

import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';

import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../constants/colors';
import { useChatIntent } from '../../hooks/useChatIntent';
import { aiStylistService } from '../../services/aiStylistService';
import { searchItemToWardrobeService, type SavedWardrobeItem } from '../../services/searchItemToWardrobeService';
import { trendingItemsService } from '../../services/trendingItemsService';
import { googleCustomSearchService, SearchResult, SearchResponse } from '../../services/search';
import { withProductPhotos } from '../../lib/productImages';
import ProductPreviewModal from '../../components/ui/ProductPreviewModal';
import VisualResultCard from '../../components/ui/VisualResultCard';
import { visionAnalysisService } from '../../services/visionAnalysisService';
import { reverseImageSearchService } from '../../services/reverseImageSearchService';
import { FashionSuggestion } from '../../services/fashionSuggestionsService';
import { VisionAnalysisResult, OutfitAnalysis } from '../../types/vision';
import { useUserStore } from '../../lib/store/userStore';
import { usePlannerStore, plannerDateUtils } from '../../lib/store/plannerStore';
import { resolveWidgetTryOnForSave } from '../../services/dailyFitIntro';
import { chatSessionService, ChatSessionMessage } from '../../services/chatSessionService';
import { RootStackParamList, RootTabParamList } from '../../types/navigation';

import { ChatMessage, ClarificationChip, ShoppingClarificationState } from './types';
import type { ExpectedResponseKind } from './types';
import type { WeeklyStage } from './loadingCopy';
import { createWaitingTicker, dayWaitingLine, weeklyWaitingLines } from './weeklyWaitingCopy';
import {
  applyDayContextText,
  createDayContextSession,
  dayLabel,
  dayPlanPreferenceText,
  getDayContextView,
  occasionWords,
  selectDayContextPill,
  withProposal,
  type DayContextSession,
} from './dayPlanningContext';
import { planAgreedDay, proposeDayDirection } from './dayDirection';
import {
  createWeekWindowSession,
  describeWeekWindow,
  findWeekWindow,
  getWeekWindowView,
  selectWeekWindowPill,
} from './weekWindow';
import { CORE_CATEGORIES, toEngineItems } from '../stylist/engine/engineItem';
import { nounOf } from '../stylist/engine/styleRules';
import { buildPlanThisDayInput } from '../planner/planThisDay';
import GemStatusIndicator from './components/GemStatusIndicator';
import SkeletonOutfitCard from './components/SkeletonOutfitCard';
import {
  CHAT_OCCASIONS,
  OCCASION_DETAIL_QUESTIONS,
  applyClarificationChip,
  applyTypedClarificationReply,
  classifyExpectedResponseKind,
  getChatFailureMessage,
  resolveShoppingSearchIntent,
  startShoppingClarification,
  type ClarificationStep
} from './utils';
import { buildIntentSummary } from './intentSummary';
import { stripItemTags, hasItemChips, extractAllChips } from './itemChipParser';
import { buildOutfitTryOnParams, buildTryOnParams } from './tryOnNavigation';
import { sanitizeStreamingText } from './streamingText';
import { fromSessionMessage, toSessionMessage } from './sessionMessageMapping';
import { GeminiService } from '../../services/ai/base/GeminiService';
import { useGemAgentTurn } from './agent/useGemAgentTurn';
import { createGemAgentServices } from './agent/agentServices';
import {
  agentFooterState,
  hasSuggestionItems,
  isEmptyAgentMessage,
  shouldUseGemAgent,
} from './agent/screenBridge';
import { buildOwnershipDirective } from './fashionContextDirective';
import { buildStyleDnaContext } from './styleContext';
import { isVagueStylingMessage, isAgreement, nextFunnelPrompt } from './vagueOpenerFunnel';
import { shouldTruncateMessage, truncateMessage } from './messageTruncation';
import { buildStyleSuggestionSearchQueries } from './styleSuggestionSearch';
import { isWeeklyPlanResponse, parseWeeklyPlan, computePlanStartDate } from './weeklyPlanParser';
import { enrichOutfitItems, buildOutfitFromChips, enrichSuggestionItemsFromWeb, enrichWeeklyPlanSuggestions, mergeEnrichedOutfits } from './enrichPlanItems';
import { validateOutfit } from './outfitValidator';
import { addOptionalLayer } from '../planner/optionalLayer';
import RichMessageText from './RichMessageText';
import { buildAdviceSearchPayload, parseAdviceAnswer } from './adviceAnswerParser';
import type { AdviceCard } from './adviceAnswerParser';
import SkeletonResultCard from './components/SkeletonResultCard';
import AdviceAnswerCards from './components/AdviceAnswerCards';
import WeeklyPlanCollages from './components/WeeklyPlanCollages';
import { OutfitCollage } from '../planner/components/OutfitCollage';
import type { OutfitItem, PlannedOutfit } from '../planner/types';
import OutfitEditModal from './components/OutfitEditModal';
import FashionEditorial from './components/FashionEditorial';
import SaveDateSheet from './components/SaveDateSheet';
import { ItemChip } from './itemChipParser';
import PlannerSheet from '../planner/PlannerSheet';
import FeatureTip from '../../components/tutorial/FeatureTip';
import { weatherService } from '../../services/weatherService';
import { wardrobeContextService } from '../../services/wardrobeContextService';
import { gemMemoryService } from '../../services/gemMemoryService';
import { signatureStyleService } from '../../services/signatureStyleService';
import { catalogBrowseService } from '../../services/catalogBrowseService';
import { signatureStyleContext } from './journeys/model';
import { useStylingJourney } from './journeys/useStylingJourney';
import JourneyCard from './journeys/JourneyCard';
import { savedItemsService } from '../../services/savedItemsService';
import { useFeedbackStore } from '../../lib/store/feedbackStore';
import { haptics } from '../../lib/haptics';
import { plannedOutfitService } from '../../services/plannedOutfitService';
import { structuredWeeklyPlannerService } from '../../services/structuredWeeklyPlannerService';
import { buildRegenerateInput } from '../stylist/buildRegenerateInput';
import { buildDayRequirement } from '../stylist/dayRequirements';
import { filterWardrobeForProfile, loadPlannerBase } from '../stylist/loadPlannerBase';
import {
  countUnplannedDays,
  NO_OTHER_LOOK_RATIONALE,
  plannableOutfits,
} from '../stylist/engine/planWeek';
import { keepSavedLook, markDaySaved, replaceDayWithDraft, saveAllDates } from './weeklyPlanDrafts';
import { withoutWearAnswer } from '../planner/wearPrompt';
import { buildDailyWeatherSnapshot } from '../../services/widgetWeather';
import { AppSpinner } from '../../components/ui/FashionLoader';
import {
  applyWeeklyContextText,
  createWeeklyContextSession,
  getWeeklyContextSelections,
  getWeeklyContextView,
  removeWeeklyContextSelection,
  selectWeeklyContextPill,
  type WeeklyContextSelection,
} from './weeklyPlanningContext';
import {
  augmentSearchQuery,
  buildAiUserPreferences,
  buildPersonalizationProfile,
} from '../../lib/personalization';

// Gem chat runs on tool calling (Phase 4) for every signed-in user; there is no switch back.
const GEM_AGENT_V2_ENABLED = true;
const INITIAL_VISIBLE_RESULTS = 6;
const RESULTS_INCREMENT = 6;
// SerpAPI returns its whole result set in one call (no server-side paging),
// so fetch a large pool once and reveal it RESULTS_INCREMENT at a time.
const SEARCH_RESULT_POOL_SIZE = 60;
const SKELETON_CARD_COUNT = 6;
const LOAD_MORE_SKELETON_COUNT = 2;
const SHOW_ALL_COMMANDS = new Set(['show it', 'show them', 'show everything']);
const SHOW_MORE_COMMANDS = new Set<string>();
const suggestedItemSearchLimit = (queries: string[]) => Math.max(1, queries.length || 1);
const styleSuggestionCache = new Map<string, string>();
const OCCASION_ICON_BY_ID: Record<typeof CHAT_OCCASIONS[number]['id'], React.ComponentType<any>> = {
  work: Briefcase,
  party: PartyPopper,
  wedding: Heart,
  vacation: Plane,
  date: GlassWater,
  formal: GraduationCap,
  athleisure: Dumbbell,
  casual: Sun
};
const isUuid = (value?: string) => {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
};

const formatAttachedItemContext = (item: VisionAnalysisResult): string => {
  const colors = [
    item.colors?.primary,
    item.colors?.secondary,
    ...(item.colors?.accents ?? [])
  ].filter(Boolean).join(', ');
  const parts = [
    '[Attached Item]',
    `Category: ${item.category}`,
    item.subCategory ? `Sub-category: ${item.subCategory}` : null,
    colors ? `Colors: ${colors}` : null,
    item.styles?.length ? `Styles: ${item.styles.join(', ')}` : null,
    item.materials?.length ? `Materials: ${item.materials.join(', ')}` : null,
    item.patterns?.length ? `Patterns: ${item.patterns.join(', ')}` : null,
    item.occasions?.length ? `Occasions: ${item.occasions.join(', ')}` : null,
    item.description ? `Description: ${item.description}` : null,
    item.confidence ? `Vision confidence: ${item.confidence}` : null
  ];

  return parts.filter(Boolean).join('\n');
};

const getVisionItemTitle = (item?: VisionAnalysisResult | null): string => {
  if (!item) return 'Pinned item';
  const title = item.subCategory || item.category || 'Pinned item';
  return title
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const getVisionItemSubtitle = (item?: VisionAnalysisResult | null): string | undefined => {
  if (!item) return undefined;
  return [
    item.colors?.primary,
    item.styles?.slice(0, 2).join(', ')
  ].filter(Boolean).join(' · ') || undefined;
};

type SelectedStyleContext = {
  messageId: string;
  title: string;
  items: string[];
};

const formatSelectedStyleContext = (context?: SelectedStyleContext | null): string | null => {
  if (!context) return null;
  return [
    '[Selected Styling Idea]',
    `Title: ${context.title}`,
    context.items.length ? `Items:\n${context.items.map(item => `- ${item}`).join('\n')}` : null
  ].filter(Boolean).join('\n');
};

const summarizeTryOnContext = (context: any): string => {
  if (!context) return '';

  const details = context?.clothing_item_data;
  if (!details) return '';

  const descriptors: string[] = [];

  const describeItem = (item: any, fallbackLabel?: string) => {
    if (!item) return;
    const parts: string[] = [];
    const color = item.color || item.colour || item.shade;
    if (color) parts.push(color.toString());
    const material = typeof item.material === 'string' ? item.material : undefined;
    if (material) parts.push(material);
    const category = item.name || item.type || item.category || fallbackLabel;
    if (category) parts.push(category);
    const brand = item.brand ? `from ${item.brand}` : '';
    const descriptor = `${parts.join(' ')} ${brand}`.trim();
    if (descriptor) {
      descriptors.push(descriptor.replace(/\s+/g, ' '));
    }
  };

  if (Array.isArray(details.items)) {
    details.items.forEach(item => describeItem(item));
  }

  const categories = ['top', 'bottom', 'outerwear', 'dress', 'jacket', 'pants', 'skirt', 'shoes', 'accessories'];
  categories.forEach(key => {
    if (details[key]) {
      if (Array.isArray(details[key])) {
        details[key].forEach((value: any) => describeItem(value, key));
      } else {
        describeItem(details[key], key);
      }
    }
  });

  const unique = Array.from(new Set(descriptors.map(desc => desc.toLowerCase()))).map(lower => {
    return descriptors.find(desc => desc.toLowerCase() === lower) as string;
  }).filter(Boolean);

  if (!unique.length) return '';
  if (unique.length === 1) {
    return `I see you're wearing ${unique[0]}.`;
  }
  if (unique.length === 2) {
    return `I see you're wearing ${unique[0]} with ${unique[1]}.`;
  }

  const last = unique.pop();
  return `I see you're wearing ${unique.join(', ')}, and ${last}.`;
};

const buildOutfitAnalysisSummary = (analysis: OutfitAnalysis): string => {
  const parts: string[] = [];
  if (analysis.overallDescription) {
    parts.push(analysis.overallDescription.trim());
  }

  const notableItems = analysis.items
    ?.map(item => {
      const color = item.colors?.primary;
      const name = item.subCategory || item.category;
      if (!name) return null;
      return color ? `${color} ${name}` : name;
    })
    .filter(Boolean)
    .slice(0, 4) as string[] | undefined;

  if (notableItems?.length) {
    const last = notableItems.length > 1 ? notableItems.pop() : null;
    const list = last
      ? `${notableItems.join(', ')}, and ${last}`
      : notableItems[0];
    parts.push(`I'm seeing ${list}.`);
  }

  if (analysis.improvements?.length) {
    parts.push(`Gem suggests: ${analysis.improvements.slice(0, 2).join(' ')}`);
  }

  const missing = analysis.missingPieces?.[0];
  if (missing) {
    parts.push(`Consider adding ${missing.category} to ${missing.reasoning.toLowerCase()}.`);
  }

  return parts.join(' ').trim();
};

const sanitizeQueryLabel = (rawQuery: string) => {
  // Defensive: a search term may arrive carrying [w:...]/[s:...] tag syntax
  // (e.g. a model suggestion). Never surface the raw tag in intro copy.
  let label = stripItemTags(rawQuery)
    .replace(/^(hey|hi|hello)[!,]?\s*/i, '')
    .replace(/^please\s+/i, '')
    .replace(/^(can you|could you|would you|will you|may you)\s+/i, '')
    .replace(/^i\s+(?:would like|want|need|am looking for|am after|am shopping for)\s+/i, '')
    .replace(/^find (?:me\s+)?(?:a|some)?\s*complementary item(?:s)?(?:\s+to\s+go\s+with|\s+for)?\s*/i, '')
    .replace(/^complementary\s+(?:pieces|items)(?:\s+(?:to|for)\s+)?/i, '')
    .trim();

  label = label.replace(/[?.!]+$/, '').trim();

  if (!label) {
    return 'these';
  }

  return label.length > 60 ? `${label.slice(0, 57)}…` : label;
};

const buildSearchIntro = (query: string, results: SearchResult[]) => {
  const label = sanitizeQueryLabel(query);
  const count = results.length;
  const listingLabel = label.replace(/^(?:a|an)\s+/i, '');

  if (!count) {
    return `I couldn't find good options for ${label} just yet.`;
  }

  if (count === 1) {
    return `Found one option for ${label}.`;
  }

  if (count <= INITIAL_VISIBLE_RESULTS) {
    return `Here are ${count === 2 ? 'a couple of' : 'a few'} ${listingLabel} picks I just pulled.`;
  }

  return `Here are some ${listingLabel} options worth a look. Tap any card to peek closer.`;
};

const STYLE_HEADING_PATTERN = /^(?:\*\*)?\s*(look\s*\d+[^:]*|for\s+[^:]*?(?:look|outfit|ensemble|style|vibe|aesthetic)|[A-Z]?[a-z][^:]*?(?:look|outfit|ensemble|style|vibe|aesthetic))\s*:?(?:\*\*)?$/i;
const DESCRIPTIVE_PREFIX_PATTERN = /^(embrace|create|elevate|layer|finish|complete|highlight|pair|style|opt|choose|add|mix|blend|balance|keep|achieve|transition|infuse|integrate)\b/i;
const INTRO_STYLE_LINE_PATTERN = /^(here are|below are|try these|you can style|for your|for this)/i;

const normalizeStyleHeading = (value: string) => value
  .replace(/^look\s*(\d+)(.*)$/i, (_, num, rest) => `Look ${num}${rest}`)
  .replace(/^for\s+/i, '')
  .replace(/look$/i, 'Look')
  .replace(/outfit$/i, 'Outfit')
  .replace(/[.:]\s*$/, '')
  .trim();

const cleanStyleSuggestionItem = (value: string) => value
  .replace(/^[-•\d\.\s]+/, '')
  .replace(/\([^\)]*\)/g, '')
  .trim();

const isLikelyStyleItemLine = (line: string) => {
  const cleaned = cleanStyleSuggestionItem(line);
  if (!cleaned || cleaned.length > 90) return false;
  if (INTRO_STYLE_LINE_PATTERN.test(cleaned)) return false;
  if (/[:.]$/.test(cleaned)) return false;
  if (DESCRIPTIVE_PREFIX_PATTERN.test(cleaned)) return false;
  return true;
};

const parseSentenceLedStyleSuggestions = (lines: string[]) => {
  const suggestions: Array<{ title: string; items: string[] }> = [];
  const cleanedLines: string[] = [];
  let index = 0;

  const nextItemCount = (startIndex: number) => {
    let count = 0;
    for (let offset = startIndex + 1; offset < Math.min(lines.length, startIndex + 6); offset += 1) {
      const line = lines[offset].trim();
      if (!line) break;
      if (isLikelyStyleItemLine(line)) {
        count += 1;
        continue;
      }
      break;
    }
    return count;
  };

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    const itemCount = nextItemCount(index);
    const isSentenceHeading =
      itemCount >= 2
      && /[.:]$/.test(line)
      && !INTRO_STYLE_LINE_PATTERN.test(line)
      && line.length <= 120;

    if (!isSentenceHeading) {
      cleanedLines.push(line);
      index += 1;
      continue;
    }

    const title = normalizeStyleHeading(line);
    const items: string[] = [];
    index += 1;

    while (index < lines.length) {
      const itemLine = lines[index].trim();
      if (!itemLine) {
        index += 1;
        break;
      }
      if (nextItemCount(index) >= 2 && /[.:]$/.test(itemLine) && !INTRO_STYLE_LINE_PATTERN.test(itemLine)) {
        break;
      }
      if (!isLikelyStyleItemLine(itemLine)) {
        break;
      }
      items.push(cleanStyleSuggestionItem(itemLine));
      index += 1;
    }

    if (items.length) {
      suggestions.push({ title: title || 'Styled Look', items });
    }
  }

  return { cleanedLines, suggestions };
};

const parseStyleSuggestions = (text: string) => {
  const suggestions: Array<{ title: string; items: string[] }> = [];
  const cleanedLines: string[] = [];

  const lines = text.split(/\r?\n/);
  let currentTitle: string | null = null;
  let currentItems: string[] = [];

  const flush = () => {
    if (currentTitle && currentItems.length) {
      suggestions.push({ title: currentTitle.trim(), items: currentItems.slice() });
    }
    currentTitle = null;
    currentItems = [];
  };

  lines.forEach(rawLine => {
    const line = rawLine.trim();

    if (!line) {
      flush();
      return;
    }

    const isEmphasizedHeading = /^\*\*[^\*]+\*\*$/.test(rawLine.trim());
    const headingCandidate = line.replace(/\*\*/g, '').trim();
    if (STYLE_HEADING_PATTERN.test(headingCandidate) || isEmphasizedHeading) {
      flush();
      const normalizedHeading = headingCandidate
        ? normalizeStyleHeading(headingCandidate)
        : '';
      currentTitle = normalizedHeading || 'Styled Look';
      return;
    }

    if (currentTitle) {
      let cleanedItem = cleanStyleSuggestionItem(line);
      if (!cleanedItem || DESCRIPTIVE_PREFIX_PATTERN.test(cleanedItem)) {
        return;
      }
      currentItems.push(cleanedItem);
    } else {
      cleanedLines.push(line);
    }
  });

  flush();

  if (!suggestions.length) {
    const fallback = parseSentenceLedStyleSuggestions(lines);
    if (fallback.suggestions.length) {
      return {
        cleanedText: fallback.cleanedLines.join('\n').trim() || undefined,
        suggestions: fallback.suggestions
      };
    }
  }

  const cleanedText = cleanedLines.join('\n').trim();
  return {
    cleanedText: cleanedText.length ? cleanedText : undefined,
    suggestions
  };
};

const TypingIndicator: React.FC = () => {
  const dotOne = React.useRef(new Animated.Value(0.3)).current;
  const dotTwo = React.useRef(new Animated.Value(0.3)).current;
  const dotThree = React.useRef(new Animated.Value(0.3)).current;

  React.useEffect(() => {
    const createPulse = (value: Animated.Value, delayMs: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delayMs),
          Animated.timing(value, {
            toValue: 1,
            duration: 250,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true
          }),
          Animated.timing(value, {
            toValue: 0.3,
            duration: 350,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true
          })
        ])
      );

    const animOne = createPulse(dotOne, 0);
    const animTwo = createPulse(dotTwo, 150);
    const animThree = createPulse(dotThree, 300);

    animOne.start();
    animTwo.start();
    animThree.start();

    return () => {
      animOne.stop();
      animTwo.stop();
      animThree.stop();
    };
  }, [dotOne, dotTwo, dotThree]);

  return (
  <View style={styles.typingIndicatorWrapper}>
    <View style={styles.typingDotsRow}>
      <Animated.View style={[styles.typingDot, { opacity: dotOne }]} />
      <Animated.View style={[styles.typingDot, { opacity: dotTwo }]} />
      <Animated.View style={[styles.typingDot, { opacity: dotThree }]} />
    </View>
  </View>
  );
};

const { width: CHAT_SCREEN_WIDTH } = Dimensions.get('window');
const CHAT_RESULT_CARD_GAP = 10;
const CHAT_RESULT_CARD_WIDTH = Math.floor((CHAT_SCREEN_WIDTH - 40 - CHAT_RESULT_CARD_GAP - 16) / 2);
const CHAT_RESULT_CARD_HEIGHT = CHAT_RESULT_CARD_WIDTH;


/** A reply that arrived moments ago reveals word by word; older ones (history) show at once. */
const FRESH_MESSAGE_MS = 8000;
const isFreshMessage = (message: { timestamp?: Date | string | number }): boolean => {
  const at = message.timestamp ? new Date(message.timestamp).getTime() : NaN;
  return Number.isFinite(at) && Date.now() - at < FRESH_MESSAGE_MS;
};

const GeminiChatScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootTabParamList, 'Search'>>();
  const { user, isAuthenticated } = useAuth();
  const onboardingProfile = useUserStore(state => state.user);
  const personalizationProfile = useMemo(
    () => buildPersonalizationProfile(onboardingProfile),
    [onboardingProfile]
  );
  // Gender-aware styling: outfits use only items matching the user's profile
  // gender (plus unisex/unknown). Decided with the user 2026-06-12.
  const allowedGenders = personalizationProfile.allowedExternalTargets;
  const genderLine = onboardingProfile?.gender === 'male'
    ? "The user is a man — select menswear only (unisex is fine)."
    : onboardingProfile?.gender === 'female'
    ? "The user is a woman — select womenswear only (unisex is fine)."
    : null;
  const aiUserPreferences = useMemo(
    () => buildAiUserPreferences(personalizationProfile),
    [personalizationProfile]
  );

  const onboardingDefaults = useMemo(
    () => ({
      budget: onboardingProfile?.budgetRange,
      styles: onboardingProfile?.styles ?? [],
      brands: onboardingProfile?.brands ?? [],
      colors: onboardingProfile?.favoriteColors ?? []
    }),
    [
      onboardingProfile?.budgetRange,
      onboardingProfile?.styles,
      onboardingProfile?.brands,
      onboardingProfile?.favoriteColors
    ]
  );

  const openPlanner = usePlannerStore(state => state.openPlanner);

  const {
    ingestUserMessage,
    ingestAssistantMessage,
    updateOutfitItem,
    resetIntent,
    resetOutfitPlan
  } = useChatIntent({ defaults: onboardingDefaults });

  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const textInputRef = useRef<TextInput>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [attachment, setAttachment] = useState<{ uri: string; url?: string } | null>(null);
  const [visionAnalysis, setVisionAnalysis] = useState<VisionAnalysisResult | null>(null);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [findingExactMatchFor, setFindingExactMatchFor] = useState<string | null>(null);
  const [isLoadingModalVisible, setIsLoadingModalVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [chatHeading, setChatHeading] = useState('Chat with Gem');
  const resetStylingJourneyRef = useRef<(() => void) | null>(null);
  const productHydrationRef = useRef(0);
  const [savedSearchItemIds, setSavedSearchItemIds] = useState<Set<string>>(new Set());
  const lastHandledProductIdRef = useRef<string | null>(null);
  const attachmentAnalysisRequestRef = useRef(0);

  const [loadingState, setLoadingState] = useState<{
    kind: ExpectedResponseKind;
    stage?: WeeklyStage | null;
  } | null>(null);
  const [outfitPicker, setOutfitPicker] = useState<'choice' | 'occasion' | null>(null);
  const [fashionOpen, setFashionOpen] = useState<{ slug?: string; drafts?: boolean; nonce: number } | null>(null);
  const handledFashionNonce = useRef<number | undefined>(undefined);
  const fashionArticleSlug = route.params?.fashionArticleSlug;
  const fashionArticleNonce = route.params?.fashionArticleNonce;
  const fashionDrafts = route.params?.fashionDrafts === true;

  useEffect(() => {
    if (!user?.id || (!fashionArticleSlug && !fashionDrafts) || fashionArticleNonce === undefined ||
        fashionArticleNonce === handledFashionNonce.current) return;
    handledFashionNonce.current = fashionArticleNonce;
    navigation.setParams?.({ fashionArticleSlug: undefined, fashionArticleNonce: undefined, fashionDrafts: undefined });
    Keyboard.dismiss();
    setFashionOpen(fashionArticleSlug
      ? { slug: fashionArticleSlug, nonce: fashionArticleNonce }
      : { drafts: true, nonce: fashionArticleNonce });
  }, [user?.id, fashionArticleSlug, fashionDrafts, fashionArticleNonce, navigation]);
  const [occasionStep, setOccasionStep] = useState<typeof OCCASIONS[number] | null>(null);
  const streamingMessageIdRef = useRef<string | null>(null);
  // Mirror of the Gem agent hook's running state for UI built before the hook is declared.
  const [agentUi, setAgentUi] = useState<{ isRunning: boolean; statusLabel: string | null; activeId: string | null }>({ isRunning: false, statusLabel: null, activeId: null });
  const emptyStateScrollRef = useRef<ScrollView>(null);

  // Weekly plan editing state
  const wardrobeItemsRef = useRef<any[]>([]);
  const weeklyPlanLaunchRef = useRef(false);

  // Filters the matching pool to items matching the user's profile gender
  // (plus unisex/genuinely unknown). Legacy items with no gender field use
  // explicit title wording as a safe fallback.
  const filterWardrobeByGender = useCallback(
    (items: SavedWardrobeItem[]) => filterWardrobeForProfile(items, onboardingProfile),
    [onboardingProfile],
  );
  const [editingDay, setEditingDay] = useState<{ messageId: string; dateKey: string } | null>(null);
  // "Try another look": the one day being re-planned per message (messageId -> dateKey; one at a time
  // per message so each run builds from the latest outfits), and inline notes keyed `${messageId}:${dateKey}`.
  const [regeneratingDayByMessage, setRegeneratingDayByMessage] = useState<Record<string, string>>({});
  const [regenerateDayNotes, setRegenerateDayNotes] = useState<Record<string, string>>({});
  const regeneratingDayByMessageRef = useRef<Record<string, string>>({});
  /** Kept ("Keep this piece") wardrobe ids, keyed `${messageId}:${dateKey}`. */
  const [pinnedByDay, setPinnedByDay] = useState<Record<string, string[]>>({});
  const pinnedByDayRef = useRef(pinnedByDay);
  pinnedByDayRef.current = pinnedByDay;
  const [editingSingleOutfit, setEditingSingleOutfit] = useState<{ messageId: string } | null>(null);
  const [savingOutfitMessageId, setSavingOutfitMessageId] = useState<string | null>(null);
  const [selectedStyleContext, setSelectedStyleContext] = useState<SelectedStyleContext | null>(null);
  const [shoppingClarification, setShoppingClarification] = useState<ShoppingClarificationState | null>(null);
  // How many deterministic clarifying questions the vague-opener funnel has
  // asked in this conversation. Gates ask-vs-deliver in code so the model
  // never has to (unreliably) decide it.
  const vagueTurnsRef = useRef(0);

  const conversationStarted = messages.length > 0;

  const buildSessionUserContext = useCallback(
    (extra: Record<string, any> = {}) => ({
      personalization: {
        ...aiUserPreferences,
        signature: personalizationProfile.signature,
        appliedAt: new Date().toISOString(),
      },
      personalizationSummary: personalizationProfile.summary,
      ...extra,
    }),
    [aiUserPreferences, personalizationProfile.signature, personalizationProfile.summary]
  );

  const mapSessionMessagesToChatMessages = useCallback((sessionMessages: ChatSessionMessage[] = []): ChatMessage[] => {
    return sessionMessages.map(fromSessionMessage);
  }, []);

  const hydrateSessionById = useCallback(async (sessionId: string) => {
    resetStylingJourneyRef.current?.();
    try {
      const result = await chatSessionService.getSession(sessionId);
      if (!result.success || !result.session) {
        // A stale/deleted session id (e.g. left in storage from a prior
        // install or another account) is not an error the user should see —
        // clear it and quietly start fresh instead of surfacing a raw DB message.
        if (result.error === 'not_found') {
          await chatSessionService.setCurrentSession(null);
          setConversationId(null);
          return;
        }
        Alert.alert('Chat', 'Unable to open this conversation right now.');
        return;
      }
      const restoredMessages = mapSessionMessagesToChatMessages(result.session.messages || []);
      setMessages(restoredMessages);
      messagesRef.current = restoredMessages;
      setConversationId(sessionId);
      await chatSessionService.setCurrentSession(sessionId);
      setInputText('');
      setIsTyping(false);
      setAttachment(null);
      setVisionAnalysis(null);
      setSelectedStyleContext(null);
      setShoppingClarification(null);
      setIsAnalyzingImage(false);
      setIsLoadingModalVisible(false);
      setSelectedProduct(null);
      styleSuggestionCache.clear();
    } catch (error) {
      console.error('❌ Failed to hydrate chat session', error);
      Alert.alert('Chat', 'Unable to open this conversation right now.');
    }
  }, [mapSessionMessagesToChatMessages]);

  const persistSessionMessage = useCallback(async (chatMessage: ChatMessage): Promise<string | null> => {
    if (!user?.id) {
      return null;
    }

    const sessionMessage = toSessionMessage(chatMessage);

    const sessionUserContext = buildSessionUserContext({
      lastSearchQuery: chatMessage.currentSearchTerm || undefined,
      lastMessageRole: chatMessage.isUser ? 'user' : 'assistant',
      hasSearchOffer: Boolean(chatMessage.showSearchFeedback),
    });

    try {
      let activeId = chatSessionService.getCurrentSessionId();
      if (!activeId) {
        const result = await chatSessionService.startNewSession({
          userId: user.id,
          initialMessage: sessionMessage,
          userContext: sessionUserContext,
        });
        if (!result.success || !result.sessionId) {
          console.warn('⚠️ Unable to start chat session:', result.error);
          return null;
        }
        activeId = result.sessionId;
      } else {
        const result = await chatSessionService.addMessageToCurrentSession(sessionMessage);
        if (!result.success) {
          console.warn('⚠️ Unable to persist chat message:', result.error);
        } else {
          const contextResult = await chatSessionService.updateSession({
            sessionId: activeId,
            userContext: sessionUserContext
          });

          if (!contextResult.success) {
            console.warn('⚠️ Unable to persist chat session context:', contextResult.error);
          }
        }
      }

      if (activeId && activeId !== conversationId) {
        setConversationId(activeId);
      }
      return activeId ?? null;
    } catch (error) {
      console.error('❌ Failed to persist chat message', error);
      return null;
    }
  }, [buildSessionUserContext, conversationId, user?.id]);

  useEffect(() => {
    const bootstrap = async () => {
      try {
        await chatSessionService.initialize();
        const restoredId = chatSessionService.getCurrentSessionId();
        if (restoredId && isUuid(restoredId) && user?.id) {
          await hydrateSessionById(restoredId);
        }
      } catch (error) {
        console.error('❌ Failed to initialize chat sessions', error);
      }
    };

    void bootstrap();
  }, [hydrateSessionById, user?.id]);

  useEffect(() => {
    trendingItemsService.getTrendingItems().catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadSavedItems = async () => {
      try {
        await savedItemsService.initialize();
        const savedItems = await savedItemsService.getSavedItems();
        if (!cancelled) {
          setSavedSearchItemIds(new Set(savedItems.map(item => item.id)));
        }
      } catch (error) {
        console.warn('Unable to load saved chat search items:', error);
      }
    };

    void loadSavedItems();
    return () => {
      cancelled = true;
    };
  }, []);

  // Prefetch wardrobe items for plan enrichment
  useEffect(() => {
    if (user?.id) {
      searchItemToWardrobeService.getWardrobeItems(user.id)
        .then(items => { wardrobeItemsRef.current = filterWardrobeByGender(items); })
        .catch(() => {});
    }
  }, [user?.id, filterWardrobeByGender]);

  const scrollToBottom = useCallback((animated = true) => {
    flatListRef.current?.scrollToEnd({ animated });
  }, []);

  const messagesRef = useRef<ChatMessage[]>(messages);
  useEffect(() => {
    messagesRef.current = messages;
    const latestUser = [...messages].reverse().find(msg => msg.isUser)?.text?.trim();
    const firstAssistant = messages.find(msg => !msg.isUser)?.text?.trim();
    const source = latestUser || firstAssistant;
    const buildHeading = (text?: string) => {
      if (!text) return 'Chat with Gem';
      if (/(style|outfit|look|fit|dress|wear)/i.test(text)) return 'Styling advice';
      if (/(event|wedding|party|date|interview)/i.test(text)) return 'Occasion styling';
      if (/(trend|trending|new arrivals|what's new)/i.test(text)) return 'Trend hunt';
      if (/(wardrobe|closet|plan)/i.test(text)) return 'Wardrobe planning';
      const normalized = text.replace(/\s+/g, ' ').trim();
      return normalized.length > 32 ? `${normalized.slice(0, 29)}…` : normalized;
    };
    setChatHeading(buildHeading(source));
  }, [messages]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);


  const inputSectionPadding = useMemo(() => {
    const basePadding = Math.max(insets.bottom, 16);
    return isKeyboardVisible ? basePadding + 4 : basePadding + 48;
  }, [insets.bottom, isKeyboardVisible]);

  const messageContentPaddingBottom = useMemo(
    () => inputSectionPadding + (isKeyboardVisible ? 60 : 120),
    [inputSectionPadding, isKeyboardVisible]
  );

  const listFooterComponent = useMemo(() => {
    if (loadingState) {
      return () => (
        <View>
          <GemStatusIndicator kind={loadingState.kind} stage={loadingState.stage} />
          {(loadingState.kind === 'outfit' || loadingState.kind === 'weekly_plan') && <SkeletonOutfitCard />}
          {loadingState.kind === 'weekly_plan' && <SkeletonOutfitCard />}
        </View>
      );
    }
    const agentFooter = GEM_AGENT_V2_ENABLED
      ? agentFooterState({
          isRunning: agentUi.isRunning,
          statusLabel: agentUi.statusLabel,
          placeholderText: messages.find(msg => msg.id === agentUi.activeId)?.text ?? '',
        })
      : null;
    if (agentFooter) {
      return () => <GemStatusIndicator kind="regular" label={agentFooter.label} />;
    }
    if (isTyping) {
      return () => <TypingIndicator />;
    }
    return undefined;
  }, [agentUi, isTyping, loadingState, messages]);

  const handleAddPhoto = useCallback(async () => {
    let requestId: number | null = null;

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        quality: 0.9
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const [asset] = result.assets;
      requestId = attachmentAnalysisRequestRef.current + 1;
      attachmentAnalysisRequestRef.current = requestId;

      setIsAnalyzingImage(true);
      setAttachment({ uri: asset.uri });

      const uploadedUrl = await searchItemToWardrobeService.uploadLocalImageToStorage(
        asset.uri,
        `chat-image-${Date.now()}.jpg`,
        {
          mimeType: asset.mimeType || undefined,
          width: asset.width,
          height: asset.height,
        },
      );

      const visionResponse = await visionAnalysisService.analyzeFashionItem(asset.uri);

      if (attachmentAnalysisRequestRef.current !== requestId) {
        return;
      }

      if (!visionResponse.success || !visionResponse.result) {
        Alert.alert('Could not analyze image', 'Please try another photo.');
        setAttachment(null);
        setVisionAnalysis(null);
        setIsAnalyzingImage(false);
        return;
      }

      setAttachment({ uri: asset.uri, url: uploadedUrl });
      setVisionAnalysis(visionResponse.result);
      setIsAnalyzingImage(false);

      setTimeout(() => textInputRef.current?.focus(), 300);
    } catch (error) {
      if (requestId !== null && attachmentAnalysisRequestRef.current !== requestId) {
        return;
      }
      console.error('Attachment error', error);
      Alert.alert('Something went wrong', 'Unable to process the photo right now.');
      setAttachment(null);
      setVisionAnalysis(null);
      setIsAnalyzingImage(false);
    }
  }, []);

  const handleRemoveAttachment = useCallback(() => {
    attachmentAnalysisRequestRef.current += 1;
    setAttachment(null);
    setVisionAnalysis(null);
    setSelectedStyleContext(null);
    setShoppingClarification(null);
    setIsAnalyzingImage(false);
  }, []);

  const runSearch = useCallback(async (
    term: string,
    options: { startIndex?: number; limit?: number } = {}
  ): Promise<SearchResponse | null> => {
    const query = term.trim();
    if (!query) return null;

    try {
      const startIndex = options.startIndex ?? 1;
      const limit = options.limit ?? 6;
      const response = await googleCustomSearchService.search(query, startIndex, limit, {
        cacheEnabled: true,
        personalization: personalizationProfile,
        surface: 'chat-search',
      });
      return response;
    } catch (error) {
      console.error('Search error', error);
      return null;
    }
  }, [personalizationProfile]);

  const appendMessage = useCallback((message: ChatMessage) => {
    setMessages(prev => [...prev, message]);
    requestAnimationFrame(() => scrollToBottom(true));
  }, [scrollToBottom]);

  const handleProductPreview = useCallback((product: any) => {
    const request = ++productHydrationRef.current;
    setSelectedProduct(withProductPhotos(product));
    if (product.catalog?.detailPage) {
      void catalogBrowseService.getFullProduct(product).then(full => {
        if (request !== productHydrationRef.current) return;
        setSelectedProduct(current => current?.id === product.id ? withProductPhotos(full) : current);
      }).catch(() => { /* Keep the verified hero available when extra photos cannot load. */ });
    }
  }, []);

  const closeProductPreview = useCallback(() => {
    setSelectedProduct(null);
  }, []);

  const handleStartNewChat = useCallback(() => {
    resetStylingJourneyRef.current?.();
    Keyboard.dismiss();
    setMessages([]);
    setInputText('');
    setIsTyping(false);
    setAttachment(null);
    setVisionAnalysis(null);
    setSelectedStyleContext(null);
    setIsAnalyzingImage(false);
    setIsLoadingModalVisible(false);
    setSelectedProduct(null);
    setShoppingClarification(null);
    setOutfitPicker(null);
    setOccasionStep(null);
    messagesRef.current = [];
    resetIntent();
    resetOutfitPlan();
    void chatSessionService.clearCurrentSession();
    setConversationId(null);
    lastHandledProductIdRef.current = null;
    styleSuggestionCache.clear();
  }, [resetIntent, resetOutfitPlan]);

  const handleAddToWardrobe = useCallback(async (product: any) => {
    if (!user?.id) {
      Alert.alert('Sign in required', 'Please sign in to save items to your wardrobe.');
      return;
    }
    try {
      const payload = {
        id: product.id,
        title: product.title,
        brand: product.brand,
        price: product.price,
        image: product.image,
        source: (product.source || 'web') as 'web' | 'database',
        url: product.url
      };

      const result = await searchItemToWardrobeService.saveToWardrobe(payload as any);

      if (!result.success) {
        Alert.alert('Wardrobe', result.message || 'Unable to save item right now.');
        return;
      }

      haptics.success();
      Alert.alert('Saved', 'Added to your wardrobe!');
    } catch (error) {
      console.error('Add to wardrobe error', error);
      Alert.alert('Wardrobe', 'Unable to save item right now.');
    }
  }, [user?.id]);

  const handleSearchResultLike = useCallback(async (item: SearchResult) => {
    if (!isAuthenticated) {
      Alert.alert('Sign in required', 'Please sign in to save items.');
      return;
    }

    try {
      const success = await savedItemsService.toggleItemSaved({
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        currency: item.catalog?.currency || item.currency,
        catalog: item.catalog,
        image: item.image,
        source: 'web',
        url: item.url,
        savedAt: new Date().toISOString(),
      });

      if (success) {
        setSavedSearchItemIds(prev => {
          const next = new Set(prev);
          if (next.has(item.id)) {
            next.delete(item.id);
          } else {
            next.add(item.id);
          }
          return next;
        });
      }
    } catch (error) {
      console.error('Save search result error', error);
      Alert.alert('Saved items', 'Unable to save this item right now.');
    }
  }, [isAuthenticated]);

  const handleTryOn = useCallback((product: any) => {
    const params = buildTryOnParams(product);
    if (!params) return;
    haptics.tap();
    navigation.navigate('TryOn', params);
  }, [navigation]);

  const mapOutfitItemToProduct = useCallback((item: OutfitItem) => ({
    id: item.id,
    title: item.name,
    brand: item.brand,
    price: typeof item.price === 'number' ? `$${item.price.toFixed(2)}` : undefined,
    image: item.image,
    url: item.url,
    source: 'web' as const
  }), []);

  function sendQuickMessage(text: string, options: { skipSearch?: boolean } = {}) {
    void sendChatMessage(text, {
      skipSearch: options.skipSearch,
      attachment: attachment ? { ...attachment } : null,
      visionAnalysis: visionAnalysis ? { ...visionAnalysis } : null
    });
  }

  const handleSuggestionChipPress = useCallback((chip: ItemChip) => {
    sendQuickMessage(`Find me: ${chip.name}`);
  }, [sendQuickMessage]);

  const handleViewMoreLikeThis = useCallback((searchTerm: string) => {
    closeProductPreview();
    sendQuickMessage(`Show me more items like this: ${searchTerm}`);
  }, [closeProductPreview, sendQuickMessage]);

  const refreshSearchResults = useCallback(
    async (
      messageId: string,
      searchTerm: string,
      options: {
        markFeedbackGiven?: boolean;
        appendToOriginalText?: boolean;
        customIntro?: string;
        limit?: number;
        startIndex?: number;
        append?: boolean;
        enableFeedback?: boolean;
        allowShowMore?: boolean;
        prependProduct?: SearchResult;
        customResults?: SearchResult[];
        customGroupedResults?: ChatMessage['groupedSearchResults'];
      } = {}
    ) => {
      const {
        markFeedbackGiven = true,
        appendToOriginalText = false,
        customIntro,
        limit,
        startIndex,
        append = false,
        enableFeedback = true,
        allowShowMore = true,
        prependProduct,
        customResults,
        customGroupedResults
      } = options;

      setMessages(prev =>
        prev.map(msg => {
          if (msg.id !== messageId) {
            return msg;
          }

          return {
            ...msg,
            isSearching: true,
            ...(markFeedbackGiven ? { searchFeedbackGiven: true } : {})
          };
        })
      );

      let results: SearchResult[] = [];
      let nextStartIndex: number | undefined;
      let hasMore = false;

      if (customResults) {
        results = customResults;
      } else {
        const response = await runSearch(searchTerm, { limit, startIndex });

        if (!response) {
          setMessages(prev =>
            prev.map(msg => (msg.id === messageId
              ? { ...msg, isSearching: false }
              : msg))
          );
          return;
        }

        results = response.results;
        nextStartIndex = response.nextStartIndex;
        hasMore = response.hasMore;
      }

      if (prependProduct) {
        const alreadyIncluded = results.some(result => result.id === prependProduct.id);
        if (!alreadyIncluded) {
          results = [prependProduct, ...results];
        }
      }

      setMessages(prev =>
        prev.map(msg => {
          if (msg.id !== messageId) return msg;

          const existingResults = append && msg.searchResults?.length ? msg.searchResults : [];
          const combinedResults = append ? [...existingResults, ...results] : results;

          const previousVisible = msg.visibleSearchResultCount
            ?? Math.min(msg.searchResults?.length ?? combinedResults.length, INITIAL_VISIBLE_RESULTS);
          const intro = customIntro ?? buildSearchIntro(searchTerm, results);
          const currentDisplayText = msg.text;
          // originalText is the raw model response and may carry [w:]/[s:] tags;
          // strip them before composing visible bubble text so the syntax
          // never renders literally above the search intro.
          const baseText = stripItemTags(msg.originalText || msg.text || '').trim();
          const nextText = append
            ? currentDisplayText
            : appendToOriginalText && baseText
              ? `${baseText}\n\n${intro}`
              : intro;

          // A fresh search starts at the initial page size; only follow-up
          // fetches (append / grown limit) advance past what was visible.
          const isFreshSearch = !append && !msg.searchResults?.length;
          const nextVisibleCount = !allowShowMore
            ? combinedResults.length
            : isFreshSearch
              ? Math.min(combinedResults.length, INITIAL_VISIBLE_RESULTS)
              : Math.min(combinedResults.length, previousVisible + RESULTS_INCREMENT);

          return {
            ...msg,
            text: nextText,
            searchResults: combinedResults,
            groupedSearchResults: append ? msg.groupedSearchResults : customGroupedResults,
            resultPresentation: combinedResults.length > 0 ? 'visual_grid' : msg.resultPresentation,
            visibleSearchResultCount: nextVisibleCount > 0 ? nextVisibleCount : undefined,
            isSearching: false,
            showSearchFeedback: append ? msg.showSearchFeedback : (enableFeedback && combinedResults.length > 0),
            searchFeedbackGiven: append ? msg.searchFeedbackGiven : !enableFeedback,
            searchFeedback: append ? msg.searchFeedback : undefined,
            awaitingComplementaryResponse: false,
            complementarySuggestionsVisible: false,
            feedbackAcknowledgement: append ? msg.feedbackAcknowledgement : undefined,
            nextStartIndex: allowShowMore && hasMore ? nextStartIndex : undefined
          };
        })
      );
    },
    [runSearch]
  );

  const launchSearchFromPrompt = useCallback((
    query: string,
    intro: string,
    options: {
      limit?: number;
      sourceMessage?: ChatMessage;
      prependProduct?: SearchResult;
      enableFeedback?: boolean;
      allowShowMore?: boolean;
      multiItemQueries?: string[];
    } = {}
  ): Promise<string | undefined> => {
    const placeholderId = `${Date.now()}-prompt-search`;

    appendMessage({
      id: placeholderId,
      text: 'Searching…',
      originalText: intro,
      isUser: false,
      timestamp: new Date(),
      isSearching: true,
      showsSearchSkeleton: true,
      currentSearchTerm: query,
      showSearchFeedback: false,
      searchFeedbackGiven: true
    });

    const performSearch = async () => {
      if (options.multiItemQueries?.length) {
        const aggregated: SearchResult[] = [];
        const groupedResults: NonNullable<ChatMessage['groupedSearchResults']> = [];
        const perItem = Math.max(1, Math.floor((options.limit ?? options.multiItemQueries.length) / options.multiItemQueries.length));

        for (const itemQuery of options.multiItemQueries) {
          const response = await runSearch(itemQuery, { limit: perItem });
          if (response?.results?.length) {
            const itemResults = response.results.slice(0, perItem);
            aggregated.push(...itemResults);
            groupedResults.push({
              query: itemQuery,
              results: itemResults
            });
          }
        }

        if (aggregated.length === 0) {
          setMessages(prev => prev.map(msg => msg.id === placeholderId ? {
            ...msg,
            text: 'I could not find pieces for that look right now. Want to try another idea?',
            isSearching: false,
            showSearchFeedback: false
          } : msg));
          return;
        }

        if (options.prependProduct) {
          const duplicateIndex = aggregated.findIndex(result => result.id === options.prependProduct?.id);
          if (duplicateIndex === -1) {
            aggregated.unshift(options.prependProduct);
          }
        }

        await refreshSearchResults(placeholderId, query, {
          markFeedbackGiven: false,
          customIntro: intro,
          customResults: aggregated,
          customGroupedResults: groupedResults,
          enableFeedback: options.enableFeedback ?? true,
          allowShowMore: options.allowShowMore ?? true
        });
        return placeholderId;
      }

      await refreshSearchResults(placeholderId, query, {
        markFeedbackGiven: false,
        customIntro: intro,
        limit: options.limit ?? 6,
        enableFeedback: options.enableFeedback ?? true,
        allowShowMore: options.allowShowMore ?? true,
        prependProduct: options.prependProduct
      });
      return placeholderId;
    };

    return performSearch();
  }, [appendMessage, refreshSearchResults, runSearch, setMessages]);

  // Applies one transition of the chip-driven shopping clarification machine.
  // Gemini is never involved: questions, confirmations, and the final search
  // are all app-controlled.
  const applyClarificationStep = useCallback((step: ClarificationStep) => {
    if (step.kind === 'exit') {
      setShoppingClarification(null);
      return;
    }

    if (step.kind === 'search') {
      setShoppingClarification(null);
      void launchSearchFromPrompt(step.searchQuery, `Here's what I found for ${step.searchQuery}:`, {
        limit: SEARCH_RESULT_POOL_SIZE
      });
      return;
    }

    setShoppingClarification(step.state);
    const clarificationMessage: ChatMessage = {
      id: `${Date.now()}-clarification`,
      text: step.message,
      isUser: false,
      timestamp: new Date(),
      clarificationChips: step.chips,
      awaitingSearchClarification: true,
      searchFeedbackGiven: true
    };
    appendMessage(clarificationMessage);
    void persistSessionMessage(clarificationMessage);
  }, [appendMessage, launchSearchFromPrompt, persistSessionMessage]);

  const handleClarificationChipPress = useCallback((message: ChatMessage, chip: ClarificationChip) => {
    if (isTyping) return;

    if (!shoppingClarification) {
      // Stale chips (e.g. restored from an old session): treat the label as a
      // plain typed message instead of a state-machine transition.
      sendQuickMessage(chip.label);
      return;
    }

    // Retire the tapped chip row so earlier questions cannot be re-answered.
    setMessages(prev => prev.map(msg => (
      msg.id === message.id ? { ...msg, clarificationChips: undefined } : msg
    )));

    const userEcho: ChatMessage = {
      id: `${Date.now()}-chip`,
      text: chip.label,
      isUser: true,
      timestamp: new Date()
    };
    appendMessage(userEcho);
    void persistSessionMessage(userEcho);

    applyClarificationStep(applyClarificationChip(shoppingClarification, chip));
  }, [appendMessage, applyClarificationStep, isTyping, persistSessionMessage, shoppingClarification]);

  const adjustVisibleSearchResults = useCallback((messageId: string, showAll: boolean) => {
    let didUpdate = false;

    setMessages(prev =>
      prev.map(msg => {
        if (msg.id !== messageId) {
          return msg;
        }

        const total = msg.searchResults?.length ?? 0;
        if (!total) {
          return msg;
        }

        const current = msg.visibleSearchResultCount ?? Math.min(total, INITIAL_VISIBLE_RESULTS);
        const next = showAll ? total : Math.min(total, current + RESULTS_INCREMENT);

        if (next <= current) {
          return msg;
        }

        didUpdate = true;
        return {
          ...msg,
          visibleSearchResultCount: next
        };
      })
    );

    return didUpdate;
  }, []);

  const handleShowCommand = useCallback((rawCommand: string) => {
    const normalized = rawCommand.trim().toLowerCase();
    const wantsAll = Array.from(SHOW_ALL_COMMANDS).some(cmd => normalized.startsWith(cmd));

    if (!wantsAll) {
      return false;
    }

    const lastSearchMessage = [...messagesRef.current]
      .reverse()
      .find(msg => !msg.isUser && (msg.searchResults?.length ?? 0) > 0);

    if (!lastSearchMessage) {
      appendMessage({
        id: `${Date.now()}-no-results`,
        text: 'I do not have any results to show yet. Ask me for something to shop and I will pull options right away.',
        isUser: false,
        timestamp: new Date()
      });
      return true;
    }

    const updated = adjustVisibleSearchResults(lastSearchMessage.id, true);

    if (!updated) {
      appendMessage({
        id: `${Date.now()}-no-more`,
        text: 'That is everything I have for now. Try another search and I will scout again.',
        isUser: false,
        timestamp: new Date()
      });
    }

    return true;
  }, [adjustVisibleSearchResults, appendMessage]);

  const handleShowMoreInline = useCallback((message: ChatMessage) => {
    const updated = adjustVisibleSearchResults(message.id, false);

    if (!updated && message.currentSearchTerm) {
      if (message.nextStartIndex) {
        void refreshSearchResults(message.id, message.currentSearchTerm, {
          markFeedbackGiven: false,
          startIndex: message.nextStartIndex,
          append: true
        });
      } else {
        const currentCount = message.searchResults?.length ?? INITIAL_VISIBLE_RESULTS;
        const nextLimit = currentCount + RESULTS_INCREMENT;
        void refreshSearchResults(message.id, message.currentSearchTerm, {
          markFeedbackGiven: false,
          limit: nextLimit
        });
      }
    }
  }, [adjustVisibleSearchResults, refreshSearchResults]);

  const handleSearchFeedback = useCallback((message: ChatMessage, feedback: 'like' | 'dislike') => {
    setMessages(prev => prev.map(msg => {
      if (msg.id !== message.id || msg.searchFeedbackGiven) {
        return msg;
      }

      if (feedback === 'like') {
        return {
          ...msg,
          searchFeedback: 'like',
          searchFeedbackGiven: true,
          awaitingComplementaryResponse: true,
          showSearchFeedback: false,
          feedbackAcknowledgement: 'Perfect—you can shop your look now. Happy shopping!'
        };
      }

      return {
        ...msg,
        searchFeedback: 'dislike',
        searchFeedbackGiven: true,
        isSearching: false,
        awaitingComplementaryResponse: false,
        complementarySuggestionsVisible: false,
        showSearchFeedback: false,
        feedbackAcknowledgement: 'Got it. What should we look for instead?'
      };
    }));

  }, []);

  const handleComplementaryChoice = useCallback((message: ChatMessage, shouldAdd: boolean) => {
    let shouldTriggerSearch = false;
    let complementaryQuery = '';

    setMessages(prev => prev.map(msg => {
      if (msg.id !== message.id) {
        return msg;
      }

      if (!shouldAdd) {
        return {
          ...msg,
          awaitingComplementaryResponse: false,
          complementarySuggestionsVisible: false,
          showSearchFeedback: false,
          feedbackAcknowledgement: "All good—I'll keep things simple."
        };
      }

      const hasSuggestions = (msg.complementarySuggestions?.length ?? 0) > 0;
      if (!hasSuggestions) {
        shouldTriggerSearch = true;
        complementaryQuery = message.currentSearchTerm
          ? `complementary pieces for ${message.currentSearchTerm}`
          : 'complementary pieces for this look';
      }

      return {
        ...msg,
        awaitingComplementaryResponse: false,
        complementarySuggestionsVisible: hasSuggestions,
        showSearchFeedback: false,
        feedbackAcknowledgement: "Great—I'll pull some complementary pieces."
      };
    }));

    if (shouldAdd && shouldTriggerSearch) {
      const placeholderId = `${Date.now()}-complementary`;
      appendMessage({
        id: placeholderId,
        text: 'Finding complementary pieces…',
        isUser: false,
        timestamp: new Date(),
        isSearching: true,
        currentSearchTerm: complementaryQuery,
        showSearchFeedback: false,
        searchFeedbackGiven: true
      });

      void refreshSearchResults(placeholderId, complementaryQuery, {
        markFeedbackGiven: false,
        customIntro: 'Here are complementary pieces to pair with this look.'
      });
    }
  }, [appendMessage, refreshSearchResults]);

  const handleWardrobeChipPress = useCallback((chip: ItemChip) => {
    navigation.navigate('Wardrobe', { searchQuery: chip.name });
  }, [navigation]);

  const setOutfitForDate = usePlannerStore(state => state.setOutfitForDate);

  const syncApprovedPlannerOutfit = useCallback((dateKey: string, approved: PlannedOutfit) => {
    // The cloud row's wear answer is reset below; clear it locally too.
    const outfit = withoutWearAnswer(approved);
    setOutfitForDate(dateKey, outfit);
    if (!user?.id) return;

    void (async () => {
      const widgetTryOnEnabled = await resolveWidgetTryOnForSave(outfit, user.id);
      const outfitForSync = outfit.widgetTryOnEnabled === widgetTryOnEnabled
        ? outfit
        : { ...outfit, widgetTryOnEnabled };

      if (outfitForSync !== outfit) {
        setOutfitForDate(dateKey, outfitForSync);
      }

      await plannedOutfitService.upsertApprovedOutfit({
        userId: user.id,
        dateKey,
        outfit: outfitForSync,
        widgetTryOnEnabled,
        resetWear: true,
      });
    })().catch((error) => {
      console.warn('Failed to sync approved outfit for widget try-on:', error);
    });
  }, [setOutfitForDate, user?.id]);

  // Swap an item in a day's outfit (used from OutfitEditModal)
  const handleSwapOutfitItem = useCallback((messageId: string, dateKey: string, itemIndex: number, newItem: import('../planner/types').OutfitItem) => {
    haptics.tap();
    // Record swap for taste profile (side effect runs in event scope, not in setState updater)
    const sourceOutfit = messagesRef.current.find(m => m.id === messageId)?.weeklyPlanData?.outfits[dateKey];
    const originalItem = sourceOutfit?.items[itemIndex];
    if (originalItem) {
      useFeedbackStore.getState().recordSwap({
        originalName: originalItem.name,
        replacementName: newItem.name,
        timestamp: Date.now(),
      });
    }
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.weeklyPlanData) return msg;
      const outfits = { ...msg.weeklyPlanData.outfits };
      const outfit = { ...outfits[dateKey] };
      const items = [...outfit.items];
      if (itemIndex >= items.length) items.push(newItem);
      else items[itemIndex] = newItem;
      outfit.items = items;
      const validation = validateOutfit(items);
      outfit.missingSlots = validation.missingSlots.length ? validation.missingSlots : undefined;
      outfit.clashWarning = validation.clashWarning ?? undefined;
      outfit.duplicateSlots = validation.duplicateSlots.length ? validation.duplicateSlots : undefined;
      outfits[dateKey] = outfit;
      return { ...msg, weeklyPlanData: { ...msg.weeklyPlanData, outfits } };
    }));
    const sourceMessage = messagesRef.current.find(message => message.id === messageId);
    const source = sourceMessage?.weeklyPlanData?.outfits[dateKey];
    if (source && sourceMessage?.weeklyPlanData?.savedDays[dateKey]) {
      const items = [...source.items];
      if (itemIndex >= items.length) items.push(newItem);
      else items[itemIndex] = newItem;
      const validation = validateOutfit(items);
      syncApprovedPlannerOutfit(dateKey, {
        ...source,
        items,
        missingSlots: validation.missingSlots.length ? validation.missingSlots : undefined,
        clashWarning: validation.clashWarning ?? undefined,
        duplicateSlots: validation.duplicateSlots.length ? validation.duplicateSlots : undefined,
      });
    }
  }, [syncApprovedPlannerOutfit]);

  /** "Add" on a day's optional layer: an edit like a swap, so a saved day's planner entry follows. */
  const handleAddOptionalLayer = useCallback((messageId: string, dateKey: string) => {
    const sourceMessage = messagesRef.current.find(message => message.id === messageId);
    const source = sourceMessage?.weeklyPlanData?.outfits[dateKey];
    if (!source?.optionalLayer) return;
    const merged = addOptionalLayer(source);
    const validation = validateOutfit(merged.items);
    const updated: PlannedOutfit = {
      ...merged,
      missingSlots: validation.missingSlots.length ? validation.missingSlots : undefined,
      clashWarning: validation.clashWarning ?? undefined,
      duplicateSlots: validation.duplicateSlots.length ? validation.duplicateSlots : undefined,
    };
    setMessages(prev => prev.map(message => {
      if (message.id !== messageId || !message.weeklyPlanData) return message;
      return {
        ...message,
        weeklyPlanData: {
          ...message.weeklyPlanData,
          outfits: { ...message.weeklyPlanData.outfits, [dateKey]: updated },
        },
      };
    }));
    if (sourceMessage?.weeklyPlanData?.savedDays[dateKey]) {
      syncApprovedPlannerOutfit(dateKey, updated);
    }
  }, [syncApprovedPlannerOutfit]);

  const handleRemoveOutfitItem = useCallback((messageId: string, dateKey: string, itemIndex: number) => {
    const sourceMessage = messagesRef.current.find(message => message.id === messageId);
    const source = sourceMessage?.weeklyPlanData?.outfits[dateKey];
    if (!source) return;
    const items = source.items.filter((_, index) => index !== itemIndex);
    const validation = validateOutfit(items);
    const updated: PlannedOutfit = {
      ...source,
      items,
      missingSlots: validation.missingSlots.length ? validation.missingSlots : undefined,
      clashWarning: validation.clashWarning ?? undefined,
      duplicateSlots: validation.duplicateSlots.length ? validation.duplicateSlots : undefined,
    };
    setMessages(prev => prev.map(message => {
      if (message.id !== messageId || !message.weeklyPlanData) return message;
      return {
        ...message,
        weeklyPlanData: {
          ...message.weeklyPlanData,
          outfits: { ...message.weeklyPlanData.outfits, [dateKey]: updated },
        },
      };
    }));
    if (sourceMessage?.weeklyPlanData?.savedDays[dateKey]) {
      syncApprovedPlannerOutfit(dateKey, updated);
    }
  }, [syncApprovedPlannerOutfit]);

  const handleSwapSingleOutfitItem = useCallback((messageId: string, itemIndex: number, newItem: OutfitItem) => {
    haptics.tap();
    // Record swap for taste profile (side effect runs in event scope, not in setState updater)
    const sourceItems = messagesRef.current.find(m => m.id === messageId)?.outfitData?.items;
    const originalItem = sourceItems?.[itemIndex];
    if (originalItem) {
      useFeedbackStore.getState().recordSwap({
        originalName: originalItem.name,
        replacementName: newItem.name,
        timestamp: Date.now(),
      });
    }
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.outfitData) return msg;
      const items = [...msg.outfitData.items];
      if (itemIndex >= items.length) items.push(newItem);
      else items[itemIndex] = newItem;
      const validation = validateOutfit(items);
      return {
        ...msg,
        outfitData: {
          ...msg.outfitData,
          items,
          missingSlots: validation.missingSlots.length ? validation.missingSlots : undefined,
          clashWarning: validation.clashWarning ?? undefined,
          duplicateSlots: validation.duplicateSlots.length ? validation.duplicateSlots : undefined,
        },
      };
    }));
  }, []);

  const handleRemoveSingleOutfitItem = useCallback((messageId: string, itemIndex: number) => {
    setMessages(prev => prev.map(message => {
      if (message.id !== messageId || !message.outfitData) return message;
      const items = message.outfitData.items.filter((_, index) => index !== itemIndex);
      const validation = validateOutfit(items);
      return {
        ...message,
        outfitData: {
          ...message.outfitData,
          items,
          missingSlots: validation.missingSlots.length ? validation.missingSlots : undefined,
          clashWarning: validation.clashWarning ?? undefined,
          duplicateSlots: validation.duplicateSlots.length ? validation.duplicateSlots : undefined,
        },
      };
    }));
  }, []);

  // Save a single day to planner
  const handleSaveDayToPlanner = useCallback((messageId: string, dateKey: string, quiet = false) => {
    // Side effects run in event scope, not in setState updater (keeps updater pure)
    const planData = messagesRef.current.find(m => m.id === messageId)?.weeklyPlanData;
    const outfit = planData?.outfits[dateKey];
    // An outfit with no items (gap, rotation-emptied or uniform day) is never saved,
    // and a saved day is not re-saved: that would reset its wear answer and repeat feedback.
    if (!outfit || outfit.items.length === 0 || planData?.savedDays[dateKey]) return;
    syncApprovedPlannerOutfit(dateKey, outfit);
    if (!quiet) haptics.success();
    // Record save feedback for taste profile
    useFeedbackStore.getState().recordSave({
      itemNames: outfit.items.map(i => i.name),
      timestamp: Date.now(),
      colors: outfit.items.flatMap(i => {
        const wi = wardrobeItemsRef.current.find(
          w => (i.wardrobeItemId && w.id === i.wardrobeItemId) || w.name.toLowerCase() === i.name.toLowerCase()
        );
        const c = wi?.style_attributes?.categorization?.colors;
        return c?.primary ? [c.primary] : [];
      }),
      // Real style descriptors from item metadata, not rationale fragments
      styles: outfit.items.flatMap(i => {
        const wi = wardrobeItemsRef.current.find(
          w => (i.wardrobeItemId && w.id === i.wardrobeItemId) || w.name.toLowerCase() === i.name.toLowerCase()
        );
        return wi?.style_attributes?.categorization?.styles?.slice(0, 2) ?? [];
      }),
      occasions: outfit.occasions,
    });
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.weeklyPlanData) return msg;
      return { ...msg, weeklyPlanData: markDaySaved(msg.weeklyPlanData, dateKey) };
    }));
  }, [syncApprovedPlannerOutfit]);

  /** Drops a saved day's "Try another look" draft and shows the saved look again (the planner never changed). */
  const handleKeepSavedLook = useCallback((messageId: string, dateKey: string) => {
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.weeklyPlanData) return msg;
      return { ...msg, weeklyPlanData: keepSavedLook(msg.weeklyPlanData, dateKey) };
    }));
  }, []);

  // Open the day chooser for a single outfit card
  const handleSaveOutfitToPlanner = useCallback((messageId: string) => {
    setSavingOutfitMessageId(messageId);
  }, []);

  // Persist the outfit to the chosen day
  const handleSaveOutfitToDate = useCallback((dateKey: string) => {
    const messageId = savingOutfitMessageId;
    if (!messageId) return;
    const planner = usePlannerStore.getState();
    if (planner.isHydrating || !planner.activeUserId) return;
    if (dateKey < plannerDateUtils.formatDateKey(new Date())) return;
    if (planner.days[dateKey]?.outfit?.items.length) {
      Alert.alert('Already planned', 'This day already has an outfit. Please choose another date.');
      return;
    }
    setSavingOutfitMessageId(null);
    const outfitData = messagesRef.current.find(m => m.id === messageId)?.outfitData;
    if (outfitData) {
      syncApprovedPlannerOutfit(dateKey, outfitData);
      haptics.success();
    }
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.outfitData) return msg;
      return { ...msg, outfitSaved: true };
    }));
  }, [savingOutfitMessageId, syncApprovedPlannerOutfit]);

  const sendChatMessage = useCallback(async (
    rawText: string,
    options: {
      attachment?: { uri: string; url?: string } | null;
      visionAnalysis?: VisionAnalysisResult | null;
      skipSearch?: boolean;
      extraContext?: string;
      preRenderedUserMessage?: ChatMessage;
      preRenderedSessionId?: string | null;
    } = {}
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed || isTyping) return;

    const attachmentRef = options.attachment ?? null;
    const visionRef = options.visionAnalysis ?? null;

    const messageId = options.preRenderedUserMessage?.id ?? Date.now().toString();
    const userMessage: ChatMessage = options.preRenderedUserMessage ?? {
      id: messageId,
      text: trimmed,
      isUser: true,
      timestamp: new Date(),
      imageAttachment: attachmentRef
        ? {
            url: attachmentRef.url ?? attachmentRef.uri,
            uri: attachmentRef.uri,
            visionAnalysis: visionRef ?? undefined
          }
        : undefined
    };

    if (!options.preRenderedUserMessage) {
      appendMessage(userMessage);
    }

    const activeSessionId = options.preRenderedUserMessage
      ? options.preRenderedSessionId ?? conversationId
      : await persistSessionMessage(userMessage);
    const targetConversationId = activeSessionId || conversationId;

    if (!options.skipSearch && handleShowCommand(trimmed)) {
      return;
    }

    // A clarification is in progress: typed replies advance the slot-filling
    // machine. Off-topic messages exit it and fall through to the normal flow.
    if (!options.skipSearch && shoppingClarification) {
      const step = applyTypedClarificationReply(shoppingClarification, trimmed);
      if (step.kind !== 'exit') {
        ingestUserMessage(trimmed);
        applyClarificationStep(step);
        return;
      }
      setShoppingClarification(null);
    }

    // Deterministic clarify-then-deliver funnel. Whether Gem asks or delivers
    // on a vague opener ("not sure", "something new") is decided here in code —
    // not by the model, which was unreliable at it. A vague message with no
    // direction gets a fixed narrowing question (no model call, no search);
    // once the user agrees to or states a direction, we hand off to delivery.
    if (!options.skipSearch && !visionRef && !attachmentRef) {
      if (isAgreement(trimmed)) {
        // User accepted a proposed direction — deliver from here on.
        vagueTurnsRef.current = 0;
      } else if (isVagueStylingMessage(trimmed)) {
        const funnelPrompt = nextFunnelPrompt(vagueTurnsRef.current);
        if (funnelPrompt) {
          vagueTurnsRef.current += 1;
          ingestUserMessage(trimmed);
          const assistantId = `${Date.now()}-funnel`;
          appendMessage({
            id: assistantId,
            text: funnelPrompt,
            isUser: false,
            timestamp: new Date(),
          });
          void persistSessionMessage({
            id: assistantId,
            text: funnelPrompt,
            isUser: false,
            timestamp: new Date(),
          });
          setTimeout(() => textInputRef.current?.focus(), 120);
          return;
        }
        // Funnel exhausted → fall through and let the model deliver a look.
        vagueTurnsRef.current = 0;
      }
    }

    const shoppingResolution = options.skipSearch
      ? { action: 'inspiration' as const }
      : resolveShoppingSearchIntent(trimmed);

    if (shoppingResolution.action === 'clarify') {
      ingestUserMessage(trimmed);
      applyClarificationStep(
        startShoppingClarification(shoppingResolution.baseItem, shoppingResolution.originalQuery)
      );
      return;
    }

    setIsTyping(true);

    const intentSnapshot = ingestUserMessage(trimmed);
    const intentSummary = buildIntentSummary(intentSnapshot);

    const autoSearch = shoppingResolution.action === 'search';
    const searchTerm = autoSearch ? shoppingResolution.searchQuery : trimmed;
    const expectedResponseKind = autoSearch ? 'search' : classifyExpectedResponseKind(trimmed, false);

    if (autoSearch) {
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, isSearching: true } : msg));
    }

    let searchResults: SearchResult[] = [];
    let searchResponse: SearchResponse | null = null;
    if (autoSearch) {
      searchResponse = await runSearch(searchTerm, { limit: SEARCH_RESULT_POOL_SIZE });
      searchResults = searchResponse?.results ?? [];

      if (searchResults.length) {
        updateOutfitItem('primary', {
          status: 'suggested',
          query: searchTerm
        });
      }
    }

    try {
      const outgoingText = searchTerm;

      // Create a placeholder message for streaming
      const assistantMessageId = `${Date.now()}-assistant`;
      streamingMessageIdRef.current = assistantMessageId;
      if (expectedResponseKind !== 'search') {
        setLoadingState({ kind: expectedResponseKind });
      }

      const streamingPlaceholder: ChatMessage = {
        id: assistantMessageId,
        text: '',
        isUser: false,
        timestamp: new Date(),
        imageAttachment: attachmentRef && visionRef
          ? {
              url: attachmentRef.url ?? attachmentRef.uri,
              uri: attachmentRef.uri,
              visionAnalysis: visionRef
            }
          : undefined,
        searchResults,
        visibleSearchResultCount: searchResults.length ? Math.min(searchResults.length, INITIAL_VISIBLE_RESULTS) : undefined,
        showSearchFeedback: false,
        searchFeedbackGiven: false,
        expectedResponseKind
      };
      appendMessage(streamingPlaceholder);

      // Merge intent summary + wardrobe context + any extra context (weather, occasion, etc.)
      // Free-form chat gets the same rich, id-tagged wardrobe grounding the
      // weekly planner uses — so Gem builds from what the user actually owns.
      const [wardrobeSummary, gemMemory, signatureStyle] = await Promise.all([
        user?.id ? wardrobeContextService.getRichSummary(user.id, { allowedGenders }).catch(() => null) : null,
        user?.id ? gemMemoryService.getMemory(user.id).catch(() => null) : null,
        user?.id ? signatureStyleService.get(user.id).catch(() => null) : null,
      ]);
      const fullContext = [
        personalizationProfile.summary,
        gemMemoryService.formatForContext(gemMemory),
        signatureStyleContext(signatureStyle),
        intentSummary,
        // Concrete style guidance when the user named a style (e.g. what
        // "quiet luxury" actually means: palette, fabrics, footwear, avoid).
        buildStyleDnaContext(trimmed),
        visionRef ? formatAttachedItemContext(visionRef) : null,
        formatSelectedStyleContext(selectedStyleContext),
        visionRef ? 'Attached-item styling response format: return 2-4 outfit ideas. Each idea must have a short heading ending with ":" followed by one item per line. Do not write paragraphs between the heading and item lines.' : null,
        // Only when there's no attached item — the attached-item format above
        // owns that case, and two competing format directives produce hybrid output.
        !visionRef && expectedResponseKind === 'regular'
          ? 'When giving styling advice with two or more distinct options/looks/palettes, format each as a short heading line ending with ":" (e.g. "Smart Casual Look:") followed by "Label: value" lines (e.g. "Top: white oxford shirt", "Bottom: navy chinos", "Shoes: brown loafers"). Use real color names where relevant. Keep a one-sentence intro before the options and an optional one-sentence closer. For a single quick answer, reply normally in 1-3 sentences.'
          : null,
        // Wardrobe-first-then-suggest rule for free-form chat, placed right
        // before the wardrobe list it governs. Skipped for attached-item flows
        // (which own their own format directive above).
        !visionRef && wardrobeSummary ? buildOwnershipDirective('chat') : null,
        wardrobeSummary,
        options.extraContext
      ].filter(Boolean).join('\n\n');

      // Conversation history from the in-memory transcript, so the model
      // always has context even if the DB re-fetch by id comes back empty
      // (the cause of Gem re-greeting a follow-up). Exclude the empty streaming
      // placeholder; the in-flight user turn is de-duplicated downstream.
      const priorHistory = messagesRef.current
        .filter(msg => msg.id !== assistantMessageId && (msg.text ?? '').trim().length > 0)
        .map(msg => ({ role: msg.isUser ? ('user' as const) : ('assistant' as const), content: msg.text }));

      // Stream response — tokens flow in real-time
      const response = await aiStylistService.sendStreamingMessage(
        {
          message: outgoingText,
          userId: user?.id || 'anonymous',
          conversationId: targetConversationId ?? undefined,
          visionContext: visionRef || undefined,
          contextSummary: fullContext || undefined,
          userPreferences: aiUserPreferences,
          history: priorHistory,
        },
        (_chunk, accumulated) => {
          // Card-bound kinds render their result as a card, not streamed bubble
          // text — keep the skeleton/status up and suppress raw text flashes.
          if (expectedResponseKind === 'outfit' || expectedResponseKind === 'weekly_plan') return;
          // First real token: swap the status indicator for streaming text.
          setLoadingState(null);
          // Update the streaming message in-place. Sanitize so raw [w:]/[s:]
          // tag syntax (including a half-streamed trailing tag) never flashes;
          // the finalized message re-renders with real tappable chips.
          const streamedText = sanitizeStreamingText(accumulated);
          setMessages(prev =>
            prev.map(msg =>
              msg.id === assistantMessageId
                ? { ...msg, text: streamedText }
                : msg
            )
          );
          requestAnimationFrame(() => scrollToBottom(false));
        }
      );

      streamingMessageIdRef.current = null;
      setLoadingState(null);

      if (!response.success) {
        throw new Error(getChatFailureMessage(response));
      }

      const responseText = response.message;
      // Strip tags for intent analysis (the UI renders tags as chips)
      const plainText = stripItemTags(responseText);
      const assistantIntent = ingestAssistantMessage(plainText);
      const assistantSummary = buildIntentSummary(assistantIntent);

      if (user?.id && plainText) {
        void gemMemoryService.recordExchange(user.id, trimmed, plainText);
      }

      const { cleanedText, suggestions: styleSuggestions } = parseStyleSuggestions(responseText);
      const attachedStylePlanner = !!visionRef && styleSuggestions.length > 0;
      const defaultText = searchResults.length
        ? buildSearchIntro(searchTerm, searchResults)
        : attachedStylePlanner
          ? ''
          : cleanedText || responseText;
      const introText = defaultText;

      const fashionSuggestions = response.fashionSuggestions || [];
      const structuredRecommendations = response.recommendations || [];
      const adviceAnswerCandidate = !searchResults.length && !attachedStylePlanner && !styleSuggestions.length && expectedResponseKind === 'regular'
        ? parseAdviceAnswer(cleanedText || responseText)
        : null;

      let followUpSearchTerm: string | undefined;
      if (!attachedStylePlanner && !autoSearch && !searchResults.length) {
        if (fashionSuggestions.length) {
          // Strip tag syntax so it isn't sent as a query or shown in intro copy.
          followUpSearchTerm = stripItemTags(fashionSuggestions[0]?.searchTerm ?? '').trim() || undefined;
        }

        if (!followUpSearchTerm && structuredRecommendations.length) {
          const primaryRecommendation = structuredRecommendations[0];
          const suggestionTerm = [primaryRecommendation.brand, primaryRecommendation.name]
            .filter(Boolean)
            .join(' ')
            .trim();
          followUpSearchTerm = stripItemTags(suggestionTerm).trim() || undefined;
        }
      }

      if (followUpSearchTerm) {
        updateOutfitItem('primary', {
          status: 'suggested',
          query: followUpSearchTerm
        });
      }

      // Detect if this is a weekly plan response and enrich immediately
      const isWeeklyPlan = isWeeklyPlanResponse(responseText);
      let weeklyPlanData: ChatMessage['weeklyPlanData'] = undefined;

      if (isWeeklyPlan) {
        const planStartDate = computePlanStartDate(new Set(Object.keys(usePlannerStore.getState().days)));
        const parsed = parseWeeklyPlan(responseText, planStartDate);
        if (parsed) {
          // Ensure wardrobe cache is populated
          if (wardrobeItemsRef.current.length === 0 && user?.id) {
            try {
              wardrobeItemsRef.current = filterWardrobeByGender(await searchItemToWardrobeService.getWardrobeItems(user.id));
            } catch { /* non-critical */ }
          }
          // Enrich wardrobe items with real images
          if (wardrobeItemsRef.current.length > 0) {
            for (const dk of Object.keys(parsed.outfits)) {
              parsed.outfits[dk].items = enrichOutfitItems(parsed.outfits[dk].items, wardrobeItemsRef.current);
            }
          }
          for (const dk of Object.keys(parsed.outfits)) {
            const validation = validateOutfit(parsed.outfits[dk].items);
            parsed.outfits[dk].missingSlots = validation.missingSlots.length ? validation.missingSlots : undefined;
            parsed.outfits[dk].clashWarning = validation.clashWarning ?? undefined;
            parsed.outfits[dk].duplicateSlots = validation.duplicateSlots.length ? validation.duplicateSlots : undefined;
          }
          weeklyPlanData = { outfits: parsed.outfits, savedDays: {} };
        }
      }

      // Detect single-outfit suggestion (has item chips but is not a weekly plan)
      let outfitData: ChatMessage['outfitData'] = undefined;
      if (!isWeeklyPlan && hasItemChips(responseText)) {
        const chips = extractAllChips(responseText);
        if (chips.length >= 2) {
          // Extract a title from the intro text (first line before chips)
          const firstLine = introText.split('\n')[0]
            .replace(/[:.]$/, '')
            .replace(/^(to |i |here|for ).*?(recommend|suggest|assemble|put together)/i, '')
            .trim();
          const outfitName = firstLine.length > 3 && firstLine.length < 60
            ? firstLine : 'Suggested Outfit';

          const outfit = buildOutfitFromChips(chips, outfitName);

          // Enrich wardrobe items
          if (wardrobeItemsRef.current.length === 0 && user?.id) {
            try {
              wardrobeItemsRef.current = filterWardrobeByGender(await searchItemToWardrobeService.getWardrobeItems(user.id));
            } catch { /* non-critical */ }
          }
          if (wardrobeItemsRef.current.length > 0) {
            outfit.items = enrichOutfitItems(outfit.items, wardrobeItemsRef.current);
          }
          const validation = validateOutfit(outfit.items);
          outfit.missingSlots = validation.missingSlots.length ? validation.missingSlots : undefined;
          outfit.clashWarning = validation.clashWarning ?? undefined;
          outfit.duplicateSlots = validation.duplicateSlots.length ? validation.duplicateSlots : undefined;

          outfitData = outfit;
        }
      }

      // Determine text to show: hide raw text if we have outfit cards
      const hasOutfitCards = (isWeeklyPlan && weeklyPlanData) || outfitData;
      const shouldUseAdviceCards = !!adviceAnswerCandidate && !hasOutfitCards && !followUpSearchTerm;

      // Finalize the streaming message with all metadata
      setMessages(prev =>
        prev.map((msg): ChatMessage => {
          if (msg.id !== assistantMessageId) return msg;
          return {
            ...msg,
            // Outfit messages show the card — keep the full intro (tags stripped)
            // and let the render-time Show more/less toggle handle length, rather
            // than hard-truncating to 2 lines with no way to expand.
            text: hasOutfitCards
              ? stripItemTags(introText).split('\n').filter(l => l.trim()).join('\n').trim()
              : introText,
            originalText: responseText,
            fashionSuggestions,
            adviceAnswer: shouldUseAdviceCards ? adviceAnswerCandidate ?? undefined : undefined,
            stylingTips: response.stylingTips,
            recommendations: structuredRecommendations,
            currentSearchTerm: autoSearch ? searchTerm : followUpSearchTerm,
            isSearching: !!followUpSearchTerm && !searchResults.length,
            showSearchFeedback: searchResults.length > 0,
            searchFeedbackGiven: false,
            awaitingComplementaryResponse: false,
            complementarySuggestionsVisible: false,
            complementarySuggestions: (response.complementarySuggestions as any) || [],
            nextStartIndex: searchResponse?.hasMore ? searchResponse.nextStartIndex : undefined,
            resultPresentation: searchResults.length > 0 ? 'visual_grid' : msg.resultPresentation,
            styleSuggestions: styleSuggestions.length ? styleSuggestions : undefined,
            imageAttachment: attachmentRef && visionRef
              ? {
                  url: attachmentRef.url ?? attachmentRef.uri,
                  uri: attachmentRef.uri,
                  visionAnalysis: visionRef
                }
              : msg.imageAttachment,
            isWeeklyPlan,
            planSaved: false,
            weeklyPlanData,
            outfitData,
            outfitSaved: false
          };
        })
      );

      // Enrich suggestion items with web images in the background (non-blocking)
      if (outfitData) {
        enrichSuggestionItemsFromWeb(outfitData.items).then(enrichedItems => {
          setMessages(prev =>
            prev.map(msg => {
              if (msg.id !== assistantMessageId || !msg.outfitData) return msg;
              return { ...msg, outfitData: { ...msg.outfitData, items: enrichedItems } };
            })
          );
        }).catch(() => { /* non-critical */ });
      }

      if (weeklyPlanData) {
        const planRef = weeklyPlanData;
        enrichWeeklyPlanSuggestions(planRef.outfits).then(enrichedOutfits => {
          setMessages(prev => prev.map(msg => {
            if (msg.id !== assistantMessageId || !msg.weeklyPlanData) return msg;
            return { ...msg, weeklyPlanData: { ...msg.weeklyPlanData, outfits: mergeEnrichedOutfits(msg.weeklyPlanData.outfits, enrichedOutfits) } };
          }));
        }).catch(() => { /* non-critical */ });
      }

      void persistSessionMessage({
        id: assistantMessageId,
        text: stripItemTags(introText),
        isUser: false,
        timestamp: new Date(),
        currentSearchTerm: autoSearch ? searchTerm : followUpSearchTerm,
        showSearchFeedback: searchResults.length > 0,
        isWeeklyPlan,
        weeklyPlanData,
        outfitData,
        adviceAnswer: shouldUseAdviceCards ? adviceAnswerCandidate ?? undefined : undefined,
      });

      if (response.conversationId && isUuid(response.conversationId)) {
        setConversationId(response.conversationId);
      }

      const resolvedSessionId =
        (response.conversationId && isUuid(response.conversationId) ? response.conversationId : null)
        || targetConversationId;

      if (resolvedSessionId) {
        void chatSessionService.updateSession({
          sessionId: resolvedSessionId,
          userContext: buildSessionUserContext({
            contextSummary: fullContext || undefined,
            lastIntentSummary: intentSummary || undefined,
            assistantIntentSummary: assistantSummary || undefined,
            lastSearchQuery: autoSearch ? searchTerm : followUpSearchTerm || undefined,
          })
        });
      }

      if (followUpSearchTerm) {
        // Post-response secondary search: the send flow's finally clears
        // loadingState synchronously, so drive this via the message's own
        // isSearching flag inside refreshSearchResults rather than the footer.
        void refreshSearchResults(assistantMessageId, followUpSearchTerm, {
          markFeedbackGiven: false
        });
      }

      if (assistantSummary) {
        console.log('Updated intent summary:', assistantSummary);
      }
    } catch (error: any) {
      console.error('Chat error', error);
      streamingMessageIdRef.current = null;
      setLoadingState(null);
      appendMessage({
        id: `${Date.now()}-error`,
        text: getChatFailureMessage(error),
        isUser: false,
        timestamp: new Date(),
        isError: true
      });
    } finally {
      setIsTyping(false);
      // Guaranteed clear: no exit path may leave a stuck status/skeleton.
      setLoadingState(null);
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, isSearching: false } : msg));
    }
  }, [aiUserPreferences, appendMessage, applyClarificationStep, buildSessionUserContext, conversationId, filterWardrobeByGender, handleShowCommand, ingestAssistantMessage, ingestUserMessage, isTyping, personalizationProfile.summary, persistSessionMessage, refreshSearchResults, runSearch, scrollToBottom, selectedStyleContext, shoppingClarification, updateOutfitItem, user?.id]);

  useEffect(() => {
    const productContext = route.params?.productContext;
    const tryOnContext = route.params?.tryOnContext;

    const context = productContext || tryOnContext;
    if (!context) {
      return;
    }

    if (context.id && context.id === lastHandledProductIdRef.current) {
      navigation.setParams?.({ productContext: undefined, tryOnContext: undefined });
      return;
    }

    lastHandledProductIdRef.current = context.id || `context-${Date.now()}`;

    const isProductContext = Boolean(productContext);
    const productMeta = isProductContext
      ? {
          name: productContext?.name,
          brand: productContext?.brand,
          price: productContext?.price,
          currency: productContext?.currency,
          imageUrl: productContext?.image,
          url: productContext?.url,
          source: productContext?.source
        }
      : {
          name: tryOnContext?.clothing_item_data?.name || 'this look',
          brand: tryOnContext?.clothing_item_data?.brand,
          price: tryOnContext?.clothing_item_data?.price,
          currency: tryOnContext?.clothing_item_data?.currency,
          imageUrl: tryOnContext?.result_image_url,
          url: undefined,
          source: 'try-on'
        };
    const { name, brand, price, currency, imageUrl, url, source } = productMeta;

    const displayName = [brand, name].filter(Boolean).join(' ');
    const priceLine = typeof price === 'number'
      ? `${currency ?? '$'}${price}`
      : undefined;

    const tryOnDescription = tryOnContext ? summarizeTryOnContext(tryOnContext) : '';

    const quickPrompts = tryOnContext
      ? undefined
      : ['How can I style this?', 'Find similar items', 'Suggest complementary pieces'];

    const contextMessage: ChatMessage = {
      id: `${Date.now()}-context`,
      text: tryOnContext
        ? `${tryOnDescription || 'Here’s the look you just tried on.'}\n\nLet me know how I can help—style it, find complements, or anything else.`
        : (displayName ? `Here’s the piece you tapped:` : 'Here’s the item you opened:'),
      isUser: false,
      timestamp: new Date(),
      productReference: {
        id: context.id,
        name: name,
        brand,
        image: imageUrl,
        price,
        currency,
        source,
        url
      },
      quickPrompts
    };

    appendMessage(contextMessage);

    navigation.setParams?.({ productContext: undefined, tryOnContext: undefined });
  }, [route.params?.productContext, route.params?.tryOnContext, navigation, appendMessage]);

  // Daily Fit widget / try-on push → open the planner on that day so the user
  // sees why the try-on didn't run and how to fix it. Wait for the planner
  // store to finish loading this user: hydration closes the planner, which
  // would otherwise undo the open on a cold launch from the widget.
  const plannerLinkDate = route.params?.plannerDate;
  const plannerLinkFrom = route.params?.from;
  const plannerReadyForUser = usePlannerStore(state => (
    !state.isHydrating && Boolean(user?.id) && state.activeUserId === user?.id
  ));
  useEffect(() => {
    if (!plannerLinkDate || !plannerReadyForUser) return;
    navigation.setParams?.({ plannerDate: undefined, from: undefined });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(plannerLinkDate)) return;
    Keyboard.dismiss();
    openPlanner(plannerDateUtils.parseDateKey(plannerLinkDate), { fromWidget: plannerLinkFrom === 'widget' });
  }, [plannerLinkDate, plannerLinkFrom, plannerReadyForUser, navigation, openPlanner]);

  // ---- Gem agent (Phase 4, behind GEM_AGENT_V2_ENABLED) ----
  // Per-turn bookkeeping keyed by the assistant message id: the user's text
  // (for memory and the fallback), the user message and its persist promise.
  type AgentTurnInfo = { text: string; userMessage: ChatMessage; sessionIdPromise: Promise<string | null> };
  const agentNextTurnRef = useRef<AgentTurnInfo | null>(null);
  const agentTurnsRef = useRef<Map<string, AgentTurnInfo>>(new Map());
  const agentActiveIdRef = useRef<string | null>(null);
  const agentGeminiRef = useRef<GeminiService | null>(null);
  const sendChatMessageRef = useRef(sendChatMessage);
  sendChatMessageRef.current = sendChatMessage;
  const startWeeklyPlanChatRef = useRef<(() => Promise<void>) | null>(null);
  const advanceDayConversationRef = useRef<((from: ChatMessage, next: DayContextSession, userText?: string) => void) | null>(null);

  const stylingJourney = useStylingJourney({
    userId: user?.id,
    gender: onboardingProfile?.gender === 'male' || onboardingProfile?.gender === 'female' ? onboardingProfile.gender : null,
    messages,
    appendMessage,
    persistMessage: persistSessionMessage,
    loadWardrobe: async () => {
      if (!user?.id) return [];
      const items = filterWardrobeByGender(await searchItemToWardrobeService.getWardrobeItems(user.id));
      wardrobeItemsRef.current = items;
      return items;
    },
  });
  resetStylingJourneyRef.current = stylingJourney.reset;

  const agentServices = useMemo(() => createGemAgentServices({
    loadBase: async () => {
      if (!user?.id) throw new Error('Not signed in');
      const loaded = await loadPlannerBase(user.id, onboardingProfile);
      wardrobeItemsRef.current = loaded.base.wardrobeItems;
      return loaded;
    },
    loadMemory: async () => {
      if (!user?.id) return null;
      const [memory, style] = await Promise.all([
        gemMemoryService.getMemory(user.id),
        signatureStyleService.get(user.id).catch(() => null),
      ]);
      return [gemMemoryService.formatForContext(memory), signatureStyleContext(style)].filter(Boolean).join('\n\n') || null;
    },
    search: async (query, limit) => (await runSearch(query, { limit }))?.results ?? null,
    profileSummary: () => personalizationProfile.summary ?? '',
    profileGender: () => onboardingProfile?.gender === 'male' || onboardingProfile?.gender === 'female'
      ? onboardingProfile.gender
      : null,
  }), [onboardingProfile, personalizationProfile.summary, runSearch, user?.id]);

  const agent = useGemAgentTurn({
    userId: user?.id ?? 'anonymous',
    streamTurn: request => {
      agentGeminiRef.current ??= new GeminiService('chat');
      return agentGeminiRef.current.streamTurn(request);
    },
    getMessages: () => messagesRef.current,
    ...agentServices,
    onStart: messageId => {
      const info = agentNextTurnRef.current;
      agentNextTurnRef.current = null;
      if (info) agentTurnsRef.current.set(messageId, info);
      agentActiveIdRef.current = messageId;
      appendMessage({ id: messageId, text: '', isUser: false, timestamp: new Date() });
    },
    onStreamText: (messageId, text) => {
      const streamedText = sanitizeStreamingText(text);
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, text: streamedText } : msg));
      requestAnimationFrame(() => scrollToBottom(false));
    },
    onFinal: (messageId, message) => {
      const info = agentTurnsRef.current.get(messageId);
      agentTurnsRef.current.delete(messageId);
      if (agentActiveIdRef.current === messageId) agentActiveIdRef.current = null;
      // The chat was cleared or replaced while the turn ran: nothing to update.
      const stillShown = messagesRef.current.some(msg => msg.id === messageId);
      if (isEmptyAgentMessage(message)) {
        setMessages(prev => prev.filter(msg => msg.id !== messageId));
        return;
      }
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...message, timestamp: msg.timestamp } : msg));
      if (!stillShown) return;
      void (async () => {
        await info?.sessionIdPromise.catch(() => null);
        await persistSessionMessage(message);
      })();
      if (user?.id && info?.text && message.text.trim()) {
        void gemMemoryService.recordExchange(user.id, info.text, message.text);
      }
      if (message.outfitData && hasSuggestionItems(message)) {
        enrichSuggestionItemsFromWeb(message.outfitData.items).then(enrichedItems => {
          setMessages(prev => prev.map(msg => {
            if (msg.id !== messageId || !msg.outfitData) return msg;
            return { ...msg, outfitData: { ...msg.outfitData, items: enrichedItems } };
          }));
        }).catch(() => { /* non-critical */ });
      }
    },
    onWeekPlanIntake: () => {
      void startWeeklyPlanChatRef.current?.();
    },
    onError: error => {
      // The agent turn failed: drop its placeholder and answer through the existing path.
      console.warn('Gem agent turn failed, using the existing chat path:', error.message);
      const messageId = agentActiveIdRef.current;
      agentActiveIdRef.current = null;
      const info = messageId ? agentTurnsRef.current.get(messageId) : undefined;
      if (messageId) {
        agentTurnsRef.current.delete(messageId);
        setMessages(prev => prev.filter(msg => msg.id !== messageId));
      }
      if (!info) return;
      void (async () => {
        const sessionId = await info.sessionIdPromise.catch(() => null);
        await sendChatMessageRef.current(info.text, {
          preRenderedUserMessage: info.userMessage,
          preRenderedSessionId: sessionId,
        });
      })();
    },
  });

  useEffect(() => {
    setAgentUi(prev => (prev.isRunning === agent.isRunning && prev.statusLabel === agent.statusLabel && prev.activeId === agentActiveIdRef.current)
      ? prev
      : { isRunning: agent.isRunning, statusLabel: agent.statusLabel, activeId: agentActiveIdRef.current });
  }, [agent.isRunning, agent.statusLabel, messages]);

  /** Appends and persists the user's message, then runs an agent turn for it. */
  const sendAgentMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isTyping) return;
    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      text: trimmed,
      isUser: true,
      timestamp: new Date(),
    };
    appendMessage(userMessage);
    agentNextTurnRef.current = { text: trimmed, userMessage, sessionIdPromise: persistSessionMessage(userMessage) };
    void agent.send(trimmed);
  }, [agent.send, appendMessage, isTyping, persistSessionMessage]);

  const handleSend = useCallback(() => {
    const text = inputText.trim();
    if (!text || isTyping || isAnalyzingImage || stylingJourney.busy) return;

    const attachmentRef = attachment ? { ...attachment } : null;
    const visionRef = visionAnalysis ? { ...visionAnalysis } : null;

    setInputText('');

    if (stylingJourney.active) {
      setAttachment(null);
      setVisionAnalysis(null);
      void stylingJourney.reply(text, attachmentRef ? { url: attachmentRef.url ?? attachmentRef.uri, uri: attachmentRef.uri, visionAnalysis: visionRef ?? undefined } : undefined, visionRef ? formatAttachedItemContext(visionRef) : undefined);
      return;
    }

    // A typed answer to "What's <day> for?" plans that day with the user's words.
    const activeDayContextMessage = [...messagesRef.current]
      .reverse()
      .find(message => Boolean(message.dayContextSession));
    if (activeDayContextMessage?.dayContextSession) {
      const userMessage: ChatMessage = { id: Date.now().toString(), text, isUser: true, timestamp: new Date() };
      appendMessage(userMessage);
      void persistSessionMessage(userMessage);
      advanceDayConversationRef.current?.(
        activeDayContextMessage,
        applyDayContextText(activeDayContextMessage.dayContextSession, text),
      );
      return;
    }

    const activeWeeklyContextMessage = [...messagesRef.current]
      .reverse()
      .find(message => Boolean(message.weeklyContextSession));
    if (activeWeeklyContextMessage?.weeklyContextSession) {
      const userMessage: ChatMessage = {
        id: Date.now().toString(),
        text,
        isUser: true,
        timestamp: new Date(),
      };
      appendMessage(userMessage);
      void persistSessionMessage(userMessage);
      const result = applyWeeklyContextText(activeWeeklyContextMessage.weeklyContextSession, text);
      const nextView = getWeeklyContextView(result.session);
      setMessages(previous => previous.map(message => message.id === activeWeeklyContextMessage.id
        ? { ...message, text: nextView.question, weeklyContextSession: result.session }
        : message));
      return;
    }

    if (shouldUseGemAgent({
      enabled: GEM_AGENT_V2_ENABLED && !!user?.id,
      hasAttachment: Boolean(attachmentRef || visionRef),
      hasActiveWeeklyIntake: Boolean(activeWeeklyContextMessage?.weeklyContextSession),
    })) {
      sendAgentMessage(text);
      return;
    }

    void sendChatMessage(text, {
      attachment: attachmentRef,
      visionAnalysis: visionRef
    });
  }, [appendMessage, attachment, inputText, isAnalyzingImage, isTyping, persistSessionMessage, sendAgentMessage, sendChatMessage, user?.id, visionAnalysis, stylingJourney]);

  const formatProductPrice = useCallback((price?: number, currency?: string) => {
    if (price === undefined || price === null) return undefined;
    const symbol = currency || '$';
    return `${symbol}${price.toLocaleString?.() ?? price}`;
  }, []);

  const handleQuickPromptPress = useCallback((message: ChatMessage, prompt: string) => {
    if (stylingJourney.busy) return;
    if (stylingJourney.active && !message.productReference) {
      void stylingJourney.reply(prompt);
      return;
    }
    const product = message.productReference;
    if (!product) {
      if (shouldUseGemAgent({
        enabled: GEM_AGENT_V2_ENABLED && !!user?.id,
        hasAttachment: Boolean(attachment || visionAnalysis),
        hasActiveWeeklyIntake: false,
      })) {
        sendAgentMessage(prompt);
        return;
      }
      sendQuickMessage(prompt);
      return;
    }

    const name = [product.brand, product.name].filter(Boolean).join(' ') || 'this item';

    if (/style/i.test(prompt)) {
      sendChatMessage(`Could you help me style ${name}?`, { skipSearch: true });
      return;
    }

    if (/add a complimentary item|add a complementary item/i.test(prompt)) {
      const cacheKey = `${message.id}-complementary`;
      if (styleSuggestionCache.has(cacheKey)) {
        const targetId = styleSuggestionCache.get(cacheKey);
        const index = messagesRef.current.findIndex(msg => msg.id === targetId);
        if (index !== -1 && flatListRef.current) {
          requestAnimationFrame(() => {
            flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
          });
          return;
        }
        styleSuggestionCache.delete(cacheKey);
      }

      const query = name ? `complementary pieces for ${name}` : 'complementary pieces for this look';
      const intro = name
        ? `Here are complementary pieces to pair with ${name}.`
        : 'Here are complementary pieces you can add to this look.';
      launchSearchFromPrompt(query, intro, {
        enableFeedback: true,
        allowShowMore: false
      }).then(id => {
        if (id) {
          styleSuggestionCache.set(cacheKey, id);
        }
      });
      return;
    }

    if (/dress (?:this|it) up/i.test(prompt)) {
      sendChatMessage(`Can you help me dress up ${name}?`, { skipSearch: true });
      return;
    }

    if (/similar/i.test(prompt)) {
      const query = `${name} similar`; 
      const intro = `Here are pieces similar to ${name}.`;
      launchSearchFromPrompt(query, intro);
      return;
    }

    if (/complementary/i.test(prompt)) {
      const query = `complementary pieces for ${name}`;
      const intro = `Here are complementary pieces to pair with ${name}.`;
      launchSearchFromPrompt(query, intro);
      return;
    }

    sendQuickMessage(prompt);
  }, [attachment, launchSearchFromPrompt, sendAgentMessage, sendChatMessage, sendQuickMessage, user?.id, visionAnalysis, stylingJourney]);

  const handleAdviceOptionPress = useCallback((card: AdviceCard) => {
    const payload = buildAdviceSearchPayload(card);
    if (!payload.query) return;

    void launchSearchFromPrompt(
      payload.query,
      `Here are pieces for ${card.title}.`,
      {
        limit: suggestedItemSearchLimit(payload.itemQueries),
        multiItemQueries: payload.itemQueries.length > 1 ? payload.itemQueries : undefined,
        enableFeedback: true,
        allowShowMore: false,
      }
    );
  }, [launchSearchFromPrompt]);

  const handleStyleSuggestionSearch = useCallback((message: ChatMessage, suggestion: { title: string; items: string[] }) => {
    const resultKey = `${message.id}-${suggestion.title}`;
    if (message.styleSuggestionSearches?.[resultKey]) {
      return;
    }
    const attachedItem = message.imageAttachment?.visionAnalysis;
    const attachedItemName = attachedItem ? getVisionItemTitle(attachedItem) : '';
    const contextName = message.productReference
      ? [message.productReference.brand, message.productReference.name].filter(Boolean).join(' ')
      : attachedItemName;

    const normalizedPrimaryName = message.productReference?.name
      ? message.productReference.name.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase()
      : attachedItemName
        ? attachedItemName.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase()
      : '';

    const filteredItems = suggestion.items.filter(item => {
      const normalizedItem = item.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
      if (!normalizedItem) {
        return false;
      }
      if (!contextName) {
        return true;
      }
      const normalizedContext = contextName.toLowerCase();
      if (normalizedItem === normalizedPrimaryName || normalizedItem.includes(normalizedPrimaryName)) {
        return false;
      }
      return !normalizedItem.includes(normalizedContext);
    });

    const searchQueries = buildStyleSuggestionSearchQueries({
      title: suggestion.title,
      items: filteredItems.length ? filteredItems : suggestion.items,
    });
    if (!searchQueries.length) {
      return;
    }

    if (!message.imageAttachment?.visionAnalysis) {
      const query = [suggestion.title, ...searchQueries].join(' ').replace(/\s+/g, ' ').trim();
      void launchSearchFromPrompt(query, `Here are pieces for ${suggestion.title}.`, {
        limit: suggestedItemSearchLimit(searchQueries),
        multiItemQueries: searchQueries.length > 1 ? searchQueries : undefined,
        enableFeedback: true,
        allowShowMore: false,
      });
      return;
    }

    setMessages(prev => prev.map(msg => (
      msg.id === message.id
        ? {
            ...msg,
            styleSuggestionSearches: {
              ...(msg.styleSuggestionSearches ?? {}),
              [resultKey]: true
            }
          }
        : msg
    )));

    const runGroupedSearch = async () => {
      const groupedResults: NonNullable<ChatMessage['groupedSearchResults']> = [];
      const perItem = Math.max(1, Math.floor((searchQueries.length || suggestion.items.length) / Math.max(searchQueries.length, 1)));

      try {
        for (const itemQuery of searchQueries) {
          const response = await runSearch(itemQuery, { limit: perItem });
          if (response?.results?.length) {
            groupedResults.push({
              query: itemQuery,
              results: response.results.slice(0, perItem)
            });
          }
        }
      } finally {
        setMessages(prev => prev.map(msg => {
          if (msg.id !== message.id) return msg;
          const currentResults = msg.styleSuggestionResults ?? {};
          const currentSearches = { ...(msg.styleSuggestionSearches ?? {}) };
          delete currentSearches[resultKey];
          return {
            ...msg,
            styleSuggestionSearches: Object.keys(currentSearches).length ? currentSearches : undefined,
            styleSuggestionResults: groupedResults.length
              ? {
                  ...currentResults,
                  [resultKey]: { groupedResults }
                }
              : currentResults
          };
        }));
      }
    };

    void runGroupedSearch();
  }, [launchSearchFromPrompt, runSearch]);

  const clearStyleSuggestionResults = useCallback((messageId: string, suggestionTitle: string) => {
    const resultKey = `${messageId}-${suggestionTitle}`;
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.styleSuggestionResults?.[resultKey]) {
        return msg;
      }
      const nextResults = { ...msg.styleSuggestionResults };
      delete nextResults[resultKey];
      return {
        ...msg,
        styleSuggestionResults: Object.keys(nextResults).length ? nextResults : undefined
      };
    }));
  }, []);

  const handleFindExactItem = useCallback(async (message: ChatMessage) => {
    const localUri = message.imageAttachment?.uri;
    if (!localUri || findingExactMatchFor) return;

    setFindingExactMatchFor(message.id);
    const placeholderId = `${Date.now()}-exact-match`;
    appendMessage({
      id: placeholderId,
      text: 'Finding the exact item…',
      isUser: false,
      timestamp: new Date(),
      isSearching: true,
      showsSearchSkeleton: true,
      resultPresentation: 'visual_grid',
    });

    try {
      const { results } = await reverseImageSearchService.searchByImageUri(localUri, user?.id ?? null);
      setMessages(prev => prev.map(msg => (
        msg.id === placeholderId
          ? {
              ...msg,
              text: results.length ? 'Here are the closest matches I found.' : "I couldn't find a close match for that item.",
              isSearching: false,
              showsSearchSkeleton: false,
              searchResults: results,
              visibleSearchResultCount: results.length ? Math.min(results.length, INITIAL_VISIBLE_RESULTS) : undefined,
              resultPresentation: results.length ? 'visual_grid' : undefined,
            }
          : msg
      )));
    } catch (error) {
      setMessages(prev => prev.filter(msg => msg.id !== placeholderId));
      Alert.alert('Find this item', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setFindingExactMatchFor(null);
    }
  }, [appendMessage, findingExactMatchFor, user?.id]);

  const mapGroupedResultsToOutfit = useCallback((title: string, groupedResults: NonNullable<ChatMessage['groupedSearchResults']>): PlannedOutfit => {
    const outfitItems: OutfitItem[] = groupedResults.map((group, index) => {
      const result = group.results[0];
      const numericPrice = result.priceNumeric
        ?? (result.price ? Number(result.price.replace(/[^0-9.]/g, '')) : undefined);
      return {
        id: result.id || `search-result-${index}`,
        name: result.title || group.query,
        image: result.image,
        brand: result.brand,
        price: Number.isFinite(numericPrice) ? numericPrice : undefined,
        source: 'suggestion',
        url: result.url
      };
    });

    return {
      name: title,
      items: outfitItems,
      createdAt: Date.now()
    };
  }, []);

  const openGroupedResultProduct = useCallback((groupedResults: NonNullable<ChatMessage['groupedSearchResults']>, index: number) => {
    const result = groupedResults[index]?.results[0];
    if (result) {
      handleProductPreview(result);
    }
  }, [handleProductPreview]);

  const selectStyleSuggestion = useCallback((messageId: string, title: string, items: string[]) => {
    setSelectedStyleContext(current => (
      current?.messageId === messageId && current.title === title
        ? null
        : { messageId, title, items }
    ));
  }, []);

  const handleSwapStyleItem = useCallback((
    messageId: string,
    title: string,
    itemIndex: number,
    itemName: string,
    itemQuery?: string
  ) => {
    const resultKey = `${messageId}-${title}`;
    const query = (itemQuery || itemName).replace(/\s+/g, ' ').trim();
    if (!query) return;

    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId) return msg;
      return {
        ...msg,
        styleSuggestionSwapResults: {
          ...(msg.styleSuggestionSwapResults ?? {}),
          [resultKey]: {
            itemIndex,
            itemName,
            query,
            isSearching: true,
            results: []
          }
        }
      };
    }));

    const runReplacementSearch = async () => {
      const response = await runSearch(query, { limit: 8 });
      const results = response?.results ?? [];

      setMessages(prev => prev.map(msg => {
        if (msg.id !== messageId) return msg;
        const currentSwapResults = msg.styleSuggestionSwapResults ?? {};
        const currentSwap = currentSwapResults[resultKey];
        if (!currentSwap || currentSwap.itemIndex !== itemIndex) {
          return msg;
        }
        return {
          ...msg,
          styleSuggestionSwapResults: {
            ...currentSwapResults,
            [resultKey]: {
              ...currentSwap,
              isSearching: false,
              results
            }
          }
        };
      }));
    };

    void runReplacementSearch();
  }, [runSearch]);

  const applyStyleSuggestionReplacement = useCallback((
    messageId: string,
    title: string,
    itemIndex: number,
    replacement: SearchResult
  ) => {
    const resultKey = `${messageId}-${title}`;
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.styleSuggestionResults?.[resultKey]) {
        return msg;
      }

      const currentResults = msg.styleSuggestionResults[resultKey].groupedResults;
      if (!currentResults[itemIndex]) {
        return msg;
      }

      const nextGroupedResults = currentResults.map((group, index) => (
        index === itemIndex
          ? {
              ...group,
              query: replacement.title || group.query,
              results: [replacement, ...group.results.filter(result => result.id !== replacement.id)]
            }
          : group
      ));
      const nextSwapResults = { ...(msg.styleSuggestionSwapResults ?? {}) };
      delete nextSwapResults[resultKey];

      return {
        ...msg,
        styleSuggestionResults: {
          ...msg.styleSuggestionResults,
          [resultKey]: { groupedResults: nextGroupedResults }
        },
        styleSuggestionSwapResults: Object.keys(nextSwapResults).length ? nextSwapResults : undefined
      };
    }));
  }, []);

  /** Wardrobe, forecast, gender, prefs and taste text shared by the structured planner calls. */
  const loadStructuredPlannerBase = useCallback(async (userId: string) => {
    const loaded = await loadPlannerBase(userId, onboardingProfile);
    wardrobeItemsRef.current = loaded.base.wardrobeItems;
    return loaded;
  }, [onboardingProfile]);

  const generateStructuredWeeklyPlan = useCallback(async (
    messageId: string,
    context: ReturnType<typeof createWeeklyContextSession>['context'],
  ) => {
    if (weeklyPlanLaunchRef.current || isTyping || !user?.id) return;
    weeklyPlanLaunchRef.current = true;
    setIsTyping(true);
    setMessages(prev => prev.map(message => message.id === messageId
      ? { ...message, weeklyContextSession: undefined, isError: false }
      : message));
    // Rotating waiting lines shaped by the user's week; the day being chosen interrupts them.
    const ticker = createWaitingTicker({
      lines: weeklyWaitingLines(context),
      onText: text => setMessages(prev => prev.map(message => message.id === messageId ? { ...message, text } : message)),
    });

    try {
      const { weeklyForecast, plannerDays, base } = await loadStructuredPlannerBase(user.id);
      // The week this intake was for: its chosen days are planned (a chosen saved
      // day is replanned); its other saved days stay and count for rotation.
      const weekPlan = messagesRef.current.find(message => message.id === messageId)?.weekPlan;
      const chosen = new Set(weekPlan?.selected ?? []);
      // Stored outfits with no items are not preserved, so those days get re-planned.
      const preservedOutfits = plannableOutfits(
        Object.fromEntries(Object.entries(plannerDays)
          .filter(([date]) => !chosen.has(date))
          .map(([date, day]) => [date, day.outfit])),
      );
      const dates = weekPlan
        ? weekPlan.dates.filter(date => chosen.has(date) || Boolean(preservedOutfits[date]))
        : undefined;
      const plan = await structuredWeeklyPlannerService.plan({
        ...base,
        context,
        startDate: new Date(),
        ...(dates ? { dates } : {}),
        preservedOutfits,
        onProgress: event => ticker.focus(dayWaitingLine(event.date, context)),
      });
      ticker.stop();
      const outfits = Object.fromEntries(plan.days.map(day => {
        const weather = buildDailyWeatherSnapshot(weeklyForecast, day.date);
        return [day.date, weather ? { ...day.outfit, weather } : day.outfit];
      }));
      const savedDays = Object.fromEntries(
        plan.days.filter(day => Boolean(preservedOutfits[day.date])).map(day => [day.date, true]),
      );
      const weeklyPlanData: NonNullable<ChatMessage['weeklyPlanData']> = {
        outfits,
        savedDays,
        planningContext: context,
      };
      const incompleteCount = countUnplannedDays(plan.days);
      const text = incompleteCount
        ? `I planned the week from your wardrobe. ${incompleteCount} ${incompleteCount === 1 ? 'day has' : 'days have'} honest gaps you can complete with Find or by adding more wardrobe items.`
        : 'I planned your week.';

      setMessages(prev => prev.map(message => message.id === messageId
        ? {
            ...message,
            text,
            isWeeklyPlan: true,
            weeklyPlanData,
            planSaved: false,
          }
        : message));
      void persistSessionMessage({
        id: messageId,
        text,
        isUser: false,
        timestamp: new Date(),
        isWeeklyPlan: true,
        weeklyPlanData,
      });
    } catch (error) {
      ticker.stop();
      console.error('Structured weekly planner error', error);
      setMessages(prev => prev.map(message => message.id === messageId
        ? { ...message, text: getChatFailureMessage(error), isError: true }
        : message));
    } finally {
      ticker.stop();
      weeklyPlanLaunchRef.current = false;
      setIsTyping(false);
    }
  }, [isTyping, loadStructuredPlannerBase, persistSessionMessage, user?.id]);

  const handleTogglePin = useCallback((messageId: string, dateKey: string, itemId: string) => {
    const key = `${messageId}:${dateKey}`;
    haptics.tick();
    setPinnedByDay(prev => {
      const current = prev[key] ?? [];
      const next = current.includes(itemId) ? current.filter(id => id !== itemId) : [...current, itemId];
      return { ...prev, [key]: next };
    });
  }, []);

  /**
   * "Try another look" for one day of a structured plan: re-plans that date
   * against the message's other days, keeping the pieces the user kept, and
   * swaps in a different outfit. A saved day becomes unsaved: the planner keeps
   * the saved outfit until the user saves the new one.
   */
  const handleRegenerateDay = useCallback(async (messageId: string, dateKey: string) => {
    const key = `${messageId}:${dateKey}`;
    const planData = messagesRef.current.find(message => message.id === messageId)?.weeklyPlanData;
    if (!user?.id || !planData?.planningContext) return;
    // Serialized per message: a second card waits until the first run has replaced its outfit.
    if (regeneratingDayByMessageRef.current[messageId]) return;
    regeneratingDayByMessageRef.current[messageId] = dateKey;
    setRegeneratingDayByMessage(prev => ({ ...prev, [messageId]: dateKey }));
    setRegenerateDayNotes(prev => {
      if (!(key in prev)) return prev;
      const { [key]: _cleared, ...rest } = prev;
      return rest;
    });

    try {
      const { weeklyForecast, base } = await loadStructuredPlannerBase(user.id);
      const day = await structuredWeeklyPlannerService.planDay(buildRegenerateInput({
        date: dateKey,
        outfits: planData.outfits,
        base: { ...base, context: planData.planningContext },
        keptItemIds: pinnedByDayRef.current[key],
      }));
      if (day.outfit.items.length === 0) {
        setRegenerateDayNotes(prev => ({ ...prev, [key]: day.outfit.rationale || NO_OTHER_LOOK_RATIONALE }));
        return;
      }
      const weather = buildDailyWeatherSnapshot(weeklyForecast, dateKey);
      const outfit = weather ? { ...day.outfit, weather } : day.outfit;
      // Local state only, like the other weeklyPlanData edits (save, swap,
      // remove): the session store appends messages and has no update path.
      setMessages(prev => prev.map(message => {
        if (message.id !== messageId || !message.weeklyPlanData) return message;
        return { ...message, weeklyPlanData: replaceDayWithDraft(message.weeklyPlanData, dateKey, outfit) };
      }));
    } catch (error) {
      console.error('Try another look failed', error);
      setRegenerateDayNotes(prev => ({ ...prev, [key]: getChatFailureMessage(error) }));
    } finally {
      delete regeneratingDayByMessageRef.current[messageId];
      setRegeneratingDayByMessage(prev => {
        const { [messageId]: _done, ...rest } = prev;
        return rest;
      });
    }
  }, [loadStructuredPlannerBase, user?.id]);

  /**
   * Plans one calendar day ("Plan this day") for what the user said the day is
   * for, against the stored days around it, and shows it as a one-day plan card.
   */
  const generateStructuredDayPlan = useCallback(async (messageId: string, session: DayContextSession) => {
    if (weeklyPlanLaunchRef.current || !user?.id) return;
    weeklyPlanLaunchRef.current = true;
    setIsTyping(true);
    setMessages(prev => prev.map(message => message.id === messageId
      ? { ...message, dayContextSession: undefined, isError: false }
      : message));
    const ticker = createWaitingTicker({
      lines: [dayWaitingLine(session.date, session.context), ...weeklyWaitingLines(session.context)],
      onText: text => setMessages(prev => prev.map(message => message.id === messageId ? { ...message, text } : message)),
    });

    try {
      const { weeklyForecast, plannerDays, base } = await loadStructuredPlannerBase(user.id);
      const preferenceText = [base.preferenceText, dayPlanPreferenceText(session)].filter(Boolean).join('\n') || null;
      // The outfit is built around the pieces Gem named and the user agreed to.
      const agreedIds = session.proposalItemIds ?? [];
      const engineById = new Map(toEngineItems(base.wardrobeItems, base.userGender).map(i => [i.id, i]));
      const coreIds = agreedIds.filter(id => {
        const category = engineById.get(id)?.category;
        return category !== undefined && CORE_CATEGORIES.has(category);
      });
      const { day, missingIds } = await planAgreedDay({
        agreedIds,
        coreIds,
        plan: mustIncludeItemIds => structuredWeeklyPlannerService.planDay(buildPlanThisDayInput({
          base: { ...base, preferenceText },
          date: session.date,
          days: plannerDays,
          context: session.context,
          mustIncludeItemIds,
        })),
      });
      ticker.stop();
      if (day.outfit.items.length === 0) {
        const text = day.outfit.rationale || `I couldn't put together a look for ${dayLabel(session.date)} from your wardrobe.`;
        setMessages(prev => prev.map(message => message.id === messageId ? { ...message, text } : message));
        return;
      }
      const weather = buildDailyWeatherSnapshot(weeklyForecast, session.date);
      const weeklyPlanData: NonNullable<ChatMessage['weeklyPlanData']> = {
        outfits: { [session.date]: weather ? { ...day.outfit, weather } : day.outfit },
        savedDays: {},
        planningContext: session.context,
      };
      const weekday = dayLabel(session.date).split(',')[0];
      const what = occasionWords(session);
      const intro = what === 'the day' || session.occasion === 'surprise-me'
        ? `Here's what I'd wear on ${weekday}.`
        : `Here's what I'd wear for ${what} on ${weekday}.`;
      // Honest when part of the agreed idea could not be used.
      const missingNouns = missingIds.map(id => engineById.get(id)).filter(Boolean).map(i => `the ${nounOf(i!)}`);
      const swapped = missingNouns.length
        ? ` I couldn't make ${missingNouns.join(' and ')} work with the rest on ${weekday}, so I picked something else there.`
        : '';
      const text = `${intro}${swapped} Swap any piece you'd like.`;
      setMessages(prev => prev.map(message => message.id === messageId
        ? { ...message, text, isWeeklyPlan: true, weeklyPlanData, planSaved: false }
        : message));
      void persistSessionMessage({ id: messageId, text, isUser: false, timestamp: new Date(), isWeeklyPlan: true, weeklyPlanData });
    } catch (error) {
      ticker.stop();
      console.error('Plan this day error', error);
      setMessages(prev => prev.map(message => message.id === messageId
        ? { ...message, text: getChatFailureMessage(error), isError: true }
        : message));
    } finally {
      ticker.stop();
      weeklyPlanLaunchRef.current = false;
      setIsTyping(false);
    }
  }, [loadStructuredPlannerBase, persistSessionMessage, user?.id]);

  /** "Plan this day" from the calendar: chat asks what the day is for; the date is already set. */
  const startDayPlanChat = useCallback(async (date: string) => {
    if (weeklyPlanLaunchRef.current || isTyping) return;
    Keyboard.dismiss();
    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      text: `Plan ${dayLabel(date)}.`,
      isUser: true,
      timestamp: new Date(),
    };
    appendMessage(userMessage);
    await persistSessionMessage(userMessage);
    const session = createDayContextSession(date);
    appendMessage({
      id: `${Date.now()}-day-context`,
      text: getDayContextView(session).question,
      isUser: false,
      timestamp: new Date(),
      dayContextSession: session,
    });
  }, [appendMessage, isTyping, persistSessionMessage]);

  const dayPlanRequest = usePlannerStore(state => state.dayPlanRequest);
  const clearDayPlanRequest = usePlannerStore(state => state.clearDayPlanRequest);
  useEffect(() => {
    if (!dayPlanRequest || isTyping) return;
    clearDayPlanRequest();
    void startDayPlanChat(dayPlanRequest);
  }, [clearDayPlanRequest, dayPlanRequest, isTyping, startDayPlanChat]);

  /** Gem writes a direction for the day (grounded in pieces that suit it), then waits for the user's yes. */
  const requestDayDirection = useCallback(async (messageId: string, session: DayContextSession) => {
    if (!user?.id) return;
    setIsTyping(true);
    try {
      const { base } = await loadStructuredPlannerBase(user.id);
      const { message: proposal, itemIds } = await proposeDayDirection({
        session,
        wardrobeItems: base.wardrobeItems,
        userGender: base.userGender,
        weather: base.forecastByDate[session.date] ?? null,
      });
      const next = withProposal(session, proposal, itemIds);
      setMessages(prev => prev.map(message => message.id === messageId
        ? { ...message, text: proposal, dayContextSession: next }
        : message));
    } catch (error) {
      console.error('Day direction error', error);
      setMessages(prev => prev.map(message => message.id === messageId
        ? { ...message, text: getChatFailureMessage(error), isError: true, dayContextSession: undefined }
        : message));
    } finally {
      setIsTyping(false);
    }
  }, [loadStructuredPlannerBase, user?.id]);

  /**
   * One turn of the day conversation: the earlier question loses its pills,
   * the user's answer shows as their message (a tap's label; typed text is
   * already shown), and Gem replies in a new message: the next question, a
   * proposed direction, or the planned day.
   */
  const advanceDayConversation = useCallback((from: ChatMessage, next: DayContextSession, userText?: string) => {
    setMessages(prev => prev.map(message => message.id === from.id ? { ...message, dayContextSession: undefined } : message));
    if (userText) {
      const userMessage: ChatMessage = { id: `${Date.now()}-day-answer`, text: userText, isUser: true, timestamp: new Date() };
      appendMessage(userMessage);
      void persistSessionMessage(userMessage);
    }
    const view = getDayContextView(next);
    const id = `${Date.now()}-day-reply`;
    appendMessage({ id, text: view.question, isUser: false, timestamp: new Date(), dayContextSession: next });
    if (view.ready) void generateStructuredDayPlan(id, next);
    else if (view.needsProposal) void requestDayDirection(id, next);
  }, [appendMessage, generateStructuredDayPlan, persistSessionMessage, requestDayDirection]);
  advanceDayConversationRef.current = advanceDayConversation;

  const handleDayContextPillPress = useCallback((message: ChatMessage, pillId: string) => {
    const session = message.dayContextSession;
    if (!session || isTyping) return;
    const pill = getDayContextView(session).pills.find(p => p.id === pillId);
    const next = selectDayContextPill(session, pillId);
    if (!pill || next === session) return;
    advanceDayConversation(message, next, pill.label);
  }, [advanceDayConversation, isTyping]);

  const handleWeeklyContextPillPress = useCallback((message: ChatMessage, pillId: string) => {
    const session = message.weeklyContextSession;
    if (!session || isTyping) return;
    const view = getWeeklyContextView(session);
    if (pillId === 'plan-now') {
      if (view.canPlan) void generateStructuredWeeklyPlan(message.id, session.context);
      return;
    }
    const next = selectWeeklyContextPill(session, pillId);
    const nextView = getWeeklyContextView(next);
    setMessages(prev => prev.map(current => current.id === message.id
      ? { ...current, text: nextView.question, weeklyContextSession: next }
      : current));
  }, [generateStructuredWeeklyPlan, isTyping]);

  const handleWeeklyContextRemove = useCallback((message: ChatMessage, selection: WeeklyContextSelection) => {
    if (!message.weeklyContextSession || isTyping) return;
    const next = removeWeeklyContextSelection(message.weeklyContextSession, selection.key, selection.index);
    const nextView = getWeeklyContextView(next);
    setMessages(prev => prev.map(current => current.id === message.id
      ? { ...current, text: nextView.question, weeklyContextSession: next }
      : current));
  }, [isTyping]);

  /** The usual week questions, for the chosen days of the week. */
  const appendWeeklyIntake = useCallback((weekPlan: { dates: string[]; selected: string[] }) => {
    const session = createWeeklyContextSession();
    appendMessage({
      id: `${Date.now()}-weekly-context`,
      text: getWeeklyContextView(session).question,
      isUser: false,
      timestamp: new Date(),
      weeklyContextSession: session,
      weekPlan,
    });
  }, [appendMessage]);

  /** "Yes, plan those", "Choose days", and the day toggles of a week plan's opening. */
  const handleWeekWindowPillPress = useCallback((message: ChatMessage, pillId: string) => {
    const session = message.weekWindowSession;
    if (!session || isTyping) return;
    const next = selectWeekWindowPill(session, pillId);
    if (next === session) return;
    const label = getWeekWindowView(session).pills.find(p => p.id === pillId)?.label ?? '';
    if (next.step === 'choose' && session.step === 'choose') {
      // Toggling a day updates the row in place.
      setMessages(prev => prev.map(m => m.id === message.id ? { ...m, weekWindowSession: next } : m));
      return;
    }
    setMessages(prev => prev.map(m => m.id === message.id ? { ...m, weekWindowSession: undefined } : m));
    const answer = next.step === 'done' && session.step === 'choose'
      ? `Plan ${next.selected.length} ${next.selected.length === 1 ? 'day' : 'days'}`
      : label;
    const userMessage: ChatMessage = { id: `${Date.now()}-week-answer`, text: answer, isUser: true, timestamp: new Date() };
    appendMessage(userMessage);
    void persistSessionMessage(userMessage);
    if (next.step === 'choose') {
      appendMessage({
        id: `${Date.now()}-week-choose`,
        text: 'Which days should I plan? Tap a planned day to replan it.',
        isUser: false,
        timestamp: new Date(),
        weekWindowSession: next,
      });
      return;
    }
    appendWeeklyIntake({ dates: next.window.dates, selected: next.selected });
  }, [appendMessage, appendWeeklyIntake, isTyping, persistSessionMessage]);

  const startWeeklyPlanChat = useCallback(async () => {
    if (weeklyPlanLaunchRef.current || isTyping) return;
    Keyboard.dismiss();
    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      text: 'Plan my weekly fits.',
      isUser: true,
      timestamp: new Date(),
    };
    appendMessage(userMessage);
    await persistSessionMessage(userMessage);

    // The week starts at the first day with nothing planned; say what is already planned first.
    const savedDays = usePlannerStore.getState().days;
    const plannedDates = new Set(Object.keys(plannableOutfits(
      Object.fromEntries(Object.entries(savedDays).map(([date, day]) => [date, day.outfit])),
    )));
    const window = findWeekWindow(plannedDates);
    const opening = describeWeekWindow(window);
    if (opening) {
      appendMessage({
        id: `${Date.now()}-week-window`,
        text: opening,
        isUser: false,
        timestamp: new Date(),
        weekWindowSession: createWeekWindowSession(window),
      });
      return;
    }
    appendWeeklyIntake({ dates: window.dates, selected: window.open });
  }, [appendMessage, appendWeeklyIntake, isTyping, persistSessionMessage]);
  startWeeklyPlanChatRef.current = startWeeklyPlanChat;

  const OCCASIONS = useMemo(() => CHAT_OCCASIONS.map(occasion => ({
    ...occasion,
    Icon: OCCASION_ICON_BY_ID[occasion.id]
  })), []);

  // Sends the occasion request with full stylist context. detailSuffix is an
  // optional extra sentence from the detail-chips step (Task 12).
  const sendOccasionRequest = useCallback(async (
    occasion: typeof OCCASIONS[number],
    detailSuffix?: string
  ) => {
    if (isTyping) return;
    setOutfitPicker(null);
    Keyboard.dismiss();

    const promptText = detailSuffix ? `${occasion.prompt} ${detailSuffix}` : occasion.prompt;

    // Instant feedback: render the user message before any network work.
    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      text: promptText,
      isUser: true,
      timestamp: new Date(),
    };
    appendMessage(userMessage);
    const sessionIdPromise = persistSessionMessage(userMessage);

    try {
      // Same context package the weekly planner gets.
      const [weatherSummary, wardrobeSummary] = await Promise.all([
        weatherService.getWeatherSummary().catch(() => null),
        user?.id ? wardrobeContextService.getRichSummary(user.id, { allowedGenders }).catch(() => null) : null,
      ]);
      const tasteProfile = useFeedbackStore.getState().getTasteProfile();
      const todayLabel = new Date().toLocaleDateString(undefined, {
        weekday: 'long', month: 'long', day: 'numeric',
      });

      const contextParts: string[] = [`[Date]\nToday is ${todayLabel}.`];
      if (genderLine) contextParts.push(`[User]\n${genderLine}`);
      if (weatherSummary) contextParts.push(`[Weather]\n${weatherSummary}`);
      if (wardrobeSummary) contextParts.push(`[Wardrobe]\n${wardrobeSummary}`);
      if (tasteProfile) contextParts.push(`[User Preferences]\n${tasteProfile}`);
      contextParts.push(
        'Instructions: Build ONE complete head-to-toe outfit for this occasion: top + bottom (or a dress/one-piece) + footwear, plus outerwear or one accessory when it elevates the look. Use at most one bag and exactly one pair of footwear; never two bottoms. Use the user\'s wardrobe items first and fill gaps with suggestions. Use [w:Item Name] for wardrobe items and [s:Item Description] for new suggestions.'
      );

      void sendChatMessage(promptText, {
        skipSearch: true,
        extraContext: contextParts.join('\n\n'),
        preRenderedUserMessage: userMessage,
        preRenderedSessionId: await sessionIdPromise,
      });
    } catch (error) {
      console.error('❌ Occasion request failed:', error);
      appendMessage({
        id: `${Date.now()}-error`,
        text: getChatFailureMessage(error),
        isUser: false,
        timestamp: new Date(),
        isError: true
      });
    }
    setTimeout(() => textInputRef.current?.focus(), 120);
  }, [sendChatMessage, user?.id, isTyping, appendMessage, persistSessionMessage, allowedGenders, genderLine]);

  const handleOccasionSelect = useCallback((occasion: typeof OCCASIONS[number]) => {
    setOccasionStep(occasion);
    setTimeout(() => emptyStateScrollRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  const handleOccasionDetail = useCallback((option: { label: string; promptSuffix: string } | null) => {
    const occasion = occasionStep;
    setOccasionStep(null);
    if (!occasion) return;
    void sendOccasionRequest(occasion, option?.promptSuffix);
  }, [occasionStep, sendOccasionRequest]);

  const openFashionFeed = useCallback(() => {
    Keyboard.dismiss();
    setFashionOpen({ nonce: Date.now() });
  }, []);

  const quickActions = useMemo(() => [
    {
      id: 'wardrobe-shopping',
      title: 'Shop',
      description: 'Find thoughtful additions that work with your wardrobe.',
      image: require('../../../assets/chat-quick-actions/shopping.png'),
      onPress: () => {
        Keyboard.dismiss();
        void stylingJourney.start('shopping');
      }
    },
    {
      id: 'photo-search',
      title: 'Find by photo',
      description: 'Find pieces from social media screenshots or your camera.',
      image: require('../../../assets/chat-quick-actions/photo.png'),
      onPress: () => {
        Keyboard.dismiss();
        navigation.navigate('SearchScreen', { mode: 'search', initialQuery: undefined, photoSearchRequestId: Date.now() });
      }
    },
    {
      id: 'plan-outfits',
      title: 'Plan outfits',
      description: 'Dress for an occasion or plan your week with Gem.',
      image: require('../../../assets/chat-quick-actions/weekly.png'),
      onPress: () => {
        Keyboard.dismiss();
        setOccasionStep(null);
        setOutfitPicker(previous => previous === 'choice' ? null : 'choice');
      }
    },
    {
      id: 'fashion-editorial',
      title: 'Fashion news & trends',
      description: 'Read fashion stories and follow topics you like.',
      image: require('../../../assets/chat-quick-actions/fashion-news.png'),
      onPress: openFashionFeed
    }
  ], [navigation, openFashionFeed, stylingJourney.start]);

  const renderMessage = useCallback(({ item }: { item: ChatMessage }) => {
    if (item.stylingJourney?.ownerUserId && item.stylingJourney.ownerUserId !== user?.id) return null;
    if (item.stylingJourney && !item.isUser) return (
      <JourneyCard
        state={item.stylingJourney}
        text={item.text}
        active={stylingJourney.latestId === item.id}
        busy={stylingJourney.busy || isTyping}
        onAnswer={answer => { void stylingJourney.reply(answer); }}
        onAction={id => { void stylingJourney.action(item, id); }}
        onProduct={handleProductPreview}
        onTryOn={outfit => {
          const params = buildOutfitTryOnParams(outfit.items, Date.now());
          if (params) navigation.navigate('TryOn', params);
        }}
      />
    );
    const shouldTruncate = shouldTruncateMessage(item.text, !!item.isExpanded);
    const contentText = shouldTruncate ? truncateMessage(item.text) : item.text;
    const visibleResults = item.searchResults?.length
      ? item.searchResults.slice(0, item.visibleSearchResultCount ?? item.searchResults.length)
      : [];
    const groupedResults = item.groupedSearchResults?.filter(group => group.results.length > 0) ?? [];

    // Hide empty placeholder messages (streaming not yet started)
    const hasContent = item.text.trim().length > 0
      || item.isWeeklyPlan
      || item.outfitData
      || item.productReference
      || item.quickPrompts?.length
      || item.clarificationChips?.length
      || item.adviceAnswer
      || item.styleSuggestions?.length
      || groupedResults.length > 0
      || visibleResults.length > 0;
    if (!hasContent) return null;

    // Hide the raw streaming text while the skeleton loader is showing
    // (prevents the raw plan markdown from flashing before cards render)
    if (streamingMessageIdRef.current === item.id && loadingState) return null;

    // Weekly plan cards render outside the message bubble
    if (item.isWeeklyPlan && item.weeklyPlanData && !item.isUser) {
      return (
        <WeeklyPlanCollages
          weeklyPlanData={item.weeklyPlanData}
          onEditDay={(dateKey) => setEditingDay({ messageId: item.id, dateKey })}
          onSaveDay={(dateKey) => handleSaveDayToPlanner(item.id, dateKey)}
          onSaveAll={() => {
            // A draft over a saved day is left alone: only its own save replaces the saved look.
            // One buzz for the whole week, not one per day.
            const dates = saveAllDates(item.weeklyPlanData!);
            dates.forEach(dateKey => handleSaveDayToPlanner(item.id, dateKey, true));
            if (dates.length > 0) haptics.success();
          }}
          onSuggestionPress={(outfitItem) => {
            sendQuickMessage(`Find me a ${outfitItem.name}`);
          }}
          onRegenerateDay={item.weeklyPlanData.planningContext
            ? (dateKey) => { void handleRegenerateDay(item.id, dateKey); }
            : undefined}
          regeneratingDate={regeneratingDayByMessage[item.id] ?? null}
          pinnedItemIds={Object.fromEntries(Object.entries(pinnedByDay)
            .filter(([key]) => key.startsWith(`${item.id}:`))
            .map(([key, ids]) => [key.slice(item.id.length + 1), ids]))}
          onTogglePin={(dateKey, itemId) => handleTogglePin(item.id, dateKey, itemId)}
          onKeepSavedLook={(dateKey) => handleKeepSavedLook(item.id, dateKey)}
          onAddOptionalLayer={(dateKey) => handleAddOptionalLayer(item.id, dateKey)}
          dayNotes={Object.fromEntries(Object.entries(regenerateDayNotes)
            .filter(([key]) => key.startsWith(`${item.id}:`))
            .map(([key, note]) => [key.slice(item.id.length + 1), note]))}
        />
      );
    }

    // Single outfit card renders outside the message bubble
    if (item.outfitData && !item.isUser) {
      return (
        <View>
          {item.text.trim() ? (
            <View style={[styles.messageContainer, styles.aiMessage]}>
              <Text style={styles.messageText}>{contentText}</Text>
              {shouldTruncate ? (
                <TouchableOpacity onPress={() => setMessages(prev => prev.map(msg => msg.id === item.id ? { ...msg, isExpanded: !msg.isExpanded } : msg))}>
                  <Text style={styles.showMoreText}>Show {item.isExpanded ? 'less' : 'more'}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
          <View style={{ marginTop: 8 }}>
            <OutfitCollage
              outfit={item.outfitData}
              dateLabel="today"
              whiteBackground
              onCollagePress={() => setEditingSingleOutfit({ messageId: item.id })}
              onSave={() => handleSaveOutfitToPlanner(item.id)}
              isSaved={!!item.outfitSaved}
            />
          </View>
        </View>
      );
    }

    if (item.styleSuggestions?.length && item.imageAttachment?.visionAnalysis && !item.isUser) {
      const pinnedItem = item.imageAttachment.visionAnalysis;
      const pinnedTitle = getVisionItemTitle(pinnedItem);
      const pinnedSubtitle = getVisionItemSubtitle(pinnedItem);

      return (
        <View style={styles.attachedStylePlanner}>
          <View style={styles.attachedStyleHeader}>
            <Image source={{ uri: item.imageAttachment.url }} style={styles.attachedStyleImage} />
            <View style={styles.attachedStyleHeaderText}>
              <Text style={styles.attachedStyleEyebrow}>Styling ideas for</Text>
              <Text style={styles.attachedStyleTitle}>{pinnedTitle}</Text>
              {pinnedSubtitle ? (
                <Text style={styles.attachedStyleSubtitle}>{pinnedSubtitle}</Text>
              ) : null}
              {item.imageAttachment.uri ? (
                <TouchableOpacity
                  style={[
                    styles.findExactItemChip,
                    findingExactMatchFor === item.id && styles.findExactItemChipDisabled,
                  ]}
                  onPress={() => handleFindExactItem(item)}
                  disabled={findingExactMatchFor === item.id}
                  accessibilityRole="button"
                  accessibilityLabel="Find this exact item"
                >
                  {findingExactMatchFor === item.id ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <SearchIcon size={15} color={colors.primary} />
                  )}
                  <Text style={styles.findExactItemChipText}>Find this exact item</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          <View style={styles.attachedStyleSuggestionList}>
            {item.styleSuggestions.map((suggestion, suggestionIndex) => {
              const resultKey = `${item.id}-${suggestion.title}`;
              const suggestionResults = item.styleSuggestionResults?.[resultKey]?.groupedResults;
              const isSuggestionSearching = !!item.styleSuggestionSearches?.[resultKey];
              const suggestionPieces = suggestion.items.filter(piece => {
                const normalizedPiece = piece.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
                const normalizedPinned = pinnedTitle.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
                return normalizedPiece && normalizedPiece !== normalizedPinned && !normalizedPiece.includes(normalizedPinned);
              });

              if (suggestionResults?.length) {
                const outfit = mapGroupedResultsToOutfit(suggestion.title, suggestionResults);
                const resultPieces = outfit.items.map(outfitItem => outfitItem.name);
                const isResultSelected = selectedStyleContext?.messageId === item.id && selectedStyleContext.title === suggestion.title;
                const swapResults = item.styleSuggestionSwapResults?.[resultKey];
                return (
                  <View key={`${item.id}-attached-style-result-${suggestion.title}-${suggestionIndex}`} style={styles.attachedStyleResultCard}>
                    <TouchableOpacity
                      style={styles.attachedStyleResultClose}
                      onPress={() => clearStyleSuggestionResults(item.id, suggestion.title)}
                      accessibilityRole="button"
                      accessibilityLabel={`Close search results for ${suggestion.title}`}
                    >
                      <X size={16} color={colors.text.primary} />
                    </TouchableOpacity>
                    <View style={styles.attachedStyleCollageFrame}>
                      <OutfitCollage
                        outfit={outfit}
                        dateLabel="search"
                        compact
                        whiteBackground
                        onItemPress={(_outfitItem, index) => openGroupedResultProduct(suggestionResults, index)}
                        onItemSwap={(outfitItem, index) => handleSwapStyleItem(
                          item.id,
                          suggestion.title,
                          index,
                          outfitItem.name,
                          suggestionResults[index]?.query
                        )}
                      />
                      <TouchableOpacity
                        style={[styles.attachedStyleResultSelect, isResultSelected && styles.attachedStyleResultSelectActive]}
                        onPress={() => selectStyleSuggestion(item.id, suggestion.title, resultPieces)}
                        accessibilityRole="button"
                        accessibilityLabel={`${isResultSelected ? 'Unselect' : 'Select'} ${suggestion.title}`}
                      >
                        <Check size={17} color={isResultSelected ? '#fff' : colors.text.primary} />
                      </TouchableOpacity>
                    </View>
                    {swapResults ? (
                      <View style={styles.attachedStyleReplacementPanel}>
                        <Text style={styles.attachedStyleReplacementTitle}>
                          Choose replacement for "{swapResults.itemName}"
                        </Text>
                        {swapResults.isSearching ? (
                          <View style={styles.attachedStyleReplacementLoading}>
                            <ActivityIndicator size="small" color={colors.text.secondary} />
                            <Text style={styles.attachedStyleReplacementLoadingText}>Searching...</Text>
                          </View>
                        ) : swapResults.results.length ? (
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.attachedStyleReplacementList}
                          >
                            {swapResults.results.map(replacement => (
                              <TouchableOpacity
                                key={replacement.id}
                                style={styles.attachedStyleReplacementCard}
                                onPress={() => applyStyleSuggestionReplacement(
                                  item.id,
                                  suggestion.title,
                                  swapResults.itemIndex,
                                  replacement
                                )}
                                activeOpacity={0.82}
                                accessibilityRole="button"
                                accessibilityLabel={`Use ${replacement.title} as replacement`}
                              >
                                {replacement.image ? (
                                  <Image source={{ uri: replacement.image }} style={styles.attachedStyleReplacementImage} resizeMode="contain" />
                                ) : (
                                  <View style={styles.attachedStyleReplacementImageFallback} />
                                )}
                                <Text style={styles.attachedStyleReplacementName} numberOfLines={1}>{replacement.title}</Text>
                                {replacement.price ? (
                                  <Text style={styles.attachedStyleReplacementPrice} numberOfLines={1}>{replacement.price}</Text>
                                ) : null}
                              </TouchableOpacity>
                            ))}
                          </ScrollView>
                        ) : (
                          <Text style={styles.attachedStyleReplacementEmpty}>No replacements found. Try another item.</Text>
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              }

              return (
                <View key={`${item.id}-attached-style-${suggestion.title}-${suggestionIndex}`} style={styles.attachedStyleSuggestionCard}>
                  <View style={styles.attachedStyleSuggestionHeader}>
                    <Text style={styles.attachedStyleSuggestionTitle}>{suggestion.title}</Text>
                    <TouchableOpacity
                      style={[styles.attachedStyleSearchButton, isSuggestionSearching && styles.attachedStyleSearchButtonDisabled]}
                      onPress={() => handleStyleSuggestionSearch(item, suggestion)}
                      disabled={isSuggestionSearching}
                      accessibilityRole="button"
                      accessibilityLabel={`Search pieces for ${suggestion.title}`}
                    >
                      {isSuggestionSearching ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <SearchIcon size={16} color="#fff" />
                      )}
                      <Text style={styles.attachedStyleSearchText}>{isSuggestionSearching ? 'Searching' : 'Search'}</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={styles.attachedStyleItems}>
                    <View style={styles.attachedStylePinnedRow}>
                      <View style={styles.attachedStylePinnedDot} />
                      <Text style={styles.attachedStylePinnedText}>{pinnedTitle}</Text>
                    </View>
                    {suggestionPieces
                      .map((piece, index) => (
                        <View key={`${suggestion.title}-attached-item-${index}`} style={styles.attachedStyleItemRow}>
                          <View style={styles.attachedStyleItemDot} />
	                          <Text style={styles.attachedStyleItemText}>{piece}</Text>
	                        </View>
                      ))}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      );
    }

    if (item.adviceAnswer && !item.isUser) {
      return <AdviceAnswerCards advice={item.adviceAnswer} onOptionPress={handleAdviceOptionPress} />;
    }

    // Skeleton grid while a product search placeholder is still loading
    if (!item.isUser && item.showsSearchSkeleton && item.isSearching && !visibleResults.length && !groupedResults.length) {
      const skeletonIntro = item.text.trim();
      return (
        <View style={styles.visualSearchBlock}>
          {skeletonIntro ? (
            <View style={[styles.messageContainer, styles.aiMessage, styles.visualSearchIntroBubble]}>
              <RichMessageText
                text={skeletonIntro}
                isUser={false}
                onWardrobeItemPress={handleWardrobeChipPress}
                onSuggestionPress={handleSuggestionChipPress}
              />
            </View>
          ) : null}
          <View style={styles.visualResultsGrid}>
            {Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => (
              <SkeletonResultCard
                key={`${item.id}-skeleton-${index}`}
                width={CHAT_RESULT_CARD_WIDTH}
                height={CHAT_RESULT_CARD_HEIGHT}
              />
            ))}
          </View>
        </View>
      );
    }

    if (!item.isUser && item.resultPresentation === 'visual_grid' && visibleResults.length) {
      return (
        <View style={styles.visualSearchBlock}>
          {contentText.trim() ? (
            <View style={[styles.messageContainer, styles.aiMessage, styles.visualSearchIntroBubble]}>
              <RichMessageText
                text={contentText}
                isUser={false}
                isError={item.isError}
                onWardrobeItemPress={handleWardrobeChipPress}
                onSuggestionPress={handleSuggestionChipPress}
              />
            </View>
          ) : null}

          <View style={styles.visualResultsGrid}>
            {visibleResults.map(result => (
              <VisualResultCard
                key={result.id}
                id={result.id}
                title={result.title}
                brand={result.brand}
                price={result.price}
                image={result.image}
                source="web"
                cardWidth={CHAT_RESULT_CARD_WIDTH}
                cardHeight={CHAT_RESULT_CARD_HEIGHT}
                imageResizeMode="contain"
                isLiked={savedSearchItemIds.has(result.id)}
                url={result.url}
                onPress={() => handleProductPreview(result)}
                onTryOn={() => handleTryOn(result)}
                onWardrobe={() => handleAddToWardrobe(result)}
                onLike={() => handleSearchResultLike(result)}
              />
            ))}
            {item.isSearching
              ? Array.from({ length: LOAD_MORE_SKELETON_COUNT }, (_, index) => (
                  <SkeletonResultCard
                    key={`${item.id}-more-skeleton-${index}`}
                    width={CHAT_RESULT_CARD_WIDTH}
                    height={CHAT_RESULT_CARD_HEIGHT}
                  />
                ))
              : null}
          </View>

          {!item.isSearching && ((item.searchResults && item.visibleSearchResultCount !== undefined && item.searchResults.length > item.visibleSearchResultCount) || item.nextStartIndex) ? (
            <TouchableOpacity style={styles.visualShowMoreButton} onPress={() => handleShowMoreInline(item)}>
              <Text style={styles.showMoreButtonText}>Show more</Text>
            </TouchableOpacity>
          ) : null}

          {item.showSearchFeedback && !item.searchFeedbackGiven ? (
            <View style={styles.feedbackPrompt}>
              <Text style={styles.feedbackPromptTitle}>Do you like these?</Text>
              <View style={styles.feedbackButtonsRow}>
                <TouchableOpacity style={styles.feedbackChoiceButton} onPress={() => handleSearchFeedback(item, 'like')}>
                  <ThumbsUp size={16} color={colors.primary} />
                  <Text style={styles.feedbackChoiceText}>Yes</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.feedbackChoiceButton, styles.feedbackSecondaryButton]}
                  onPress={() => handleSearchFeedback(item, 'dislike')}
                >
                  <ThumbsDown size={16} color={colors.text.secondary} />
                  <Text style={styles.feedbackSecondaryText}>Not really</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {item.feedbackAcknowledgement ? (
            <Text style={styles.feedbackAcknowledgementText}>{item.feedbackAcknowledgement}</Text>
          ) : null}

          {item.awaitingComplementaryResponse ? (
            <View style={styles.feedbackPrompt}>
              <Text style={styles.feedbackPromptTitle}>Want me to add a complementary item?</Text>
              <View style={styles.feedbackButtonsRow}>
                <TouchableOpacity style={styles.feedbackChoiceButton} onPress={() => handleComplementaryChoice(item, true)}>
                  <Sparkles size={16} color={colors.primary} />
                  <Text style={styles.feedbackChoiceText}>Yes, please</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.feedbackChoiceButton, styles.feedbackSecondaryButton]}
                  onPress={() => handleComplementaryChoice(item, false)}
                >
                  <X size={16} color={colors.text.secondary} />
                  <Text style={styles.feedbackSecondaryText}>Not now</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      );
    }

    return (
      <View style={[styles.messageContainer, item.isUser ? styles.userMessage : styles.aiMessage]}>
        {item.isUser ? (
          <Text style={[styles.messageText, styles.userMessageText]}>
            {contentText}
          </Text>
        ) : (
          <RichMessageText
            text={contentText}
            isUser={false}
            isError={item.isError}
            onWardrobeItemPress={handleWardrobeChipPress}
            onSuggestionPress={handleSuggestionChipPress}
            reveal={{ animateOnMount: isFreshMessage(item) }}
          />
        )}
        {shouldTruncate && !item.weeklyPlanData && (
          <TouchableOpacity onPress={() => setMessages(prev => prev.map(msg => msg.id === item.id ? { ...msg, isExpanded: !msg.isExpanded } : msg))}>
            <Text style={styles.showMoreText}>Show {item.isExpanded ? 'less' : 'more'}</Text>
          </TouchableOpacity>
        )}

        {item.productReference ? (
          <View style={styles.productReferenceCard}>
            {item.productReference.image ? (
              <Image source={{ uri: item.productReference.image }} style={styles.productReferenceImage} />
            ) : (
              <View style={styles.productReferenceImagePlaceholder} />
            )}
            <View style={styles.productReferenceInfo}>
              {item.productReference.brand ? (
                <Text style={styles.productReferenceBrand}>{item.productReference.brand}</Text>
              ) : null}
              {item.productReference.name ? (
                <Text style={styles.productReferenceName}>{item.productReference.name}</Text>
              ) : null}
              {formatProductPrice(item.productReference.price, item.productReference.currency) ? (
                <Text style={styles.productReferencePrice}>{formatProductPrice(item.productReference.price, item.productReference.currency)}</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {item.weekWindowSession && getWeekWindowView(item.weekWindowSession).pills.length ? (() => {
          const session = item.weekWindowSession;
          const pills = getWeekWindowView(session).pills;
          if (session.step === 'confirm') {
            return (
              <View style={styles.weeklyConfirmationActions}>
                {pills.map(pill => {
                  const isPrimary = pill.id === 'confirm';
                  return (
                    <TouchableOpacity
                      key={`${item.id}-week-${pill.id}`}
                      style={isPrimary ? styles.weeklyPlanNowButton : styles.weeklyKeepPlanningButton}
                      onPress={() => handleWeekWindowPillPress(item, pill.id)}
                      accessibilityRole="button"
                    >
                      <Text style={isPrimary ? styles.weeklyPlanNowText : styles.weeklyKeepPlanningText}>{pill.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            );
          }
          const selected = new Set(session.selected);
          return (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.choiceScroll}
              contentContainerStyle={styles.choiceScrollContent}
            >
              {pills.map(pill => {
                const on = selected.has(pill.id);
                return (
                  <TouchableOpacity
                    key={`${item.id}-week-${pill.id}`}
                    style={[styles.choiceChip, on && styles.choiceChipSelected, pill.id === 'done' && styles.choiceChipDone]}
                    onPress={() => handleWeekWindowPillPress(item, pill.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.choiceChipText, pill.id === 'done' && styles.choiceChipDoneText]}>{pill.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          );
        })() : null}

        {item.dayContextSession && getDayContextView(item.dayContextSession).pills.length ? (() => {
          const session = item.dayContextSession;
          const pills = getDayContextView(session).pills;
          // A proposed direction is a decision: two buttons, like the weekly "Plan now".
          if (session.step === 'proposal') {
            return (
              <View style={styles.weeklyConfirmationActions}>
                {pills.map(pill => {
                  const isPrimary = pill.id === 'accept';
                  return (
                    <TouchableOpacity
                      key={`${item.id}-day-${pill.id}`}
                      style={isPrimary ? styles.weeklyPlanNowButton : styles.weeklyKeepPlanningButton}
                      onPress={() => handleDayContextPillPress(item, pill.id)}
                      accessibilityRole="button"
                    >
                      <Text style={isPrimary ? styles.weeklyPlanNowText : styles.weeklyKeepPlanningText}>{pill.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            );
          }
          return (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.choiceScroll}
              contentContainerStyle={styles.choiceScrollContent}
            >
              {pills.map(pill => (
                <TouchableOpacity
                  key={`${item.id}-day-${pill.id}`}
                  style={styles.choiceChip}
                  onPress={() => handleDayContextPillPress(item, pill.id)}
                  accessibilityRole="button"
                >
                  <Text style={styles.choiceChipText}>{pill.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          );
        })() : null}

        {item.weeklyContextSession ? (() => {
          const contextView = getWeeklyContextView(item.weeklyContextSession);
          const selections = getWeeklyContextSelections(item.weeklyContextSession);
          return (
            <View style={styles.weeklyContextContainer}>
              {selections.length ? (
                <View style={styles.quickPromptRow}>
                  {selections.map((selection, index) => (
                    <TouchableOpacity
                      key={`${item.id}-selected-${selection.key}-${index}`}
                      style={styles.weeklySelectedChip}
                      onPress={() => handleWeeklyContextRemove(item, selection)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${selection.label}`}
                    >
                      <Text style={styles.weeklySelectedText}>{selection.label}</Text>
                      <X size={13} color={colors.text.secondary} />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              {contextView.pills.length ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.choiceScroll}
                  contentContainerStyle={styles.choiceScrollContent}
                >
                  {contextView.pills.map(pill => (
                    <TouchableOpacity
                      key={`${item.id}-weekly-${pill.id}`}
                      style={styles.choiceChip}
                      onPress={() => handleWeeklyContextPillPress(item, pill.id)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.choiceChipText}>{pill.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : null}
              {contextView.actions.length ? (
                <View style={styles.weeklyConfirmationActions}>
                  {contextView.actions.map(action => {
                    const isPrimary = action.id === 'plan-now';
                    return (
                      <TouchableOpacity
                        key={`${item.id}-weekly-action-${action.id}`}
                        style={isPrimary ? styles.weeklyPlanNowButton : styles.weeklyKeepPlanningButton}
                        onPress={() => handleWeeklyContextPillPress(item, action.id)}
                        accessibilityRole="button"
                      >
                        <Text style={isPrimary ? styles.weeklyPlanNowText : styles.weeklyKeepPlanningText}>
                          {action.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })() : null}

        {item.quickPrompts?.length ? (
          <View style={styles.quickPromptRow}>
            {item.quickPrompts.map(prompt => (
              <TouchableOpacity
                key={`${item.id}-prompt-${prompt}`}
                style={styles.quickPromptChip}
                onPress={() => handleQuickPromptPress(item, prompt)}
              >
                <Text style={styles.quickPromptText}>{prompt}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {item.clarificationChips?.length ? (
          <View style={styles.quickPromptRow}>
            {item.clarificationChips.map(chip => (
              <TouchableOpacity
                key={`${item.id}-clarify-${chip.action}-${chip.label}`}
                style={styles.quickPromptChip}
                onPress={() => handleClarificationChipPress(item, chip)}
              >
                <Text style={styles.quickPromptText}>{chip.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {item.styleSuggestions?.length && !item.weeklyPlanData ? (
          <View style={styles.styleSuggestionGroup}>
            {item.styleSuggestions.map(suggestion => (
              <TouchableOpacity
                key={`${item.id}-style-${suggestion.title}`}
                style={styles.styleSuggestionCard}
                onPress={() => handleStyleSuggestionSearch(item, suggestion)}
              >
                <View style={styles.styleSuggestionHeader}>
                  <Text style={styles.styleSuggestionTitle}>{suggestion.title}</Text>
                  <SearchIcon size={16} color={colors.primary} />
                </View>
                <View style={styles.styleSuggestionItems}>
                  {suggestion.items.map((piece, index) => (
                    <Text key={`${suggestion.title}-item-${index}`} style={styles.styleSuggestionItemText}>
                      • {piece}
                    </Text>
                  ))}
                </View>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {visibleResults.length ? (
          <View style={styles.resultsContainer}>
            {visibleResults.map(result => (
              <TouchableOpacity key={result.id} style={styles.resultCard} onPress={() => handleProductPreview(result)}>
                {result.image ? (
                  <Image source={{ uri: result.image }} style={styles.resultImage} />
                ) : (
                  <View style={styles.resultImagePlaceholder} />
                )}
                <View style={styles.resultInfo}>
                  <Text style={styles.resultTitle} numberOfLines={1}>{result.title}</Text>
                  {result.price ? <Text style={styles.resultPrice}>{result.price}</Text> : null}
                </View>
              </TouchableOpacity>
            ))}
            {(item.searchResults && item.visibleSearchResultCount !== undefined && item.searchResults.length > item.visibleSearchResultCount) || item.nextStartIndex ? (
              <TouchableOpacity style={styles.showMoreButton} onPress={() => handleShowMoreInline(item)}>
                <Text style={styles.showMoreButtonText}>Show more</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {item.showSearchFeedback && !item.searchFeedbackGiven && visibleResults.length ? (
          <View style={styles.feedbackPrompt}>
            <Text style={styles.feedbackPromptTitle}>Do you like these?</Text>
            <View style={styles.feedbackButtonsRow}>
              <TouchableOpacity style={styles.feedbackChoiceButton} onPress={() => handleSearchFeedback(item, 'like')}>
                <ThumbsUp size={16} color={colors.primary} />
                <Text style={styles.feedbackChoiceText}>Yes</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.feedbackChoiceButton, styles.feedbackSecondaryButton]}
                onPress={() => handleSearchFeedback(item, 'dislike')}
              >
                <ThumbsDown size={16} color={colors.text.secondary} />
                <Text style={styles.feedbackSecondaryText}>Not really</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {item.feedbackAcknowledgement ? (
          <Text style={styles.feedbackAcknowledgementText}>{item.feedbackAcknowledgement}</Text>
        ) : null}

        {item.awaitingComplementaryResponse ? (
          <View style={styles.feedbackPrompt}>
            <Text style={styles.feedbackPromptTitle}>Want me to add a complementary item?</Text>
            <View style={styles.feedbackButtonsRow}>
              <TouchableOpacity style={styles.feedbackChoiceButton} onPress={() => handleComplementaryChoice(item, true)}>
                <Sparkles size={16} color={colors.primary} />
                <Text style={styles.feedbackChoiceText}>Yes, please</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.feedbackChoiceButton, styles.feedbackSecondaryButton]}
                onPress={() => handleComplementaryChoice(item, false)}
              >
                <X size={16} color={colors.text.secondary} />
                <Text style={styles.feedbackSecondaryText}>Not now</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {item.complementarySuggestions?.length && item.complementarySuggestionsVisible ? (
          <View style={styles.fashionSuggestionRow}>
            {item.complementarySuggestions.map(suggestion => (
              <View key={`${item.id}-comp-${suggestion.searchTerm}`} style={styles.complementarySuggestion}>
                <Text style={styles.complementaryTitle}>{suggestion.searchTerm}</Text>
                {suggestion.context ? (
                  <Text style={styles.complementarySubtitle}>{suggestion.context}</Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
      </View>
    );
  }, [applyStyleSuggestionReplacement, clearStyleSuggestionResults, formatProductPrice, handleAddToWardrobe, handleAdviceOptionPress, handleClarificationChipPress, handleComplementaryChoice, handleProductPreview, handleQuickPromptPress, handleSearchFeedback, handleSearchResultLike, handleShowMoreInline, handleStyleSuggestionSearch, handleSwapStyleItem, handleTryOn, handleWardrobeChipPress, handleSuggestionChipPress, handleRegenerateDay, handleSaveDayToPlanner, handleSaveOutfitToPlanner, handleWeeklyContextPillPress, handleWeeklyContextRemove, handleDayContextPillPress, handleWeekWindowPillPress, mapGroupedResultsToOutfit, openGroupedResultProduct, savedSearchItemIds, selectedStyleContext, selectStyleSuggestion, sendQuickMessage, loadingState, regenerateDayNotes, regeneratingDayByMessage, pinnedByDay, handleTogglePin, handleKeepSavedLook, stylingJourney, isTyping, navigation, user?.id]);

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
          <View style={styles.headerButtonPlaceholder} />
          <View style={styles.headerTitleRow}>
            <Text style={styles.headerTitle}>{chatHeading}</Text>
          </View>
          <View style={styles.headerActions}>
            {messages.length > 0 && (
              <TouchableOpacity
                style={styles.headerButton}
                onPress={openFashionFeed}
                accessibilityRole="button"
                accessibilityLabel="Fashion news & trends"
              >
                <Newspaper size={20} color={colors.text.primary} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.headerButton}
              onPress={() => {
                Keyboard.dismiss();
                openPlanner();
              }}
              accessibilityRole="button"
              accessibilityLabel="Open outfit calendar"
              accessibilityHint="View your planned looks on the calendar"
            >
              <Calendar size={20} color={colors.text.primary} />
            </TouchableOpacity>
            {conversationStarted ? (
              <TouchableOpacity
                style={[styles.headerButton, styles.startNewChatButton]}
                onPress={handleStartNewChat}
                accessibilityRole="button"
                accessibilityLabel="Start a new chat"
                accessibilityHint="Clears the current conversation and opens a fresh chat"
              >
                <Pencil size={20} color={colors.primary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {messages.length === 0 ? (
          <ScrollView
            ref={emptyStateScrollRef}
            contentContainerStyle={[styles.emptyStateContent, { paddingBottom: messageContentPaddingBottom }]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.quickActionsGrid}>
              {quickActions.map(({ id, title, description, image, onPress }) => (
                <TouchableOpacity key={id} style={styles.quickActionCard} onPress={onPress} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={description}>
                  <View style={styles.quickActionImageFrame}>
                    <Image
                      source={image}
                      style={[styles.quickActionImage, id === 'fashion-editorial' && styles.fashionShortcutImage]}
                      resizeMode="contain"
                      accessibilityIgnoresInvertColors
                    />
                  </View>
                  <Text style={styles.quickActionTitle} numberOfLines={2}>{title}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {outfitPicker === 'choice' && (
              <View style={styles.occasionPickerContainer} onLayout={() => emptyStateScrollRef.current?.scrollToEnd({ animated: true })}>
                <Text accessibilityRole="header" style={styles.occasionPickerTitle}>Do you want to dress for an occasion or plan your week?</Text>
                <View style={styles.occasionGrid}>
                  <TouchableOpacity style={styles.outfitChoice} accessibilityRole="button" onPress={() => setOutfitPicker('occasion')}>
                    <Text style={styles.outfitChoiceText}>Dress for an occasion</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.outfitChoice} accessibilityRole="button" onPress={() => {
                    setOutfitPicker(null);
                    void startWeeklyPlanChat();
                  }}>
                    <Text style={styles.outfitChoiceText}>Plan my week</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {outfitPicker === 'occasion' && (
              <View style={styles.occasionPickerContainer} onLayout={() => emptyStateScrollRef.current?.scrollToEnd({ animated: true })}>
                <TouchableOpacity style={styles.outfitPickerBack} accessibilityRole="button" onPress={() => {
                  if (occasionStep) setOccasionStep(null);
                  else setOutfitPicker('choice');
                }}>
                  <Text style={styles.outfitChoiceText}>{occasionStep ? 'Back to occasions' : 'Back to Plan outfits'}</Text>
                </TouchableOpacity>
                {occasionStep ? (
                  <>
                    <Text style={styles.occasionPickerTitle}>{OCCASION_DETAIL_QUESTIONS[occasionStep.id].question}</Text>
                    <View style={styles.occasionGrid}>
                      {OCCASION_DETAIL_QUESTIONS[occasionStep.id].options.map((option) => (
                        <TouchableOpacity
                          key={option.label}
                          style={styles.occasionTile}
                          onPress={() => handleOccasionDetail(option)}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.occasionTileLabel}>{option.label}</Text>
                        </TouchableOpacity>
                      ))}
                      <TouchableOpacity
                        style={styles.occasionTile}
                        onPress={() => handleOccasionDetail(null)}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.occasionTileLabel}>Skip</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : (
                  <>
                    <Text style={styles.occasionPickerTitle}>What's the occasion?</Text>
                    <View style={styles.occasionGrid}>
                      {OCCASIONS.map((occasion) => (
                        <TouchableOpacity
                          key={occasion.id}
                          style={styles.occasionTile}
                          onPress={() => handleOccasionSelect(occasion)}
                          activeOpacity={0.85}
                        >
                          <occasion.Icon size={20} color={colors.primary} />
                          <Text style={styles.occasionTileLabel}>{occasion.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
              </View>
            )}
          </ScrollView>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            renderItem={renderMessage}
            keyExtractor={item => item.id}
            contentContainerStyle={[styles.messagesContent, { paddingBottom: messageContentPaddingBottom }]}
            keyboardShouldPersistTaps="handled"
            ListFooterComponent={listFooterComponent}
          />
        )}

        <View
          style={[
            styles.inputFooter,
            {
              paddingBottom: inputSectionPadding,
              marginBottom: isKeyboardVisible ? 0 : 24
            }
          ]}
        >
          {attachment && (
            <View style={styles.attachmentPreview}>
              <View style={styles.attachmentThumbWrapper}>
                <Image source={{ uri: attachment.uri }} style={styles.attachmentImage} />
                <TouchableOpacity
                  style={styles.removeAttachmentButton}
                  onPress={handleRemoveAttachment}
                  hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Remove attached item"
                >
                  <X size={14} color="#fff" />
                </TouchableOpacity>
              </View>
              {visionAnalysis ? (
                <View style={styles.attachmentInfo}>
                  <Text style={styles.attachmentLabel}>{visionAnalysis.category}</Text>
                  <Text style={styles.attachmentSubtitle}>{visionAnalysis.colors.primary}</Text>
                </View>
              ) : isAnalyzingImage ? (
                <View style={styles.attachmentInfo}>
                  <Text style={styles.attachmentLabel}>Analyzing item...</Text>
                  <Text style={styles.attachmentSubtitle}>This can take a few seconds</Text>
                </View>
              ) : null}
            </View>
          )}

          <View style={styles.inputContainer}>
            <TouchableOpacity style={styles.addPhotoButtonInput} onPress={handleAddPhoto}>
              {isAnalyzingImage ? (
                <AppSpinner size={18} color={colors.primary} />
              ) : (
                <Camera size={18} color={colors.text.secondary} />
              )}
            </TouchableOpacity>

            <TextInput
              ref={textInputRef}
              style={styles.textInput}
              value={inputText}
              onChangeText={setInputText}
              placeholder="Ask anything"
              placeholderTextColor={colors.text.secondary}
              multiline
              onFocus={() => {}}
            />

            {GEM_AGENT_V2_ENABLED && agent.isRunning && !inputText.trim() ? (
              <TouchableOpacity
                style={styles.sendButton}
                onPress={agent.stop}
                accessibilityRole="button"
                accessibilityLabel="Stop Gem"
              >
                <Square size={16} color="#fff" fill="#fff" />
              </TouchableOpacity>
            ) : (
            <TouchableOpacity
              style={[styles.sendButton, (!inputText.trim() || isTyping || isAnalyzingImage || stylingJourney.busy) && styles.sendButtonDisabled]}
              onPress={handleSend}
              disabled={!inputText.trim() || isTyping || isAnalyzingImage || stylingJourney.busy}
            >
              <Send size={18} color={(!inputText.trim() || isTyping || isAnalyzingImage || stylingJourney.busy) ? colors.text.secondary : '#fff'} />
            </TouchableOpacity>
            )}
          </View>

        </View>
      </KeyboardAvoidingView>

      {selectedProduct ? (
        <ProductPreviewModal
          onSelectSimilar={item => setSelectedProduct(item)}
          visible
          product={selectedProduct}
          onClose={closeProductPreview}
          onAddToWardrobe={() => handleAddToWardrobe(selectedProduct)}
          onTryOn={() => handleTryOn(selectedProduct)}
          onViewMoreLikeThis={handleViewMoreLikeThis}
        />
      ) : null}

      <PlannerSheet />
      <SaveDateSheet
        visible={!!savingOutfitMessageId}
        onClose={() => setSavingOutfitMessageId(null)}
        onSelect={handleSaveOutfitToDate}
      />
      <FeatureTip id="tip_chat_planner" />
      {editingDay && (() => {
        const msg = messages.find(m => m.id === editingDay.messageId);
        const outfit = msg?.weeklyPlanData?.outfits[editingDay.dateKey];
        if (!outfit) return null;
        const planningContext = msg?.weeklyPlanData?.planningContext;
        return (
          <OutfitEditModal
            visible
            dateKey={editingDay.dateKey}
            dayRequirement={planningContext
              ? buildDayRequirement(planningContext, editingDay.dateKey, outfit.weather ?? null)
              : null}
            outfit={outfit}
            wardrobeItems={wardrobeItemsRef.current}
            onClose={() => setEditingDay(null)}
            onSwapItem={(itemIndex, newItem) =>
              handleSwapOutfitItem(editingDay.messageId, editingDay.dateKey, itemIndex, newItem)
            }
            onRemoveItem={(itemIndex) =>
              handleRemoveOutfitItem(editingDay.messageId, editingDay.dateKey, itemIndex)
            }
            onSave={() => {
              handleSaveDayToPlanner(editingDay.messageId, editingDay.dateKey);
            }}
            onSearchForItem={(name) => {
              setEditingDay(null);
              sendQuickMessage(`Find me a ${name}`);
            }}
            isSaved={!!msg?.weeklyPlanData?.savedDays[editingDay.dateKey]}
            searchGenderToken={personalizationProfile.queryGenderToken}
          />
        );
      })()}
      {editingSingleOutfit && (() => {
        const msg = messages.find(m => m.id === editingSingleOutfit.messageId);
        const outfit = msg?.outfitData;
        if (!outfit) return null;
        const closeSheet = () => setEditingSingleOutfit(null);
        const openPreview = (item: OutfitItem) => {
          closeSheet();
          handleProductPreview(mapOutfitItemToProduct(item));
        };

        return (
          <OutfitEditModal
            visible
            dateKey={plannerDateUtils.formatDateKey(new Date())}
            title={outfit.name || 'Suggested Outfit'}
            outfit={outfit}
            wardrobeItems={wardrobeItemsRef.current}
            onClose={closeSheet}
            onSwapItem={(itemIndex, newItem) =>
              handleSwapSingleOutfitItem(editingSingleOutfit.messageId, itemIndex, newItem)
            }
            onRemoveItem={(itemIndex) =>
              handleRemoveSingleOutfitItem(editingSingleOutfit.messageId, itemIndex)
            }
            onSave={() => {
              closeSheet();
              handleSaveOutfitToPlanner(editingSingleOutfit.messageId);
            }}
            onSearchForItem={(name) => {
              closeSheet();
              sendQuickMessage(`Find me a ${name}`);
            }}
            isSaved={!!msg?.outfitSaved}
            searchGenderToken={personalizationProfile.queryGenderToken}
            showItemActions
            onViewItem={openPreview}
            onTryOnOutfit={(() => {
              const params = buildOutfitTryOnParams(outfit.items, Date.now());
              return params
                ? () => {
                    haptics.tap();
                    closeSheet();
                    navigation.navigate('TryOn', params);
                  }
                : undefined;
            })()}
          />
        );
      })()}
      {fashionOpen && user?.id && (
        <FashionEditorial
          key={`${user.id}:${fashionOpen.nonce}`}
          userId={user.id}
          initialArticleSlug={fashionOpen.slug}
          initialTab={fashionOpen.drafts ? 'drafts' : undefined}
          canStyle={!isTyping && !stylingJourney.active && !stylingJourney.busy}
          onClose={() => setFashionOpen(null)}
          onStyle={note => {
            setFashionOpen(null);
            sendAgentMessage(`Build me an outfit from my wardrobe inspired by ${note}.`);
          }}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main
  },
  keyboardAvoiding: {
    flex: 1
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  headerButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.background.off,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerButtonPlaceholder: {
    width: 36,
    height: 36
  },
  startNewChatButton: {
    width: 'auto',
    height: 'auto',
    minWidth: 0,
    padding: 4,
    marginLeft: 10,
    borderRadius: 999,
    backgroundColor: 'transparent',
    borderWidth: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0
  },
  typingIndicatorWrapper: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
    alignItems: 'flex-start'
  },
  typingDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    gap: 6
  },
  typingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    opacity: 0.3
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptyStateContent: {
    paddingHorizontal: 20,
    paddingTop: 32,
    gap: 20
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between'
  },
  quickActionCard: {
    width: '48%',
    backgroundColor: 'rgba(17, 24, 39, 0.04)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.15)',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3
  },
  quickActionImageFrame: {
    alignSelf: 'stretch',
    aspectRatio: 1.25
  },
  quickActionImage: {
    ...StyleSheet.absoluteFillObject,
    width: undefined,
    height: undefined
  },
  fashionShortcutImage: {
    transform: [{ scale: 1.14 }]
  },
  quickActionTitle: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center'
  },
  outfitChoice: {
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 10,
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.15)',
    backgroundColor: 'rgba(17, 24, 39, 0.04)'
  },
  outfitChoiceText: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '600'
  },
  outfitPickerBack: {
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center'
  },
  occasionPickerContainer: {
    marginTop: 8,
    paddingHorizontal: 4
  },
  occasionPickerTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 12
  },
  occasionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  occasionTile: {
    width: '23%',
    backgroundColor: 'rgba(17, 24, 39, 0.04)',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.1)',
    gap: 6
  },
  occasionTileLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.text.primary,
    textAlign: 'center',
    lineHeight: 14
  },
  messagesContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16
  },
  messageContainer: {
    maxWidth: '90%',
    borderRadius: 20,
    padding: 16
  },
  // A very light grey bubble with dark text, like Claude's.
  userMessage: {
    alignSelf: 'flex-end',
    backgroundColor: '#F3F4F6'
  },
  // Gem's replies sit on the page like ChatGPT/Claude: no bubble, aligned to the gutter.
  aiMessage: {
    alignSelf: 'stretch',
    maxWidth: '100%',
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 4
  },
  messageText: {
    fontSize: 16,
    lineHeight: 22
  },
  userMessageText: {
    color: colors.text.primary
  },
  aiMessageText: {
    color: colors.text.primary
  },
  errorMessage: {
    color: colors.text.secondary
  },
  showMoreText: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary
  },
  savePlanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 16,
    backgroundColor: colors.primary
  },
  savePlanButtonSaved: {
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    borderWidth: 1,
    borderColor: '#4CAF50'
  },
  savePlanButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff'
  },
  savePlanButtonTextSaved: {
    color: '#4CAF50'
  },
  resultsContainer: {
    marginTop: 12,
    gap: 10
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#eee'
  },
  resultImage: {
    width: 54,
    height: 54,
    borderRadius: 12,
    marginRight: 12
  },
  resultImagePlaceholder: {
    width: 54,
    height: 54,
    borderRadius: 12,
    marginRight: 12,
    backgroundColor: colors.background.off
  },
  resultInfo: {
    flex: 1
  },
  resultTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary
  },
  resultPrice: {
    fontSize: 13,
    color: colors.text.secondary,
    marginTop: 2
  },
  showMoreButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(17, 24, 39, 0.08)'
  },
  showMoreButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary
  },
  visualSearchBlock: {
    alignSelf: 'stretch',
    gap: 12
  },
  visualSearchIntroBubble: {
    maxWidth: '90%'
  },
  visualResultsGrid: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CHAT_RESULT_CARD_GAP,
    justifyContent: 'flex-start'
  },
  visualShowMoreButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: 'rgba(17, 24, 39, 0.08)'
  },
  productReferenceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.05)'
  },
  productReferenceImage: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: '#fff'
  },
  productReferenceImagePlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.05)'
  },
  productReferenceInfo: {
    flex: 1,
    gap: 4
  },
  productReferenceBrand: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary
  },
  productReferenceName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary
  },
  productReferencePrice: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.primary
  },
  // Answer choices: one horizontal row that bleeds to the screen edges (messagesContent has a 20px gutter).
  choiceScroll: {
    marginHorizontal: -20,
    marginTop: 14,
    flexGrow: 0
  },
  choiceScrollContent: {
    paddingHorizontal: 20,
    gap: 8
  },
  choiceChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.light,
    backgroundColor: colors.background.main
  },
  choiceChipSelected: {
    backgroundColor: '#F3F4F6',
    borderColor: colors.text.primary
  },
  choiceChipDone: {
    backgroundColor: colors.text.primary,
    borderColor: colors.text.primary
  },
  choiceChipDoneText: {
    color: colors.background.main
  },
  choiceChipText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.text.primary
  },
  quickPromptRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12
  },
  quickPromptChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(17, 24, 39, 0.08)'
  },
  quickPromptText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.primary
  },
  weeklyContextContainer: {
    marginTop: 2,
  },
  weeklySelectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.18)',
    backgroundColor: colors.background.off,
  },
  weeklySelectedText: {
    maxWidth: 220,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary,
  },
  weeklyConfirmationActions: {
    alignSelf: 'stretch',
    gap: 10,
    marginTop: 16,
  },
  weeklyPlanNowButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  weeklyPlanNowText: {
    fontSize: 15,
    color: colors.white,
    fontWeight: '700',
  },
  weeklyKeepPlanningButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.22)',
    backgroundColor: colors.background.main,
  },
  weeklyKeepPlanningText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text.primary,
  },
  styleSuggestionGroup: {
    gap: 12,
    marginTop: 12
  },
  styleSuggestionCard: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.05)',
    gap: 10
  },
  styleSuggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  styleSuggestionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
    flex: 1,
    marginRight: 12
  },
  styleSuggestionItems: {
    gap: 4
  },
  styleSuggestionItemText: {
    fontSize: 13,
    color: colors.text.secondary
  },
  attachedStylePlanner: {
    gap: 12,
    marginTop: 8,
    paddingHorizontal: 4
  },
  attachedStyleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.08)',
    gap: 12
  },
  attachedStyleImage: {
    width: 58,
    height: 58,
    borderRadius: 12,
    backgroundColor: colors.background.off
  },
  attachedStyleHeaderText: {
    flex: 1
  },
  attachedStyleEyebrow: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4
  },
  attachedStyleTitle: {
    marginTop: 3,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary
  },
  attachedStyleSubtitle: {
    marginTop: 2,
    fontSize: 13,
    color: colors.text.secondary
  },
  findExactItemChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.background.main,
  },
  findExactItemChipDisabled: {
    opacity: 0.6,
  },
  findExactItemChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  attachedStyleSuggestionList: {
    gap: 12
  },
  attachedStyleSuggestionCard: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.08)',
    gap: 12
  },
  attachedStyleSuggestionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12
  },
  attachedStyleSuggestionTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary
  },
  attachedStyleSearchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 94,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: colors.primary
  },
  attachedStyleSearchButtonDisabled: {
    opacity: 0.78
  },
  attachedStyleSearchText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff'
  },
  attachedStyleItems: {
    gap: 8
  },
  attachedStylePinnedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9
  },
  attachedStylePinnedDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.primary
  },
  attachedStylePinnedText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: colors.text.primary
  },
  attachedStyleItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9
  },
  attachedStyleItemDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(17, 24, 39, 0.35)'
  },
  attachedStyleItemText: {
    flex: 1,
    fontSize: 14,
    color: colors.text.secondary
  },
  attachedStyleResultCard: {
    position: 'relative'
  },
  attachedStyleCollageFrame: {
    position: 'relative'
  },
  attachedStyleResultSelect: {
    position: 'absolute',
    right: 28,
    bottom: 20,
    zIndex: 3,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.12)'
  },
  attachedStyleResultSelectActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary
  },
  attachedStyleResultClose: {
    position: 'absolute',
    top: 12,
    right: 28,
    zIndex: 3,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.12)'
  },
  attachedStyleReplacementPanel: {
    marginHorizontal: 16,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(17, 24, 39, 0.08)'
  },
  attachedStyleReplacementTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text.secondary,
    marginBottom: 10
  },
  attachedStyleReplacementLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14
  },
  attachedStyleReplacementLoadingText: {
    fontSize: 14,
    color: colors.text.secondary
  },
  attachedStyleReplacementList: {
    gap: 12,
    paddingRight: 12
  },
  attachedStyleReplacementCard: {
    width: 92,
    gap: 5
  },
  attachedStyleReplacementImage: {
    width: 92,
    height: 92,
    borderRadius: 12,
    backgroundColor: colors.background.off
  },
  attachedStyleReplacementImageFallback: {
    width: 92,
    height: 92,
    borderRadius: 12,
    backgroundColor: colors.background.off
  },
  attachedStyleReplacementName: {
    fontSize: 12,
    color: colors.text.secondary
  },
  attachedStyleReplacementPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text.primary
  },
  attachedStyleReplacementEmpty: {
    fontSize: 13,
    color: colors.text.secondary,
    paddingVertical: 10
  },
  fashionSuggestionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10
  },
  complementarySuggestion: {
    flex: 1,
    minWidth: 160,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.background.off
  },
  complementaryTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary
  },
  complementarySubtitle: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 4
  },
  feedbackPrompt: {
    marginTop: 12,
    gap: 10
  },
  feedbackPromptTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary
  },
  feedbackAcknowledgementText: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '500',
    color: colors.text.secondary
  },
  feedbackButtonsRow: {
    flexDirection: 'row',
    gap: 12
  },
  feedbackChoiceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(17, 24, 39, 0.12)'
  },
  feedbackChoiceText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary
  },
  feedbackSecondaryButton: {
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)'
  },
  feedbackSecondaryText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary
  },
  inputFooter: {
    paddingHorizontal: 16,
    paddingTop: 16,
    backgroundColor: colors.background.main
  },
  attachmentPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 8,
    marginBottom: 12
  },
  attachmentThumbWrapper: {
    width: 56,
    height: 56,
    justifyContent: 'center'
  },
  attachmentImage: {
    width: 48,
    height: 48,
    borderRadius: 12
  },
  attachmentInfo: {
    flex: 1,
    marginLeft: 12
  },
  attachmentLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary
  },
  attachmentSubtitle: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 2
  },
  removeAttachmentButton: {
    position: 'absolute',
    top: -2,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.24)',
    borderRadius: 24,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: '#fff'
  },
  addPhotoButtonInput: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(17, 24, 39, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8
  },
  textInput: {
    flex: 1,
    minHeight: 20,
    maxHeight: 120,
    paddingVertical: 2,
    fontSize: 16,
    color: colors.text.primary
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8
  },
  sendButtonDisabled: {
    backgroundColor: 'rgba(17, 24, 39, 0.2)'
  },
});

export default GeminiChatScreen;
