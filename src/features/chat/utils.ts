import { ExpectedResponseKind, SearchIntent } from './types';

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
