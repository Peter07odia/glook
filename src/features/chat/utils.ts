import {
  ClarificationChip,
  ExpectedResponseKind,
  SearchIntent,
  ShoppingClarificationState,
  ShoppingSlotId
} from './types';
import { resolveStyleId } from '../style/styleOntology';

export const CHAT_BUSY_MESSAGE = 'Gem is busy right now. Please try again in a moment.';

export const CHAT_OCCASIONS = [
  { id: 'work', label: 'Work / Office', prompt: 'Help me put together a polished office outfit.' },
  { id: 'party', label: 'Party / Night Out', prompt: 'Style me for a night out, something fun and eye-catching.' },
  { id: 'wedding', label: 'Wedding', prompt: 'I need an outfit for a wedding.' },
  { id: 'vacation', label: 'Vacation', prompt: 'Help me build a vacation outfit that is stylish and comfortable.' },
  { id: 'date', label: 'Date Night', prompt: 'Style me for a date night, confident and put-together.' },
  { id: 'formal', label: 'Formal Event', prompt: 'I have a formal event coming up, help me dress appropriately.' },
  { id: 'athleisure', label: 'Athleisure', prompt: 'Put together a sporty athleisure look I can wear casually.' },
  { id: 'casual', label: 'Casual Weekend', prompt: 'Help me with a relaxed weekend outfit, effortless but stylish.' }
] as const;

export interface OccasionDetailOption {
  label: string;
  /** Sentence appended to the occasion prompt when this chip is tapped. */
  promptSuffix: string;
}

/** One deterministic follow-up question per occasion — a real stylist asks before dressing you. */
export const OCCASION_DETAIL_QUESTIONS: Record<
  typeof CHAT_OCCASIONS[number]['id'],
  { question: string; options: OccasionDetailOption[] }
> = {
  work: {
    question: 'What kind of work day?',
    options: [
      { label: 'Big meeting', promptSuffix: 'I have an important meeting, so lean polished and sharp.' },
      { label: 'Regular day', promptSuffix: 'Just a regular day at the office.' },
      { label: 'Casual office', promptSuffix: 'My office is fairly casual, so smart casual works.' },
    ],
  },
  party: {
    question: 'What kind of night?',
    options: [
      { label: 'Dinner & drinks', promptSuffix: 'It is a dinner and drinks kind of night.' },
      { label: 'Club / dancing', promptSuffix: 'We are going dancing, so something I can move in.' },
      { label: 'House party', promptSuffix: 'It is a relaxed house party.' },
    ],
  },
  wedding: {
    question: "What's the dress code?",
    options: [
      { label: 'Black tie', promptSuffix: 'The dress code is black tie.' },
      { label: 'Cocktail', promptSuffix: 'The dress code is cocktail attire.' },
      { label: 'Semi-formal', promptSuffix: 'The dress code is semi-formal.' },
      { label: 'Not sure', promptSuffix: 'I am not sure of the dress code, so keep it safely elegant.' },
    ],
  },
  vacation: {
    question: 'What kind of trip?',
    options: [
      { label: 'Beach / warm', promptSuffix: 'It is a warm beach destination.' },
      { label: 'City break', promptSuffix: 'It is a city trip with lots of walking.' },
      { label: 'Cooler weather', promptSuffix: 'The destination is on the cooler side.' },
    ],
  },
  date: {
    question: "What's the plan?",
    options: [
      { label: 'Dinner', promptSuffix: 'We are going to dinner.' },
      { label: 'Drinks', promptSuffix: 'We are meeting for drinks.' },
      { label: 'Daytime', promptSuffix: 'It is a daytime date.' },
    ],
  },
  formal: {
    question: 'How formal?',
    options: [
      { label: 'Black tie', promptSuffix: 'It is black tie.' },
      { label: 'Business formal', promptSuffix: 'It is business formal.' },
      { label: 'Cocktail', promptSuffix: 'It is cocktail attire.' },
    ],
  },
  athleisure: {
    question: "What's the vibe?",
    options: [
      { label: 'Gym-ready', promptSuffix: 'I want it gym-ready but presentable.' },
      { label: 'Errands', promptSuffix: 'It is for errands, comfort first.' },
      { label: 'Coffee with friends', promptSuffix: 'I am meeting friends casually.' },
    ],
  },
  casual: {
    question: 'Where are you headed?',
    options: [
      { label: 'Brunch', promptSuffix: 'We are doing weekend brunch.' },
      { label: 'Hanging out', promptSuffix: 'Just hanging out, comfort first.' },
      { label: 'Walking around', promptSuffix: 'Lots of walking, keep it comfortable.' },
    ],
  },
};

