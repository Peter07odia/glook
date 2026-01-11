import { SearchIntent } from './types';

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
