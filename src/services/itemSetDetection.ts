export interface OutfitSetDetectionInput {
  name?: string | null;
  title?: string | null;
  category?: string | null;
  subCategory?: string | null;
  description?: string | null;
}

export interface OutfitSetDetectionResult {
  isSet: boolean;
  matchedKeyword?: string;
  reason?: 'title_rule';
}

const SET_PATTERNS: Array<{ keyword: string; pattern: RegExp }> = [
  { keyword: 'pant set', pattern: /\bpants?\s+set\b/i },
  { keyword: 'garment set', pattern: /\b(?:skirt|shorts?|dress|outfit|tracksuit|sweatsuit|lounge|knit|vest)\s+sets?\b/i },
  { keyword: 'scrub set', pattern: /\bscrub\s+set\b/i },
  { keyword: 'two piece', pattern: /\btwo[-\s]+piece\b/i },
  { keyword: '2 piece', pattern: /\b2[-\s]+piece\b/i },
  { keyword: 'co-ord', pattern: /\bco[-\s]?ord\b/i },
  { keyword: 'coord', pattern: /\bcoord\b/i },
  { keyword: 'matching set', pattern: /\bmatching\s+set\b/i },
  { keyword: 'up and down', pattern: /\bup\s+and\s+down\b/i },
  { keyword: 'top and bottom', pattern: /\btop\s+and\s+bottom\b/i },
  { keyword: 'shirt and pants', pattern: /\bshirt\s+and\s+pants\b/i },
  { keyword: 'conjunto', pattern: /\bconjunto(?:\s+de)?\s+(?:pantal[oó]n|falda|chaleco)\b/i },
];

const NON_OUTFIT_ITEM = /\b(?:necklaces?|pendants?|earrings?|bracelets?|jewel(?:ry|lery)|rings?|sunglasses|bags?|purses?|clutch(?:es)?|shoes?|sandals?|sneakers?|boots?|heels?)\b/i;
const SINGLE_GARMENT = /\b(?:tops?|shirts?|blouses?|sweaters?|hoodies?|jackets?|coats?|blazers?|cardigans?|dress(?:es)?|gowns?|pants?|jeans?|skirts?|shorts?|leggings?|pantal[oó]n|vestido)\b/i;

export function detectOutfitSetFromText(input: OutfitSetDetectionInput): OutfitSetDetectionResult {
  // An accessory bundle or pair of shoes is never a coordinated clothing set.
  if (/^(?:accessories|accessory|shoes|footwear)$/i.test(input.category?.trim() || '')) return { isSet: false };
  const titles = [input.name, input.title].filter((value): value is string => Boolean(value?.trim()));
  if ([...titles, input.subCategory || ''].some((text) => NON_OUTFIT_ITEM.test(text))) return { isSet: false };

  const findSignal = (texts: string[]) => SET_PATTERNS.find(({ pattern }) => texts.some((text) => pattern.test(text)));
  const titleSignal = findSignal(titles);
  // A clearly named single garment must not become a set because the model
  // described another part of the styled outfit or the photographic setting.
  if (!titleSignal && titles.some((text) => SINGLE_GARMENT.test(text))
      && !findSignal([input.subCategory || ''])) return { isSet: false };
  const signal = titleSignal || findSignal([input.subCategory || '', input.description || '']);
  return signal
    ? { isSet: true, matchedKeyword: signal.keyword, reason: 'title_rule' }
    : { isSet: false };
}