export type ShoppingSearchResolution =
  | {
      action: 'clarify';
      baseItem: string;
      originalQuery: string;
      searchQuery?: undefined;
    }
  | {
      action: 'search';
      searchQuery: string;
      baseItem?: string;
      originalQuery?: string;
    }
  | {
      action: 'inspiration';
      searchQuery?: undefined;
      baseItem?: string;
      originalQuery?: string;
    };

/** Next UI move produced by the clarification state machine. */
export type ClarificationStep =
  | { kind: 'ask_slot'; state: ShoppingClarificationState; message: string; chips: ClarificationChip[] }
  | { kind: 'confirm_done'; state: ShoppingClarificationState; message: string; chips: ClarificationChip[] }
  | { kind: 'search'; state: ShoppingClarificationState; searchQuery: string }
  | { kind: 'exit' };

const GREETING_WORDS = ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening'];
const SEARCH_VERB_REGEX = /\b(find|search|show(?:\sme)?|get(?:\sme)?|buy|purchase|looking for|shop for|need|want|would like|recommend|suggest|source|grab|pick up|hunt for|track down)\b/;
const DIRECT_ITEM_KEYWORDS = [
  'dress', 'shirt', 'pants', 'jeans', 'skirt', 'top', 'blouse', 'sweater', 'jacket', 'coat',
  'suit', 'blazer', 'heels', 'shoes', 'boots', 'bag', 'handbag', 'purse', 'hoodie', 'tuxedo',
  'tux', 'gown', 'evening gown', 'sneakers', 'trainers', 'loafers', 'sandals', 'heels', 'flats',
  'dress shoes', 'oxfords', 'chinos', 'outerwear', 'cardigan', 'knit', 'jumpsuit', 'romper',
  'outfit', 'look', 'ensemble', 'accessory', 'belt', 'hat', 'scarf', 'gloves'
];
const URGENCY_KEYWORDS = ['budget', 'budget-friendly', 'affordable', 'cheap', 'under', 'on sale', 'deal'];
const OUTFIT_REQUEST_REGEX = /\b(outfit|dress for|what should i wear|help me wear|style me|look|fit)\b/i;
const OCCASION_REGEX = /\b(work|office|meeting|date|night out|party|wedding|vacation|travel|formal|interview|brunch|casual|weekend|gym|workout|event|dinner)\b/i;
const COLOR_OR_WASH_REGEX = /\b(black|white|cream|ivory|navy|blue|green|pink|red|burgundy|grey|gray|brown|tan|beige|neutral|dark wash|light wash|medium wash|acid wash|stone wash|indigo|denim)\b/i;
const FIT_OR_STYLE_REGEX = /\b(straight(?:-leg)?|wide(?:-leg)?|skinny|slim|relaxed|loose|baggy|bootcut|flare|flared|mom|boyfriend|girlfriend|cargo|tailored|high-waist(?:ed)?|low-rise|mid-rise|classic|minimal|edgy|chic|vintage|streetwear|workwear)\b/i;
// "luxury" is a style/quality tier, not a price ceiling — it belongs to style
// vocabulary, not budget. Counting it here mislabeled quiet-luxury requests.
const BUDGET_REGEX = /\b(under|below|less than|around|budget|affordable|cheap|sale|deal|splurge|\$\s*\d{2,4})\b/i;
const GENERIC_MESSAGE_REGEX = /^(hi|hello|hey|yo|sup|thanks|thank you|ok|okay|yes|no|nah|nope|lol|haha|test|testing|help|\?+|[a-z]{1,2})[!.?\s]*$/i;

