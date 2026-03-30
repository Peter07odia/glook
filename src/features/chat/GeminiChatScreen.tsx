import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  FlatList,
  Dimensions,
  Image,
  Modal,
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
  Menu,
  Search as SearchIcon,
  Send,
  Sparkles,
  TrendingUp,
  ThumbsDown,
  ThumbsUp,
  X,
  Pencil,
  ChevronRight,
  Briefcase,
  PartyPopper,
  Heart,
  Plane,
  GlassWater,
  GraduationCap,
  Dumbbell,
  Sun
} from 'lucide-react-native';

import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';

import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../constants/colors';
import { useChatIntent } from '../../hooks/useChatIntent';
import { aiStylistService } from '../../services/aiStylistService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { trendingItemsService } from '../../services/trendingItemsService';
import { googleCustomSearchService, SearchResult, SearchResponse } from '../../services/search';
import ProductPreviewModal from '../../components/ui/ProductPreviewModal';
import { visionAnalysisService } from '../../services/visionAnalysisService';
import { FashionSuggestion } from '../../services/fashionSuggestionsService';
import { VisionAnalysisResult, OutfitAnalysis } from '../../types/vision';
import { useUserStore } from '../../lib/store/userStore';
import { usePlannerStore } from '../../lib/store/plannerStore';
import { chatSessionService, ChatSession, ChatSessionMessage } from '../../services/chatSessionService';
import { RootStackParamList, RootTabParamList } from '../../types/navigation';

import { ChatMessage } from './types';
import { detectSearchIntent } from './utils';
import { buildIntentSummary } from './intentSummary';
import { stripItemTags, hasItemChips, extractAllChips } from './itemChipParser';
import { isWeeklyPlanResponse, parseWeeklyPlan } from './weeklyPlanParser';
import { enrichOutfitItems, buildOutfitFromChips, enrichSuggestionItemsFromWeb } from './enrichPlanItems';
import RichMessageText from './RichMessageText';
import WeeklyPlanCollages from './components/WeeklyPlanCollages';
import { OutfitCollage } from '../planner/components/OutfitCollage';
import OutfitEditModal from './components/OutfitEditModal';
import { ItemChip } from './itemChipParser';
import PlannerSheet from '../planner/PlannerSheet';
import FeatureTip from '../../components/tutorial/FeatureTip';
import { weatherService } from '../../services/weatherService';
import { wardrobeContextService } from '../../services/wardrobeContextService';
import { buildStylingConstraints } from '../../services/styleRulesEngine';
import { weeklyPlanPipeline, PipelineStage } from '../../services/weeklyPlanPipeline';
import { useFeedbackStore } from '../../lib/store/feedbackStore';
import { getWardrobeGraph, formatGapAnalysis } from '../../services/wardrobeGraphService';
import {
  augmentSearchQuery,
  buildAiUserPreferences,
  buildPersonalizationProfile,
} from '../../lib/personalization';

const INITIAL_VISIBLE_RESULTS = 3;
const RESULTS_INCREMENT = 3;
const SHOW_ALL_COMMANDS = new Set(['show it', 'show them', 'show everything']);
const SHOW_MORE_COMMANDS = new Set<string>();
const styleSuggestionCache = new Map<string, string>();
const HISTORY_DRAWER_WIDTH = Math.min(Dimensions.get('window').width * 0.8, 340);
const isUuid = (value?: string) => {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
};
const deriveHeadingFromMessages = (messages?: ChatSessionMessage[]) => {
  if (!messages || messages.length === 0) return 'Chat with Gem';
  const firstUser = messages.find(m => m.role === 'user')?.content?.trim();
  const firstAssistant = messages.find(m => m.role === 'assistant')?.content?.trim();
  const source = firstUser || firstAssistant;
  if (!source) return 'Chat with Gem';
  if (/(style|outfit|look|fit|dress|wear)/i.test(source)) return 'Styling advice';
  if (/(event|wedding|party|date|interview)/i.test(source)) return 'Occasion styling';
  if (/(trend|trending|new arrivals|what's new)/i.test(source)) return 'Trend hunt';
  if (/(wardrobe|closet|plan)/i.test(source)) return 'Wardrobe planning';
  const trimmed = source.replace(/\s+/g, ' ').trim();
  return trimmed.length > 40 ? `${trimmed.slice(0, 37)}…` : trimmed;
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
  let label = rawQuery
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

const STYLE_HEADING_PATTERN = /^(?:\*\*)?\s*(look\s*\d+[^:]*|for\s+[^:]*?(?:look|outfit|ensemble|style)|[A-Z][^:]*?(?:look|outfit|ensemble|style))\s*:?(?:\*\*)?$/i;
const DESCRIPTIVE_PREFIX_PATTERN = /^(embrace|create|elevate|layer|finish|complete|highlight|pair|style|opt|choose|add|mix|blend|balance|keep|achieve|transition|infuse|integrate)\b/i;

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
        .replace(/^look\s*(\d+)(.*)$/i, (_, num, rest) => `Look ${num}${rest}`)
        .replace(/^for\s+/i, '')
        .replace(/look$/i, 'Look')
        .replace(/outfit$/i, 'Outfit')
        .replace(/\s+:?$/, '')
        .trim();
      currentTitle = normalizedHeading || 'Styled Look';
      return;
    }

    if (currentTitle) {
      let cleanedItem = line.replace(/^[-•\d\.\s]+/, '').replace(/\([^\)]*\)/g, '').trim();
      if (!cleanedItem || DESCRIPTIVE_PREFIX_PATTERN.test(cleanedItem)) {
        return;
      }
      currentItems.push(cleanedItem);
    } else {
      cleanedLines.push(line);
    }
  });

  flush();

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
const SKEL_ITEM_SIZE = CHAT_SCREEN_WIDTH * 0.32;

