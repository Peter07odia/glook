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
  { keyword: 'scrub set', pattern: /\bscrub\s+set\b/i },
  { keyword: 'two piece', pattern: /\btwo[-\s]+piece\b/i },
  { keyword: '2 piece', pattern: /\b2[-\s]+piece\b/i },
  { keyword: 'co-ord', pattern: /\bco[-\s]?ord\b/i },
  { keyword: 'coord', pattern: /\bcoord\b/i },
  { keyword: 'matching set', pattern: /\bmatching\s+set\b/i },
  { keyword: 'up and down', pattern: /\bup\s+and\s+down\b/i },
  { keyword: 'top and bottom', pattern: /\btop\s+and\s+bottom\b/i },
  { keyword: 'shirt and pants', pattern: /\bshirt\s+and\s+pants\b/i },
  { keyword: 'set', pattern: /\bset\b/i },
];

const SINGLE_BOTTOM_PATTERNS = [
  /\bscrub\s+pants?\b/i,
  /\buniform\s+pants?\b/i,
  /\bmedical\s+pants?\b/i,
];

export function detectOutfitSetFromText(input: OutfitSetDetectionInput): OutfitSetDetectionResult {
  const text = [
    input.name,
    input.title,
    input.category,
    input.subCategory,
    input.description,
  ]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .join(' ')
    .trim();

  if (!text) {
    return { isSet: false };
  }

  const hasExplicitSetSignal = SET_PATTERNS.find(({ pattern }) => pattern.test(text));
  if (!hasExplicitSetSignal) {
    return { isSet: false };
  }

  const isSingleBottom = SINGLE_BOTTOM_PATTERNS.some((pattern) => pattern.test(text));
  const onlySingleBottomSignal = isSingleBottom && !/\bset\b/i.test(text);
  if (onlySingleBottomSignal) {
    return { isSet: false };
  }

  return {
    isSet: true,
    matchedKeyword: hasExplicitSetSignal.keyword,
    reason: 'title_rule',
  };
}