const normalizeShoppingText = (value: string) =>
  value
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/[’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

// Shoppers often type the singular ("a jean", "a sneaker") for items the
// catalog keywords only list in plural form.
const SINGULAR_ITEM_ALIASES: Record<string, string> = {
  jean: 'jeans',
  sneaker: 'sneakers',
  trainer: 'trainers',
  loafer: 'loafers',
  sandal: 'sandals',
  boot: 'boots',
  heel: 'heels',
};

const extractBaseItem = (rawQuery: string): string | undefined => {
  const query = normalizeShoppingText(rawQuery);
  const productKeywords = DIRECT_ITEM_KEYWORDS
    .filter(keyword => !['outfit', 'look', 'ensemble', 'accessory'].includes(keyword))
    .sort((a, b) => b.length - a.length);

  const match = productKeywords.find(keyword => new RegExp(`\\b${keyword.replace(/\s+/g, '\\s+')}\\b`, 'i').test(query));
  if (match) {
    return match;
  }

  const singular = Object.keys(SINGULAR_ITEM_ALIASES).find(
    keyword => new RegExp(`\\b${keyword}\\b`, 'i').test(query)
  );
  return singular ? SINGULAR_ITEM_ALIASES[singular] : undefined;
};

const hasEnoughShoppingSpecificity = (rawQuery: string) => {
  const query = normalizeShoppingText(rawQuery);

  // A recognized named style is a concrete detail — but some ontology aliases
  // ("relaxed", "classic", "vintage"…) are also FIT_OR_STYLE_REGEX words. To
  // avoid counting the same token twice, only credit a style signal when a
  // style still resolves after removing what the fit regex already matched.
  const queryWithoutFit = query.replace(FIT_OR_STYLE_REGEX, ' ');
  const hasIndependentStyle = resolveStyleId(queryWithoutFit) !== null;

  const signals = [
    COLOR_OR_WASH_REGEX.test(query),
    FIT_OR_STYLE_REGEX.test(query),
    OCCASION_REGEX.test(query),
    BUDGET_REGEX.test(query),
    hasIndependentStyle,
  ].filter(Boolean).length;

  // Two or more concrete details means the user already told us what they
  // want; fewer than two enters the chip-driven clarification flow with any
  // detected detail pre-filled.
  return signals >= 2;
};

export const resolveShoppingSearchIntent = (rawQuery: string): ShoppingSearchResolution => {
  const query = normalizeShoppingText(rawQuery);
  if (!query) {
    return { action: 'inspiration' };
  }

  if (GREETING_WORDS.some(greeting => query === greeting || query.startsWith(`${greeting} `))) {
    return { action: 'inspiration' };
  }

  if (GENERIC_MESSAGE_REGEX.test(query)) {
    return { action: 'inspiration' };
  }

  if (OUTFIT_REQUEST_REGEX.test(query)) {
    return { action: 'inspiration' };
  }

  const hasShoppingVerb = SEARCH_VERB_REGEX.test(query);
  const baseItem = extractBaseItem(query);

  if (!hasShoppingVerb || !baseItem) {
    return { action: 'inspiration' };
  }

  if (!hasEnoughShoppingSpecificity(query)) {
    return {
      action: 'clarify',
      baseItem,
      originalQuery: rawQuery,
    };
  }

  return {
    action: 'search',
    baseItem,
    originalQuery: rawQuery,
    searchQuery: rawQuery.trim(),
  };
};

// ── Chip-driven shopping clarification state machine ────────────────────────
// Gem asks one slot question at a time with structured chips, confirms with
// Yes/No after every answer, and only searches once the user confirms. Gemini
// is intentionally kept out of this control flow.

const SLOT_ORDER: ShoppingSlotId[] = ['fit', 'occasion', 'color', 'budget'];

const FOOTWEAR_REGEX = /\b(shoes|heels|boots|sneakers|trainers|loafers|sandals|flats|oxfords)\b/i;
const BOTTOMS_REGEX = /\b(jeans|denim|pants|chinos)\b/i;
const DRESS_LIKE_REGEX = /\b(dress|gown|skirt|jumpsuit|romper)\b/i;
const PLURAL_ITEM_REGEX = /\b(jeans|pants|chinos|shoes|heels|boots|sneakers|trainers|loafers|sandals|flats|oxfords|gloves)\b/i;

const YES_REPLY_REGEX = /^(yes|yeah|yep|yup|sure|ok|okay|that'?s all|that is all|done|go ahead|search)[!. ]*$/i;
const NO_REPLY_REGEX = /^(no|nope|nah|not yet|not really|not quite)[!. ]*$/i;
const BUDGET_PHRASE_REGEX = /\b(?:under|below|less than|around)\s*\$?\s*\d{2,4}\b|\$\s*\d{2,4}\b/i;
const QUESTION_REPLY_REGEX = /^(what|why|how|when|where|who|which|can|could|do|does|should|would|are|is)\b/i;

export const DONE_CONFIRMATION_MESSAGE = 'Is that all you need?';

/** Footwear has no meaningful fit question; everything else uses the full order. */
export const getSlotOrderForItem = (baseItem: string): ShoppingSlotId[] =>
  FOOTWEAR_REGEX.test(baseItem) ? SLOT_ORDER.filter(slot => slot !== 'fit') : [...SLOT_ORDER];

const buildSlotQuestion = (slot: ShoppingSlotId, baseItem: string): string => {
  const pronoun = PLURAL_ITEM_REGEX.test(baseItem) ? 'them' : 'it';
  switch (slot) {
    case 'fit':
      return 'What fit are you looking for?';
    case 'occasion':
      return `Where do you want to wear ${pronoun}?`;
    case 'color':
      return BOTTOMS_REGEX.test(baseItem) ? 'What wash or color do you want?' : 'What color do you want?';
    case 'budget':
      return 'Any price range?';
  }
};

const buildSlotChips = (slot: ShoppingSlotId, baseItem: string): ClarificationChip[] => {
  const chip = (label: string, value: string): ClarificationChip => ({ label, action: 'select_slot', slot, value });

  switch (slot) {
    case 'fit':
      if (BOTTOMS_REGEX.test(baseItem)) {
        return [
          chip('Relaxed fit', 'relaxed fit'),
          chip('Straight fit', 'straight fit'),
          chip('Slim fit', 'slim fit'),
          chip('Bootcut', 'bootcut'),
        ];
      }
      if (DRESS_LIKE_REGEX.test(baseItem)) {
        return [
          chip('Fitted', 'fitted'),
          chip('A-line', 'a-line'),
          chip('Flowy', 'flowy'),
          chip('Bodycon', 'bodycon'),
        ];
      }
      return [
        chip('Relaxed fit', 'relaxed fit'),
        chip('Regular fit', 'regular fit'),
        chip('Slim fit', 'slim fit'),
        chip('Oversized', 'oversized'),
      ];
    case 'occasion':
      return [
        chip('Casual', 'casual'),
        chip('Work', 'for work'),
        chip('Night out', 'for a night out'),
        chip('Travel', 'for travel'),
      ];
    case 'color':
      if (BOTTOMS_REGEX.test(baseItem)) {
        return [
          chip('Dark wash', 'dark wash'),
          chip('Light wash', 'light wash'),
          chip('Black', 'black'),
          chip('Blue', 'blue'),
        ];
      }
      return [
        chip('Black', 'black'),
        chip('White', 'white'),
        chip('Blue', 'blue'),
        chip('Neutral tones', 'neutral'),
      ];
    case 'budget':
      return [
        chip('Under $50', 'under $50'),
        chip('Under $100', 'under $100'),
        chip('Under $150', 'under $150'),
        chip('No budget', ''),
      ];
  }
};

const buildDoneChips = (): ClarificationChip[] => [
  { label: 'Yes', action: 'confirm_yes' },
  { label: 'No', action: 'confirm_no' },
];

/** Pulls already-stated slot values out of free text so they are never asked again. */
export const detectFilledSlots = (rawText: string): Partial<Record<ShoppingSlotId, string>> => {
  const text = normalizeShoppingText(rawText);
  const filled: Partial<Record<ShoppingSlotId, string>> = {};

  const fitMatch = text.match(FIT_OR_STYLE_REGEX);
  if (fitMatch) {
    filled.fit = fitMatch[0];
  }

  const colorMatch = text.match(COLOR_OR_WASH_REGEX);
  if (colorMatch && colorMatch[0] !== 'denim') {
    filled.color = colorMatch[0];
  }

  const occasionMatch = text.match(OCCASION_REGEX);
  if (occasionMatch) {
    filled.occasion = occasionMatch[0];
  }

  const budgetMatch = text.match(BUDGET_PHRASE_REGEX);
  if (budgetMatch) {
    filled.budget = budgetMatch[0].replace(/\s+/g, ' ').trim();
  } else if (/\b(affordable|cheap|budget-friendly|budget)\b/i.test(text)) {
    filled.budget = 'affordable';
  }

  return filled;
};

const PREFIX_OCCASION_REGEX = /^(casual|smart casual|athleisure|weekend)$/i;

/** Merges all collected slots and the base item into one shoppable query. */
export const buildClarifiedSearchQuery = (state: ShoppingClarificationState): string => {
  const { selectedSlots, baseItem } = state;
  const occasion = selectedSlots.occasion?.trim();
  const occasionIsPrefix = occasion ? PREFIX_OCCASION_REGEX.test(occasion) : false;

  const parts = [
    occasionIsPrefix ? occasion : null,
    selectedSlots.color,
    selectedSlots.fit,
    baseItem,
    occasion && !occasionIsPrefix
      ? (occasion.toLowerCase().startsWith('for ') ? occasion : `for ${occasion}`)
      : null,
    selectedSlots.budget || null,
  ];

  return parts
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const chooseNextSlot = (state: ShoppingClarificationState): ShoppingSlotId | null =>
  getSlotOrderForItem(state.baseItem).find(
    slot => !(slot in state.selectedSlots) && !state.askedSlots.includes(slot)
  ) ?? null;

const buildAskSlotStep = (state: ShoppingClarificationState, slot: ShoppingSlotId): ClarificationStep => ({
  kind: 'ask_slot',
  state: {
    ...state,
    pendingSlot: slot,
    askedSlots: state.askedSlots.includes(slot) ? state.askedSlots : [...state.askedSlots, slot],
    awaitingDoneConfirmation: false,
  },
  message: buildSlotQuestion(slot, state.baseItem),
  chips: buildSlotChips(slot, state.baseItem),
});

const buildConfirmStep = (state: ShoppingClarificationState): ClarificationStep => ({
  kind: 'confirm_done',
  state: { ...state, pendingSlot: null, awaitingDoneConfirmation: true },
  message: DONE_CONFIRMATION_MESSAGE,
  chips: buildDoneChips(),
});

const buildSearchStep = (state: ShoppingClarificationState): ClarificationStep => ({
  kind: 'search',
  state: { ...state, pendingSlot: null, awaitingDoneConfirmation: false },
  searchQuery: buildClarifiedSearchQuery(state),
});

const askNextSlotOrSearch = (state: ShoppingClarificationState): ClarificationStep => {
  const next = chooseNextSlot(state);
  return next ? buildAskSlotStep(state, next) : buildSearchStep(state);
};

/** Entry point: seeds slots from the original message, then asks the first missing one. */
export const startShoppingClarification = (baseItem: string, originalQuery: string): ClarificationStep => {
  const state: ShoppingClarificationState = {
    baseItem,
    originalQuery,
    selectedSlots: detectFilledSlots(originalQuery),
    askedSlots: [],
    pendingSlot: null,
    awaitingDoneConfirmation: false,
  };
  return askNextSlotOrSearch(state);
};

/** Deterministic transition for a tapped chip — no text parsing, no Gemini. */
export const applyClarificationChip = (
  state: ShoppingClarificationState,
  chip: ClarificationChip
): ClarificationStep => {
  switch (chip.action) {
    case 'select_slot': {
      if (!chip.slot) {
        return buildConfirmStep(state);
      }
      const merged: ShoppingClarificationState = {
        ...state,
        selectedSlots: chip.value
          ? { ...state.selectedSlots, [chip.slot]: chip.value }
          : state.selectedSlots,
        askedSlots: state.askedSlots.includes(chip.slot)
          ? state.askedSlots
          : [...state.askedSlots, chip.slot],
      };
      return buildConfirmStep(merged);
    }
    case 'confirm_yes':
      return buildSearchStep(state);
    case 'confirm_no':
      return askNextSlotOrSearch(state);
  }
};

/** Handles a typed reply while clarification is pending. `exit` hands the message back to the normal chat flow. */
export const applyTypedClarificationReply = (
  state: ShoppingClarificationState,
  rawText: string
): ClarificationStep => {
  const text = normalizeShoppingText(rawText);
  if (!text) {
    return { kind: 'exit' };
  }

  if (state.awaitingDoneConfirmation) {
    if (YES_REPLY_REGEX.test(text)) {
      return buildSearchStep(state);
    }
    if (NO_REPLY_REGEX.test(text)) {
      return askNextSlotOrSearch(state);
    }
  }

  if (
    GREETING_WORDS.some(greeting => text === greeting || text.startsWith(`${greeting} `)) ||
    GENERIC_MESSAGE_REGEX.test(text)
  ) {
    return { kind: 'exit' };
  }

  // Questions hand back to Gemini even when they mention slot words
  // ("what should I wear to a wedding?" must not fill the occasion slot).
  if (text.includes('?') || QUESTION_REPLY_REGEX.test(text)) {
    return { kind: 'exit' };
  }

  const filled = detectFilledSlots(text);
  if (!Object.keys(filled).length) {
    return { kind: 'exit' };
  }

  const merged: ShoppingClarificationState = {
    ...state,
    selectedSlots: { ...state.selectedSlots, ...filled },
    askedSlots: Array.from(
      new Set([
        ...state.askedSlots,
        ...(state.pendingSlot ? [state.pendingSlot] : []),
        ...(Object.keys(filled) as ShoppingSlotId[]),
      ])
    ),
  };
  return buildConfirmStep(merged);
};

export const detectSearchIntent = (rawQuery: string): SearchIntent => {
  const query = rawQuery.toLowerCase().trim();

  if (GREETING_WORDS.some(greeting => query === greeting || query.startsWith(`${greeting} `))) {
    return 'inspiration';
  }

  const hasSearchVerb = SEARCH_VERB_REGEX.test(query);
  const mentionsDirectItem = DIRECT_ITEM_KEYWORDS.some(keyword => query.includes(keyword));
  const mentionsUrgency = URGENCY_KEYWORDS.some(keyword => query.includes(keyword));
  const wordCount = query.split(/\s+/).filter(Boolean).length;

  if (mentionsDirectItem && (hasSearchVerb || mentionsUrgency || wordCount <= 8)) {
    return 'direct_search';
  }

  if (hasSearchVerb && mentionsDirectItem) {
    return 'direct_search';
  }

  return 'inspiration';
};

export const classifyExpectedResponseKind = (
  rawText: string,
  autoSearch: boolean
): ExpectedResponseKind => {
  const text = rawText.toLowerCase().trim();
  const isWeeklyPlan = /weekly|week.*fit|plan.*week/i.test(text);
  const isOutfitRequest = /\b(outfit|dress for|occasion|wear|look|fit|wedding|office|date|interview|party|event)\b/i.test(text);

  if (isWeeklyPlan) return 'weekly_plan';
  if (isOutfitRequest) return 'outfit';
  if (autoSearch) return 'search';
  return 'regular';
};

export const getChatFailureMessage = (failure?: unknown): string => {
  const backendPayloadPattern = /(^\s*[{[]|\"error\"|\"code\"|\"status\"|UNAVAILABLE|503|HTTP\s*5|high demand|model is currently experiencing)/i;
  const fallbackPattern = /Failed to process Emma|Streaming conversation failed|Local Emma conversation failed/i;

  const candidates =
    typeof failure === 'string' || failure instanceof Error
      ? [failure instanceof Error ? failure.message : failure]
      : failure && typeof failure === 'object'
        ? [
            (failure as { error?: unknown }).error,
            (failure as { message?: unknown }).message
          ]
            .filter(value => value !== undefined && value !== null)
            .map(String)
        : [];

  if (candidates.some(candidate => backendPayloadPattern.test(candidate) || fallbackPattern.test(candidate))) {
    return CHAT_BUSY_MESSAGE;
  }

  const message = candidates.find(candidate => candidate.trim().length > 0)?.trim() || '';
  if (!message) {
    return CHAT_BUSY_MESSAGE;
  }

  if (backendPayloadPattern.test(message)) {
    return CHAT_BUSY_MESSAGE;
  }

  if (fallbackPattern.test(message)) {
    return CHAT_BUSY_MESSAGE;
  }

  return message;
};