/** Skeleton that mirrors the OutfitCollage clean card layout */
const ChatCollageSkeleton: React.FC = () => {
  const pulse = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1000, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  return (
    <View style={chatSkeletonStyles.wrapper}>
      {/* Header: title + circle */}
      <View style={chatSkeletonStyles.headerRow}>
        <View style={{ flex: 1, gap: 5 }}>
          <Animated.View style={[chatSkeletonStyles.titleLine, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.55] }) }]} />
          <Animated.View style={[chatSkeletonStyles.subtitleLine, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.4] }) }]} />
        </View>
        <Animated.View style={[chatSkeletonStyles.checkCircle, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.3] }) }]} />
      </View>

      {/* Items row */}
      <View style={chatSkeletonStyles.itemRow}>
        {Array.from({ length: 3 }).map((_, i) => (
          <View key={i} style={chatSkeletonStyles.itemCol}>
            <Animated.View
              style={[
                chatSkeletonStyles.itemSquare,
                { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35 + i * 0.06, 0.65 + i * 0.06] }) },
              ]}
            />
            <Animated.View
              style={[chatSkeletonStyles.itemLabel, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.4] }) }]}
            />
          </View>
        ))}
      </View>

      {/* Dots */}
      <View style={chatSkeletonStyles.dotsRow}>
        {Array.from({ length: 3 }).map((_, i) => (
          <Animated.View
            key={i}
            style={[
              chatSkeletonStyles.dot,
              i === 0 && chatSkeletonStyles.dotActive,
              { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.5] }) },
            ]}
          />
        ))}
      </View>
    </View>
  );
};

const chatSkeletonStyles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 16,
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  titleLine: {
    width: 130,
    height: 13,
    borderRadius: 7,
    backgroundColor: 'rgba(200, 200, 200, 0.5)',
  },
  subtitleLine: {
    width: 55,
    height: 9,
    borderRadius: 5,
    backgroundColor: 'rgba(200, 200, 200, 0.4)',
  },
  checkCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(200, 200, 200, 0.5)',
  },
  itemRow: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 2,
  },
  itemCol: {
    alignItems: 'center',
    gap: 6,
  },
  itemSquare: {
    width: SKEL_ITEM_SIZE,
    height: SKEL_ITEM_SIZE,
    borderRadius: 14,
    backgroundColor: 'rgba(220, 220, 220, 0.5)',
  },
  itemLabel: {
    width: SKEL_ITEM_SIZE * 0.65,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(200, 200, 200, 0.35)',
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
    marginTop: 12,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
  dotActive: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
});

const StreamingStatusFooter: React.FC<{ text: string }> = ({ text }) => {
  const pulse = React.useRef(new Animated.Value(0.4)).current;

  React.useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true })
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  return (
    <View>
      <View style={styles.streamingStatusWrapper}>
        <View style={styles.typingDotsRow}>
          <Animated.View style={[styles.typingDot, { opacity: pulse }]} />
          <Animated.View style={[styles.typingDot, { opacity: pulse }]} />
          <Animated.View style={[styles.typingDot, { opacity: pulse }]} />
        </View>
        <Text style={styles.streamingStatusText}>{text}</Text>
      </View>
      <ChatCollageSkeleton />
    </View>
  );
};

const GeminiChatScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootTabParamList, 'Search'>>();
  const { user } = useAuth();
  const onboardingProfile = useUserStore(state => state.user);
  const personalizationProfile = useMemo(
    () => buildPersonalizationProfile(onboardingProfile),
    [onboardingProfile]
  );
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
  const [isLoadingModalVisible, setIsLoadingModalVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historySessions, setHistorySessions] = useState<ChatSession[]>([]);
  const historySlideAnim = useRef(new Animated.Value(-HISTORY_DRAWER_WIDTH)).current;
  const [chatHeading, setChatHeading] = useState('Chat with Gem');
  const lastHandledProductIdRef = useRef<string | null>(null);

  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [showOccasionPicker, setShowOccasionPicker] = useState(false);
  const streamingMessageIdRef = useRef<string | null>(null);

  // Weekly plan editing state
  const wardrobeItemsRef = useRef<any[]>([]);
  const [editingDay, setEditingDay] = useState<{ messageId: string; dateKey: string } | null>(null);

  const conversationStarted = messages.length > 0;

  const closeHistory = useCallback(() => {
    Animated.timing(historySlideAnim, {
      toValue: -HISTORY_DRAWER_WIDTH,
      duration: 200,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true
    }).start(() => {
      setHistoryVisible(false);
    });
  }, [historySlideAnim]);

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
    return sessionMessages.map((sessionMessage, index) => {
      const timestamp = sessionMessage.timestamp
        ? new Date(sessionMessage.timestamp)
        : new Date();
      return {
        id: sessionMessage.id || `${timestamp.getTime()}-${index}`,
        text: sessionMessage.content,
        isUser: sessionMessage.role === 'user',
        timestamp
      };
    });
  }, []);

  const hydrateSessionById = useCallback(async (sessionId: string) => {
    try {
      const result = await chatSessionService.getSession(sessionId);
      if (!result.success || !result.session) {
        Alert.alert('Chat history', result.error || 'Unable to open this conversation.');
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
      setIsAnalyzingImage(false);
      setIsLoadingModalVisible(false);
      setSelectedProduct(null);
      styleSuggestionCache.clear();
    } catch (error) {
      console.error('❌ Failed to hydrate chat session', error);
      Alert.alert('Chat history', 'Unable to open this conversation right now.');
    }
  }, [mapSessionMessagesToChatMessages]);

  const persistSessionMessage = useCallback(async (chatMessage: ChatMessage): Promise<string | null> => {
    if (!user?.id) {
      return null;
    }

    const sessionMessage: ChatSessionMessage = {
      id: chatMessage.id,
      role: chatMessage.isUser ? 'user' : 'assistant',
      content: chatMessage.text,
      timestamp: chatMessage.timestamp ? chatMessage.timestamp.toISOString() : new Date().toISOString(),
      metadata: {
        searchTerms: chatMessage.currentSearchTerm ? [chatMessage.currentSearchTerm] : undefined,
        hasSearchOffer: Boolean(chatMessage.showSearchFeedback),
        searchTriggered: Boolean(chatMessage.currentSearchTerm)
      }
    };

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

  const loadHistory = useCallback(async () => {
    if (!user?.id) {
      Alert.alert('Sign in required', 'Please sign in to view your chat history.');
      return;
    }

    setHistoryVisible(true);
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const result = await chatSessionService.getUserSessions(user.id, 25);
      if (result.success && result.sessions) {
        setHistorySessions(result.sessions);
      } else {
        setHistoryError(result.error || 'Unable to load chat history.');
      }
    } catch (error) {
      console.error('❌ Failed to load chat history', error);
      setHistoryError('Unable to load chat history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [user?.id]);

  const handleSelectHistory = useCallback(async (session: ChatSession) => {
    closeHistory();
    await hydrateSessionById(session.id);
  }, [closeHistory, hydrateSessionById]);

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

  // Prefetch wardrobe items for plan enrichment
  useEffect(() => {
    if (user?.id) {
      searchItemToWardrobeService.getWardrobeItems(user.id)
        .then(items => { wardrobeItemsRef.current = items; })
        .catch(() => {});
    }
  }, [user?.id]);

  useEffect(() => {
    if (historyVisible) {
      historySlideAnim.setValue(-HISTORY_DRAWER_WIDTH);
      Animated.timing(historySlideAnim, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true
      }).start();
    }
  }, [historyVisible, historySlideAnim]);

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
    if (streamingStatus) {
      return () => <StreamingStatusFooter text={streamingStatus} />;
    }
    if (isTyping) {
      return () => <TypingIndicator />;
    }
    return undefined;
  }, [isTyping, streamingStatus]);

  const handleAddPhoto = useCallback(async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed', 'We need access to your photos to continue.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        quality: 0.9
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const [asset] = result.assets;

      setIsAnalyzingImage(true);
      setAttachment({ uri: asset.uri });

      const uploadedUrl = await searchItemToWardrobeService.uploadLocalImageToStorage(
        asset.uri,
        `chat-image-${Date.now()}.jpg`
      );

      const visionResponse = await visionAnalysisService.analyzeFashionItem(asset.uri);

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
      console.error('Attachment error', error);
      Alert.alert('Something went wrong', 'Unable to process the photo right now.');
      setAttachment(null);
      setVisionAnalysis(null);
      setIsAnalyzingImage(false);
    }
  }, []);

  const handleRemoveAttachment = useCallback(() => {
    setAttachment(null);
    setVisionAnalysis(null);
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
    setSelectedProduct(product);
  }, []);

  const closeProductPreview = useCallback(() => {
    setSelectedProduct(null);
  }, []);

  const handleStartNewChat = useCallback(() => {
    Keyboard.dismiss();
    setMessages([]);
    setInputText('');
    setIsTyping(false);
    setAttachment(null);
    setVisionAnalysis(null);
    setIsAnalyzingImage(false);
    setIsLoadingModalVisible(false);
    setSelectedProduct(null);
    messagesRef.current = [];
    resetIntent();
    resetOutfitPlan();
    if (historyVisible) {
      closeHistory();
    }
    void chatSessionService.clearCurrentSession();
    setConversationId(null);
    lastHandledProductIdRef.current = null;
    styleSuggestionCache.clear();
  }, [closeHistory, historyVisible, resetIntent, resetOutfitPlan]);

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

      Alert.alert('Saved', 'Added to your wardrobe!');
    } catch (error) {
      console.error('Add to wardrobe error', error);
      Alert.alert('Wardrobe', 'Unable to save item right now.');
    }
  }, [user?.id]);

  const handleTryOn = useCallback((product: any) => {
    if (!product) return;
    navigation.navigate('VirtualChangingRoom');
  }, [navigation]);

  function sendQuickMessage(text: string, options: { skipSearch?: boolean } = {}) {
    void sendChatMessage(text, { skipSearch: options.skipSearch });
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
        customResults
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
          const baseText = msg.originalText || msg.text;
          const nextText = append
            ? currentDisplayText
            : appendToOriginalText && baseText
              ? `${baseText}\n\n${intro}`
              : intro;

          const nextVisibleCount = allowShowMore
            ? Math.min(combinedResults.length, previousVisible + RESULTS_INCREMENT)
            : combinedResults.length;

          return {
            ...msg,
            text: nextText,
            searchResults: combinedResults,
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

  // Swap an item in a day's outfit (used from OutfitEditModal)
  const handleSwapOutfitItem = useCallback((messageId: string, dateKey: string, itemIndex: number, newItem: import('../planner/types').OutfitItem) => {
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.weeklyPlanData) return msg;
      const outfits = { ...msg.weeklyPlanData.outfits };
      const outfit = { ...outfits[dateKey] };
      const items = [...outfit.items];
      const originalItem = items[itemIndex];
      // Record swap for taste profile
      if (originalItem) {
        useFeedbackStore.getState().recordSwap({
          originalName: originalItem.name,
          replacementName: newItem.name,
          timestamp: Date.now(),
        });
      }
      items[itemIndex] = newItem;
      outfit.items = items;
      outfits[dateKey] = outfit;
      return { ...msg, weeklyPlanData: { ...msg.weeklyPlanData, outfits } };
    }));
  }, []);

  // Save a single day to planner
  const handleSaveDayToPlanner = useCallback((messageId: string, dateKey: string) => {
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.weeklyPlanData) return msg;
      const outfit = msg.weeklyPlanData.outfits[dateKey];
      if (outfit) {
        setOutfitForDate(dateKey, outfit);
        // Record save feedback for taste profile
        useFeedbackStore.getState().recordSave({
          itemNames: outfit.items.map(i => i.name),
          timestamp: Date.now(),
          colors: outfit.items.flatMap(i => {
            const wi = wardrobeItemsRef.current.find(w => w.name.toLowerCase() === i.name.toLowerCase());
            const c = wi?.style_attributes?.categorization?.colors;
            return c?.primary ? [c.primary] : [];
          }),
          styles: outfit.rationale ? [outfit.rationale.slice(0, 30)] : [],
          occasions: outfit.occasions,
        });
      }
      return {
        ...msg,
        weeklyPlanData: {
          ...msg.weeklyPlanData,
          savedDays: { ...msg.weeklyPlanData.savedDays, [dateKey]: true }
        }
      };
    }));
  }, [setOutfitForDate]);

  // Save a single outfit card to today's planner slot
  const handleSaveOutfitToPlanner = useCallback((messageId: string) => {
    const today = new Date().toISOString().split('T')[0];
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId || !msg.outfitData) return msg;
      setOutfitForDate(today, msg.outfitData);
      return { ...msg, outfitSaved: true };
    }));
  }, [setOutfitForDate]);

  const sendChatMessage = useCallback(async (
    rawText: string,
    options: {
      attachment?: { uri: string; url?: string } | null;
      visionAnalysis?: VisionAnalysisResult | null;
      skipSearch?: boolean;
      extraContext?: string;
    } = {}
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed || isTyping) return;

    const attachmentRef = options.attachment ?? null;
    const visionRef = options.visionAnalysis ?? null;

    const messageId = Date.now().toString();
    const userMessage: ChatMessage = {
      id: messageId,
      text: trimmed,
      isUser: true,
      timestamp: new Date(),
      imageAttachment: attachmentRef
        ? {
            url: attachmentRef.url ?? attachmentRef.uri,
            visionAnalysis: visionRef ?? undefined
          }
        : undefined
    };

    appendMessage(userMessage);

    const activeSessionId = await persistSessionMessage(userMessage);
    const targetConversationId = activeSessionId || conversationId;

    if (!options.skipSearch && handleShowCommand(trimmed)) {
      return;
    }

    setIsTyping(true);

    const intentSnapshot = ingestUserMessage(trimmed);
    const intentSummary = buildIntentSummary(intentSnapshot);

    const searchIntent = options.skipSearch ? 'inspiration' : detectSearchIntent(trimmed);
    const autoSearch = searchIntent === 'direct_search';

    if (autoSearch) {
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, isSearching: true } : msg));
    }

    let searchResults: SearchResult[] = [];
    let searchResponse: SearchResponse | null = null;
    if (autoSearch) {
      searchResponse = await runSearch(trimmed);
      searchResults = searchResponse?.results ?? [];

      if (searchResults.length) {
        updateOutfitItem('primary', {
          status: 'suggested',
          query: trimmed
        });
      }
    }

    try {
      let outgoingText = trimmed;

      if (visionRef) {
        const item = visionRef;
        outgoingText = `I've attached an image showing: ${item.colors.primary} ${item.category}. ${item.description}

User asks: "${trimmed}"`;
      }

      // Create a placeholder message for streaming
      const assistantMessageId = `${Date.now()}-assistant`;
      streamingMessageIdRef.current = assistantMessageId;
      setStreamingStatus('Gem is styling your look…');

      const streamingPlaceholder: ChatMessage = {
        id: assistantMessageId,
        text: '',
        isUser: false,
        timestamp: new Date(),
        searchResults,
        visibleSearchResultCount: searchResults.length ? Math.min(searchResults.length, INITIAL_VISIBLE_RESULTS) : undefined,
        showSearchFeedback: false,
        searchFeedbackGiven: false
      };
      appendMessage(streamingPlaceholder);

      // Merge intent summary + wardrobe context + any extra context (weather, occasion, etc.)
      const wardrobeSummary = user?.id
        ? await wardrobeContextService.getSummary(user.id).catch(() => null)
        : null;
      const fullContext = [
        personalizationProfile.summary,
        intentSummary,
        wardrobeSummary,
        options.extraContext
      ].filter(Boolean).join('\n\n');

      // Stream response — tokens flow in real-time
      const response = await aiStylistService.sendStreamingMessage(
        {
          message: outgoingText,
          userId: user?.id || 'anonymous',
          conversationId: targetConversationId ?? undefined,
          visionContext: visionRef || undefined,
          contextSummary: fullContext || undefined,
          userPreferences: aiUserPreferences,
        },
        (_chunk, accumulated) => {
          // Update the streaming message in-place with accumulated text
          setMessages(prev =>
            prev.map(msg =>
              msg.id === assistantMessageId
                ? { ...msg, text: accumulated }
                : msg
            )
          );
          requestAnimationFrame(() => scrollToBottom(false));
        }
      );

      streamingMessageIdRef.current = null;
      setStreamingStatus(null);

      if (!response.success) {
        throw new Error(response.error || 'Gem is offline right now.');
      }

      const responseText = response.message;
      // Strip tags for intent analysis (the UI renders tags as chips)
      const plainText = stripItemTags(responseText);
      const assistantIntent = ingestAssistantMessage(plainText);
      const assistantSummary = buildIntentSummary(assistantIntent);

      const { cleanedText, suggestions: styleSuggestions } = parseStyleSuggestions(responseText);
      const defaultText = searchResults.length ? buildSearchIntro(trimmed, searchResults) : cleanedText || responseText;
      const introText = defaultText;

      const fashionSuggestions = response.fashionSuggestions || [];
      const structuredRecommendations = response.recommendations || [];

      let followUpSearchTerm: string | undefined;
      if (!autoSearch && !searchResults.length) {
        if (fashionSuggestions.length) {
          followUpSearchTerm = fashionSuggestions[0]?.searchTerm?.trim();
        }

        if (!followUpSearchTerm && structuredRecommendations.length) {
          const primaryRecommendation = structuredRecommendations[0];
          const suggestionTerm = [primaryRecommendation.brand, primaryRecommendation.name]
            .filter(Boolean)
            .join(' ')
            .trim();
          followUpSearchTerm = suggestionTerm || undefined;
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
        const parsed = parseWeeklyPlan(responseText);
        if (parsed) {
          // Ensure wardrobe cache is populated
          if (wardrobeItemsRef.current.length === 0 && user?.id) {
            try {
              wardrobeItemsRef.current = await searchItemToWardrobeService.getWardrobeItems(user.id);
            } catch { /* non-critical */ }
          }
          // Enrich wardrobe items with real images
          if (wardrobeItemsRef.current.length > 0) {
            for (const dk of Object.keys(parsed.outfits)) {
              parsed.outfits[dk].items = enrichOutfitItems(parsed.outfits[dk].items, wardrobeItemsRef.current);
            }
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
              wardrobeItemsRef.current = await searchItemToWardrobeService.getWardrobeItems(user.id);
            } catch { /* non-critical */ }
          }
          if (wardrobeItemsRef.current.length > 0) {
            outfit.items = enrichOutfitItems(outfit.items, wardrobeItemsRef.current);
          }

          outfitData = outfit;
        }
      }

      // Determine text to show: hide raw text if we have outfit cards
      const hasOutfitCards = (isWeeklyPlan && weeklyPlanData) || outfitData;

      // Finalize the streaming message with all metadata
      setMessages(prev =>
        prev.map((msg): ChatMessage => {
          if (msg.id !== assistantMessageId) return msg;
          return {
            ...msg,
            // Outfit messages show the card — extract intro text without chips
            text: hasOutfitCards
              ? stripItemTags(introText).split('\n').filter(l => l.trim()).slice(0, 2).join('\n').trim()
              : introText,
            originalText: responseText,
            fashionSuggestions,
            stylingTips: response.stylingTips,
            recommendations: structuredRecommendations,
            currentSearchTerm: autoSearch ? trimmed : followUpSearchTerm,
            isSearching: !!followUpSearchTerm && !searchResults.length,
            showSearchFeedback: searchResults.length > 0,
            searchFeedbackGiven: false,
            awaitingComplementaryResponse: false,
            complementarySuggestionsVisible: false,
            complementarySuggestions: (response.complementarySuggestions as any) || [],
            nextStartIndex: searchResponse?.hasMore ? searchResponse.nextStartIndex : undefined,
            styleSuggestions: styleSuggestions.length ? styleSuggestions : undefined,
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

      void persistSessionMessage({
        id: assistantMessageId,
        text: stripItemTags(introText),
        isUser: false,
        timestamp: new Date(),
        currentSearchTerm: autoSearch ? trimmed : followUpSearchTerm,
        showSearchFeedback: searchResults.length > 0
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
            lastSearchQuery: autoSearch ? trimmed : followUpSearchTerm || undefined,
          })
        });
      }

      if (followUpSearchTerm) {
        setStreamingStatus('Finding matching pieces…');
        void refreshSearchResults(assistantMessageId, followUpSearchTerm, {
          markFeedbackGiven: false
        }).finally(() => setStreamingStatus(null));
      }

      if (assistantSummary) {
        console.log('Updated intent summary:', assistantSummary);
      }
    } catch (error: any) {
      console.error('Chat error', error);
      streamingMessageIdRef.current = null;
      setStreamingStatus(null);
      appendMessage({
        id: `${Date.now()}-error`,
        text: error.message || 'Something went wrong. Please try again.',
        isUser: false,
        timestamp: new Date(),
        isError: true
      });
    } finally {
      setIsTyping(false);
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, isSearching: false } : msg));
    }
  }, [aiUserPreferences, appendMessage, buildSessionUserContext, conversationId, handleShowCommand, ingestAssistantMessage, ingestUserMessage, isTyping, personalizationProfile.summary, persistSessionMessage, refreshSearchResults, runSearch, scrollToBottom, updateOutfitItem, user?.id]);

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

  const handleSend = useCallback(() => {
    const text = inputText.trim();
    if (!text || isTyping) return;

    const attachmentRef = attachment ? { ...attachment } : null;
    const visionRef = visionAnalysis ? { ...visionAnalysis } : null;

    setInputText('');
    setAttachment(null);
    setVisionAnalysis(null);

    void sendChatMessage(text, {
      attachment: attachmentRef,
      visionAnalysis: visionRef
    });
  }, [attachment, inputText, isTyping, sendChatMessage, visionAnalysis]);

  const formatProductPrice = useCallback((price?: number, currency?: string) => {
    if (price === undefined || price === null) return undefined;
    const symbol = currency || '$';
    return `${symbol}${price.toLocaleString?.() ?? price}`;
  }, []);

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
      currentSearchTerm: query,
      showSearchFeedback: false,
      searchFeedbackGiven: true
    });

    const performSearch = async () => {
      if (options.multiItemQueries?.length) {
        const aggregated: SearchResult[] = [];
        const perItem = Math.max(1, Math.floor((options.limit ?? options.multiItemQueries.length) / options.multiItemQueries.length));

        for (const itemQuery of options.multiItemQueries) {
          const response = await runSearch(itemQuery, { limit: perItem });
          if (response?.results?.length) {
            aggregated.push(...response.results.slice(0, perItem));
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

  const handleQuickPromptPress = useCallback((message: ChatMessage, prompt: string) => {
    const product = message.productReference;
    if (!product) {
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
  }, [launchSearchFromPrompt, sendChatMessage, sendQuickMessage]);

  const handleStyleSuggestionSearch = useCallback((message: ChatMessage, suggestion: { title: string; items: string[] }) => {
    const contextName = message.productReference
      ? [message.productReference.brand, message.productReference.name].filter(Boolean).join(' ')
      : '';

    const normalizedPrimaryName = message.productReference?.name
      ? message.productReference.name.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase()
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

    const intro = contextName
      ? `Here are pieces to complete the ${suggestion.title.toLowerCase()} with ${contextName}.`
      : `Here are pieces for the ${suggestion.title.toLowerCase()}.`;

    let prependProduct: SearchResult | undefined;
    if (message.productReference) {
      const formattedPrice = formatProductPrice(message.productReference.price, message.productReference.currency);
      prependProduct = {
        id: message.productReference.id || `product-${Date.now()}`,
        title: message.productReference.name || contextName || 'This piece',
        brand: message.productReference.brand || undefined,
        price: formattedPrice,
        image: message.productReference.image,
        url: message.productReference.url || message.productReference.source || '#',
        description: contextName || undefined,
        siteName: message.productReference.source || undefined
      };
    }

    const searchQueries: string[] = [];
    const addQuery = (value: string) => {
      const normalized = value.replace(/[,.;]+$/g, '').trim();
      if (normalized.length > 1) {
        searchQueries.push(normalized);
      }
    };

    filteredItems.forEach(item => {
      const withoutParens = item.replace(/\([^\)]*\)/g, '');
      const replaced = withoutParens.replace(/\band\b/gi, ',').replace(/\s{2,}/g, ' ');
      const splits = replaced.split(/\bor\b/i).map(piece => piece.trim()).filter(Boolean);
      if (splits.length > 1) {
        splits.forEach(addQuery);
      } else {
        addQuery(replaced);
      }
    });

    if (!searchQueries.length) {
      addQuery(suggestion.items.join(', '));
    }
    const cacheKey = `${message.id}-${suggestion.title}-${searchQueries.join('|')}`;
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

    launchSearchFromPrompt(searchQueries.join(', '), intro, {
      limit: searchQueries.length || suggestion.items.length,
      enableFeedback: true,
      allowShowMore: false,
      multiItemQueries: searchQueries
    }).then(resultMessageId => {
      if (resultMessageId) {
        styleSuggestionCache.set(cacheKey, resultMessageId);
      }
    });
  }, [formatProductPrice, launchSearchFromPrompt]);

  const startWeeklyPlanChat = useCallback(async () => {
    Keyboard.dismiss();

    // Fetch weather, rich wardrobe context, and rich items in parallel
    const [weatherSummary, wardrobeSummary, richItems] = await Promise.all([
      weatherService.getWeatherSummary().catch(() => null),
      user?.id ? wardrobeContextService.getRichSummary(user.id).catch(() => null) : null,
      user?.id ? wardrobeContextService.getRichItems(user.id).catch(() => []) : [],
    ]);

    // Build styling constraints from rules engine + wardrobe graph
    let constraintsText: string | null = null;
    const plannerDays = usePlannerStore.getState().days;
    if (richItems.length > 0) {
      const constraints = buildStylingConstraints(richItems, plannerDays, weatherSummary);
      constraintsText = constraints.text;

      // Add wardrobe graph insights (gap analysis)
      try {
        const graph = await getWardrobeGraph(plannerDays, richItems);
        const gapText = formatGapAnalysis(graph);
        if (gapText) {
          constraintsText = constraintsText + '\n\n' + gapText;
        }
      } catch { /* non-critical */ }
    }

    // Get taste profile from behavior feedback
    const tasteProfile = useFeedbackStore.getState().getTasteProfile();

    // Show user message immediately
    const userMsg = 'Help me plan outfits for this week based on my wardrobe and the weather.';
    const messageId = Date.now().toString();
    const userMessage: ChatMessage = {
      id: messageId,
      text: userMsg,
      isUser: true,
      timestamp: new Date(),
    };
    appendMessage(userMessage);
    void persistSessionMessage(userMessage);

    // Create a placeholder assistant message for pipeline progress
    const assistantMessageId = (Date.now() + 1).toString();
    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      text: 'Analyzing your wardrobe...',
      isUser: false,
      timestamp: new Date(),
    };
    appendMessage(assistantMessage);
    setIsTyping(true);

    const stageLabels: Record<PipelineStage, string> = {
      strategy: 'Analyzing your wardrobe...',
      selection: 'Selecting outfits...',
      critique: 'Quality checking...',
      complete: '',
      fallback: 'Generating plan...',
    };

    // Attempt the 3-step pipeline
    if (wardrobeSummary) {
      try {
        const finalText = await weeklyPlanPipeline.execute(
          {
            wardrobeContext: wardrobeSummary,
            weatherContext: weatherSummary,
            stylingConstraints: constraintsText,
            tasteProfile,
            userMessage: userMsg,
          },
          {
            onStageChange: (stage) => {
              const label = stageLabels[stage];
              if (label) {
                setMessages(prev => prev.map(msg =>
                  msg.id === assistantMessageId ? { ...msg, text: label } : msg
                ));
              }
            },
            onComplete: () => {},
            onError: () => {},
          }
        );

        // Parse and enrich the pipeline output
        const isWeeklyPlan = isWeeklyPlanResponse(finalText);
        let weeklyPlanData: ChatMessage['weeklyPlanData'] = undefined;

        if (isWeeklyPlan) {
          const parsed = parseWeeklyPlan(finalText);
          if (parsed) {
            if (wardrobeItemsRef.current.length === 0 && user?.id) {
              try {
                wardrobeItemsRef.current = await searchItemToWardrobeService.getWardrobeItems(user.id);
              } catch { /* non-critical */ }
            }
            if (wardrobeItemsRef.current.length > 0) {
              for (const dk of Object.keys(parsed.outfits)) {
                parsed.outfits[dk].items = enrichOutfitItems(parsed.outfits[dk].items, wardrobeItemsRef.current);
              }
            }
            weeklyPlanData = { outfits: parsed.outfits, savedDays: {} };
          }
        }

        const introText = stripItemTags(finalText).split('\n').filter(l => l.trim()).slice(0, 2).join('\n').trim();

        setMessages(prev => prev.map(msg => {
          if (msg.id !== assistantMessageId) return msg;
          return {
            ...msg,
            text: weeklyPlanData ? introText : finalText,
            originalText: finalText,
            isWeeklyPlan,
            weeklyPlanData,
            planSaved: false,
          };
        }));
        setIsTyping(false);

        void persistSessionMessage({
          id: assistantMessageId,
          text: stripItemTags(finalText).slice(0, 500),
          isUser: false,
          timestamp: new Date(),
        });

        setTimeout(() => textInputRef.current?.focus(), 120);
        return;
      } catch {
        // Pipeline failed — fall through to single-pass
      }
    }

    // Fallback: single-pass generation via sendChatMessage
    setMessages(prev => prev.filter(msg => msg.id !== assistantMessageId));
    setIsTyping(false);

    const contextParts: string[] = [];
    if (weatherSummary) contextParts.push(`[Weather]\n${weatherSummary}`);
    if (wardrobeSummary) contextParts.push(`[Wardrobe]\n${wardrobeSummary}`);
    if (constraintsText) contextParts.push(constraintsText);
    if (tasteProfile) contextParts.push(`[User Preferences]\n${tasteProfile}`);
    contextParts.push('Instructions: Suggest a day-by-day lineup using wardrobe items where possible. Use [w:Item Name] for wardrobe items and [s:Item Description] for new suggestions.');

    void sendChatMessage(userMsg, { skipSearch: true, extraContext: contextParts.join('\n\n') });
    setTimeout(() => textInputRef.current?.focus(), 120);
  }, [sendChatMessage, user?.id, appendMessage, persistSessionMessage]);

  const OCCASIONS = useMemo(() => [
    { id: 'work', label: 'Work / Office', Icon: Briefcase, prompt: 'Help me put together a polished office outfit.' },
    { id: 'party', label: 'Party / Night Out', Icon: PartyPopper, prompt: 'Style me for a night out, something fun and eye-catching.' },
    { id: 'wedding', label: 'Wedding', Icon: Heart, prompt: 'I need an outfit for a wedding, elegant but not upstaging the couple.' },
    { id: 'vacation', label: 'Vacation', Icon: Plane, prompt: 'Help me build a vacation outfit that is stylish and comfortable.' },
    { id: 'date', label: 'Date Night', Icon: GlassWater, prompt: 'Style me for a date night, confident and put-together.' },
    { id: 'formal', label: 'Formal Event', Icon: GraduationCap, prompt: 'I have a formal event coming up, help me dress appropriately.' },
    { id: 'athleisure', label: 'Athleisure', Icon: Dumbbell, prompt: 'Put together a sporty athleisure look I can wear casually.' },
    { id: 'casual', label: 'Casual Weekend', Icon: Sun, prompt: 'Help me with a relaxed weekend outfit, effortless but stylish.' }
  ], []);

  const handleOccasionSelect = useCallback(async (occasion: typeof OCCASIONS[number]) => {
    setShowOccasionPicker(false);
    Keyboard.dismiss();

    // Wardrobe context goes through contextSummary, not the user message
    const wardrobeSummary = user?.id
      ? await wardrobeContextService.getSummary(user.id).catch(() => null)
      : null;

    const extraContext = wardrobeSummary
      ? `[Wardrobe]\n${wardrobeSummary}\n\nUse [w:Item Name] for wardrobe items and [s:Item Description] for new suggestions.`
      : undefined;

    void sendChatMessage(occasion.prompt, { skipSearch: true, extraContext });
    setTimeout(() => textInputRef.current?.focus(), 120);
  }, [sendChatMessage, user?.id]);

  const quickActions = useMemo(() => [
    {
      id: 'scan-outfit',
      title: 'View trending outfits this week',
      description: 'See what styles are hot right now.',
      Icon: TrendingUp,
      onPress: () => {
        Keyboard.dismiss();
        navigation.navigate('SearchScreen', { mode: 'trending' });
      }
    },
    {
      id: 'weekly-fits',
      title: 'Plan my weekly fits',
      description: 'Start a chat to map outfits for the week with Gem.',
      Icon: Calendar,
      onPress: startWeeklyPlanChat
    },
    {
      id: 'trend-search',
      title: 'Find pieces',
      description: 'Search and discover items to shop right now.',
      Icon: SearchIcon,
      onPress: () => {
        Keyboard.dismiss();
        navigation.navigate('SearchScreen', { mode: 'search' });
      }
    },
    {
      id: 'dress-occasion',
      title: 'Dress for an occasion',
      description: 'Get outfit advice for any event or setting.',
      Icon: Sparkles,
      onPress: () => {
        setShowOccasionPicker(prev => !prev);
      }
    }
  ], [handleAddPhoto, navigation, personalizationProfile, startWeeklyPlanChat]);

  const renderMessage = useCallback(({ item }: { item: ChatMessage }) => {
    const lines = item.text.split('\n');
    const shouldTruncate = lines.length > 3 && !item.isExpanded;
    const contentText = shouldTruncate ? lines.slice(0, 3).join('\n') : item.text;
    const visibleResults = item.searchResults?.length
      ? item.searchResults.slice(0, item.visibleSearchResultCount ?? item.searchResults.length)
      : [];

    // Hide empty placeholder messages (streaming not yet started)
    const hasContent = item.text.trim().length > 0
      || item.isWeeklyPlan
      || item.outfitData
      || item.productReference
      || item.quickPrompts?.length
      || item.styleSuggestions?.length
      || visibleResults.length > 0;
    if (!hasContent) return null;

    // Hide the raw streaming text while the skeleton loader is showing
    // (prevents the raw plan markdown from flashing before cards render)
    if (streamingMessageIdRef.current === item.id && streamingStatus) return null;

    // Weekly plan cards render outside the message bubble
    if (item.isWeeklyPlan && item.weeklyPlanData && !item.isUser) {
      return (
        <WeeklyPlanCollages
          weeklyPlanData={item.weeklyPlanData}
          onEditDay={(dateKey) => setEditingDay({ messageId: item.id, dateKey })}
          onSaveDay={(dateKey) => handleSaveDayToPlanner(item.id, dateKey)}
          onSuggestionPress={(outfitItem) => {
            sendQuickMessage(`Find me a ${outfitItem.name}`);
          }}
        />
      );
    }

    // Single outfit card renders outside the message bubble
    if (item.outfitData && !item.isUser) {
      return (
        <View>
          {item.text.trim() ? (
            <View style={[styles.messageContainer, styles.aiMessage]}>
              <Text style={styles.messageText}>{item.text}</Text>
            </View>
          ) : null}
          <View style={{ marginTop: 8 }}>
            <OutfitCollage
              outfit={item.outfitData}
              dateLabel="today"
              whiteBackground
              onSave={() => handleSaveOutfitToPlanner(item.id)}
              isSaved={!!item.outfitSaved}
            />
          </View>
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
  }, [formatProductPrice, handleComplementaryChoice, handleProductPreview, handleQuickPromptPress, handleSearchFeedback, handleShowMoreInline, handleStyleSuggestionSearch, handleWardrobeChipPress, handleSuggestionChipPress, handleSaveDayToPlanner, handleSaveOutfitToPlanner, sendQuickMessage]);

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => {
              Keyboard.dismiss();
              void loadHistory();
            }}
            accessibilityRole="button"
            accessibilityLabel="Open chat history"
            accessibilityHint="View and resume previous conversations"
          >
            <Menu size={20} color={colors.text.primary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{chatHeading}</Text>
          <View style={styles.headerActions}>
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
          <ScrollView contentContainerStyle={[styles.emptyStateContent, { paddingBottom: messageContentPaddingBottom }]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.quickActionsGrid}>
              {quickActions.map(({ id, title, description, Icon, onPress }) => (
                <TouchableOpacity key={id} style={styles.quickActionCard} onPress={onPress} activeOpacity={0.9}>
                  <View style={styles.quickActionIconWrapper}>
                    <Icon size={24} color={colors.primary} />
                  </View>
                  <View style={styles.quickActionTextGroup}>
                    <Text style={styles.quickActionTitle}>{title}</Text>
                    <Text style={styles.quickActionDescription}>{description}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>

            {showOccasionPicker && (
              <View style={styles.occasionPickerContainer}>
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
              <Image source={{ uri: attachment.uri }} style={styles.attachmentImage} />
              {visionAnalysis ? (
                <View style={styles.attachmentInfo}>
                  <Text style={styles.attachmentLabel}>{visionAnalysis.category}</Text>
                  <Text style={styles.attachmentSubtitle}>{visionAnalysis.colors.primary}</Text>
                </View>
              ) : null}
              <TouchableOpacity style={styles.removeAttachmentButton} onPress={handleRemoveAttachment}>
                <X size={14} color="#fff" />
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.inputContainer}>
            <TouchableOpacity style={styles.addPhotoButtonInput} onPress={handleAddPhoto}>
              {isAnalyzingImage ? (
                <ActivityIndicator size="small" color={colors.primary} />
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

            <TouchableOpacity
              style={[styles.sendButton, (!inputText.trim() || isTyping) && styles.sendButtonDisabled]}
              onPress={handleSend}
              disabled={!inputText.trim() || isTyping}
            >
              <Send size={18} color={(!inputText.trim() || isTyping) ? colors.text.secondary : '#fff'} />
            </TouchableOpacity>
          </View>

        </View>
      </KeyboardAvoidingView>

      {selectedProduct ? (
        <ProductPreviewModal
          visible
          product={selectedProduct}
          onClose={closeProductPreview}
          onAddToWardrobe={() => handleAddToWardrobe(selectedProduct)}
          onTryOn={() => handleTryOn(selectedProduct)}
          onViewMoreLikeThis={handleViewMoreLikeThis}
        />
      ) : null}

      <Modal
        visible={historyVisible}
        transparent
        onRequestClose={closeHistory}
      >
        <View style={styles.historyOverlay}>
          <Animated.View
            style={[
              styles.historySheet,
              {
                width: HISTORY_DRAWER_WIDTH,
                paddingTop: insets.top + 10,
                height: '100%',
                transform: [{ translateX: historySlideAnim }]
              }
            ]}
          >
            <View style={styles.historyHeader}>
              <View style={styles.historyHeaderText}>
                <Text style={styles.historyTitle}>Chat history</Text>
              </View>
            </View>
            <View style={styles.historyAccent} />

            {historyLoading ? (
              <View style={styles.historyPlaceholder}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.historyPlaceholderText}>Loading your past chats…</Text>
              </View>
            ) : historyError ? (
              <View style={styles.historyPlaceholder}>
                <Text style={styles.historyPlaceholderText}>{historyError}</Text>
              </View>
            ) : historySessions.length === 0 ? (
              <View style={styles.historyPlaceholder}>
                <Text style={styles.historyPlaceholderTitle}>No conversations yet</Text>
                <Text style={styles.historyPlaceholderText}>Start chatting and your sessions will appear here.</Text>
              </View>
            ) : (
              <FlatList
                data={historySessions}
                keyExtractor={item => item.id}
                renderItem={({ item }) => {
                  const preview =
                    item.messages?.find(msg => msg.role === 'assistant')?.content ||
                    item.messages?.[0]?.content ||
                    'Tap to resume this chat';

                  return (
                    <TouchableOpacity style={styles.historyRow} onPress={() => handleSelectHistory(item)}>
                      <View style={styles.historyTextGroup}>
                        <Text style={styles.historyRowTitle} numberOfLines={1}>
                          {item.session_topic || deriveHeadingFromMessages(item.messages)}
                        </Text>
                        <Text style={styles.historyRowMeta} numberOfLines={1}>
                          {preview}
                        </Text>
                      </View>
                      <ChevronRight size={16} color={colors.text.secondary} />
                    </TouchableOpacity>
                  );
                }}
                ItemSeparatorComponent={() => <View style={styles.historyDivider} />}
              />
            )}
          </Animated.View>
          <TouchableOpacity style={styles.historyBackdrop} activeOpacity={1} onPress={closeHistory} />
        </View>
      </Modal>
      <PlannerSheet />
      <FeatureTip id="tip_chat_planner" />
      {editingDay && (() => {
        const msg = messages.find(m => m.id === editingDay.messageId);
        const outfit = msg?.weeklyPlanData?.outfits[editingDay.dateKey];
        if (!outfit) return null;
        return (
          <OutfitEditModal
            visible
            dateKey={editingDay.dateKey}
            outfit={outfit}
            wardrobeItems={wardrobeItemsRef.current}
            onClose={() => setEditingDay(null)}
            onSwapItem={(itemIndex, newItem) =>
              handleSwapOutfitItem(editingDay.messageId, editingDay.dateKey, itemIndex, newItem)
            }
            onSave={() => {
              handleSaveDayToPlanner(editingDay.messageId, editingDay.dateKey);
            }}
            onSearchForItem={(name) => {
              setEditingDay(null);
              sendQuickMessage(`Find me a ${name}`);
            }}
            isSaved={!!msg?.weeklyPlanData?.savedDays[editingDay.dateKey]}
          />
        );
      })()}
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
  streamingStatusWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12
  },
  streamingStatusText: {
    fontSize: 13,
    color: colors.text.secondary,
    fontStyle: 'italic'
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary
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
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.15)',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3
  },
  quickActionIconWrapper: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(17, 24, 39, 0.12)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickActionTextGroup: {
    marginTop: 14,
    gap: 6
  },
  quickActionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary
  },
  quickActionDescription: {
    fontSize: 13,
    color: colors.text.secondary,
    lineHeight: 18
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
  userMessage: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary
  },
  aiMessage: {
    alignSelf: 'flex-start',
    backgroundColor: colors.background.off
  },
  messageText: {
    fontSize: 16,
    lineHeight: 22
  },
  userMessageText: {
    color: '#fff'
  },
  aiMessageText: {
    color: colors.text.primary
  },
  errorMessage: {
    color: '#f55'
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
  historyOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'stretch'
  },
  historySheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingRight: 4
  },
  historyAccent: {
    height: 3,
    backgroundColor: colors.primary,
    borderRadius: 999,
    marginBottom: 12,
    marginRight: 12
  },
  historyHeaderText: {
    flex: 1,
    marginRight: 12
  },
  historyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary
  },
  historyBackdrop: {
    flex: 1
  },
  historyPlaceholder: {
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  historyPlaceholderTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 4
  },
  historyPlaceholderText: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center'
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12
  },
  historyTextGroup: {
    flex: 1,
    marginRight: 8
  },
  historyRowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary
  },
  historyRowMeta: {
    marginTop: 2,
    fontSize: 12,
    color: colors.text.secondary
  },
  historyDivider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.05)'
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
    backgroundColor: colors.background.off,
    borderRadius: 16,
    padding: 8,
    marginBottom: 12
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
    marginLeft: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center'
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
