import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChatIntent,
  ChatIntentDefaults,
  OutfitCategory,
  OutfitItemPlan,
  OutfitPlan
} from '../types/chat';

const OCCASION_RULES: Array<{ occasion: string; keywords: string[] }> = [
  { occasion: 'date night', keywords: ['date night', 'date', 'romantic', 'dinner date'] },
  { occasion: 'evening event', keywords: ['evening', 'cocktail', 'night out', 'soiree'] },
  { occasion: 'wedding', keywords: ['wedding', 'ceremony', 'bridesmaid'] },
  { occasion: 'work', keywords: ['office', 'work', 'meeting', 'professional'] },
  { occasion: 'vacation', keywords: ['vacation', 'travel', 'resort', 'holiday'] },
  { occasion: 'party', keywords: ['party', 'celebration', 'birthday', 'festive'] },
  { occasion: 'weekend casual', keywords: ['weekend', 'casual', 'brunch', 'errand'] },
  { occasion: 'formal', keywords: ['formal', 'black tie', 'gala'] },
  { occasion: 'athleisure', keywords: ['gym', 'workout', 'athletic', 'athleisure'] }
];

const PRIMARY_ITEM_KEYWORDS: string[] = [
  'dress',
  'gown',
  'slip',
  'suit',
  'blazer',
  'trousers',
  'jeans',
  'denim',
  'skirt',
  'top',
  'blouse',
  'shirt',
  'jumpsuit',
  'romper',
  'coat',
  'jacket',
  'sweater'
];

const SECONDARY_ITEM_KEYWORDS: string[] = [
  'heels',
  'boots',
  'sneakers',
  'flats',
  'sandals',
  'bag',
  'clutch',
  'tote',
  'earrings',
  'necklace',
  'bracelet',
  'belt',
  'scarf',
  'layer',
  'cardigan'
];

const COLOR_KEYWORDS: string[] = [
  'black',
  'white',
  'cream',
  'ivory',
  'navy',
  'blue',
  'baby blue',
  'sky blue',
  'cobalt',
  'green',
  'emerald',
  'olive',
  'sage',
  'mint',
  'pink',
  'blush',
  'rose',
  'magenta',
  'red',
  'maroon',
  'burgundy',
  'orange',
  'rust',
  'terracotta',
  'yellow',
  'mustard',
  'gold',
  'silver',
  'grey',
  'gray',
  'charcoal',
  'brown',
  'tan',
  'camel',
  'beige',
  'neutral',
  'purple',
  'lilac'
];

const STYLE_KEYWORDS: string[] = [
  'minimalist',
  'classic',
  'boho',
  'bohemian',
  'edgy',
  'romantic',
  'chic',
  'glam',
  'glamorous',
  'preppy',
  'streetwear',
  'casual',
  'sporty',
  'sophisticated',
  'modern',
  'vintage'
];

const FIT_KEYWORDS: string[] = [
  'tailored',
  'structured',
  'relaxed',
  'oversized',
  'fitted',
  'bodycon',
  'flowy',
  'loose',
  'slim',
  'boxy'
];

const COMMON_BRANDS: string[] = [
  'zara',
  'h&m',
  'hm',
  'mango',
  'reformation',
  'aritzia',
  'everlane',
  'cos',
  'banana republic',
  'j.crew',
  'jcrew',
  'anthropologie',
  'alice and olivia',
  'free people',
  'asos',
  'sandro',
  'maje',
  'club monaco',
  'vince',
  'theory',
  'veronica beard'
];

const DEFAULT_OUTFIT_ORDER: OutfitCategory[] = [
  'primary',
  'layer',
  'bottom',
  'shoe',
  'bag',
  'accessory'
];

const createDefaultPlan = (): OutfitPlan =>
  DEFAULT_OUTFIT_ORDER.reduce<OutfitPlan>((acc, category) => {
    acc[category] = {
      category,
      status: 'pending'
    };
    return acc;
  }, {} as OutfitPlan);

const normalizePlan = (plan?: OutfitPlan): OutfitPlan => {
  const base = createDefaultPlan();
  if (!plan) return base;
  return DEFAULT_OUTFIT_ORDER.reduce<OutfitPlan>((acc, category) => {
    const candidate = plan[category];
    acc[category] = candidate
      ? { ...candidate, category }
      : { ...base[category] };
    return acc;
  }, {} as OutfitPlan);
};

const normaliseList = (values: string[] = []) =>
  Array.from(
    new Set(
      values
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => value.toLowerCase())
    )
  );

const createInitialIntent = (defaults?: ChatIntentDefaults): ChatIntent => ({
  palette: normaliseList(defaults?.colors),
  brandPreferences: normaliseList(defaults?.brands),
  styleVibes: normaliseList(defaults?.styles),
  fitNotes: [],
  secondaryItems: [],
  budget: defaults?.budget,
  contextKeywords: [],
  confirmed: false,
  needsClarification: true,
  lastUpdatedAt: Date.now()
});

const detectOccasion = (content: string): string | undefined => {
  for (const rule of OCCASION_RULES) {
    if (rule.keywords.some((keyword) => content.includes(keyword))) {
      return rule.occasion;
    }
  }
  return undefined;
};

const detectMainItem = (content: string): string | undefined =>
  PRIMARY_ITEM_KEYWORDS.find((item) => content.includes(item));

const extractSecondaryItems = (content: string): string[] =>
  SECONDARY_ITEM_KEYWORDS.filter((item) => content.includes(item));

const extractPalette = (content: string): string[] =>
  COLOR_KEYWORDS.filter((color) => content.includes(color));

const extractStyleVibes = (content: string): string[] =>
  STYLE_KEYWORDS.filter((style) => content.includes(style));

const extractFitNotes = (content: string): string[] =>
  FIT_KEYWORDS.filter((fit) => content.includes(fit));

const extractBudget = (content: string): string | undefined => {
  const explicitBudget = content.match(/(?:under|below|less than)\s*\$?\s*(\d{2,4})/);
  if (explicitBudget?.[1]) {
    return `under $${explicitBudget[1]}`;
  }

  const dollarBudget = content.match(/\$\s*(\d{2,4})/);
  if (dollarBudget?.[1]) {
    return `around $${dollarBudget[1]}`;
  }

  const rangeBudget = content.match(/between\s*\$?\s*(\d{2,4})\s*(?:and|\-)\s*\$?\s*(\d{2,4})/);
  if (rangeBudget?.[1] && rangeBudget?.[2]) {
    return `$${rangeBudget[1]}-$${rangeBudget[2]}`;
  }

  if (content.includes('splurge') || content.includes('luxury')) {
    return 'luxury';
  }

  if (content.includes('budget') || content.includes('affordable')) {
    return 'budget-friendly';
  }

  return undefined;
};

const extractBrands = (content: string, defaults: ChatIntentDefaults | undefined): string[] => {
  const lowerContent = content.toLowerCase();
  const brandSet = new Set<string>();

  [...(defaults?.brands ?? []), ...COMMON_BRANDS].forEach((brand) => {
    const brandLower = brand.toLowerCase();
    if (lowerContent.includes(brandLower)) {
      brandSet.add(brandLower);
    }
  });

  return Array.from(brandSet);
};

const mergeUnique = (base: string[], additions: string[]): string[] =>
  Array.from(new Set([...base, ...additions.map((entry) => entry.toLowerCase())]));

export interface UseChatIntentReturn {
  intent: ChatIntent;
  outfitPlan: OutfitPlan;
  ingestUserMessage: (message: string) => ChatIntent;
  ingestAssistantMessage: (message: string) => ChatIntent;
  confirmIntent: () => ChatIntent;
  resetIntent: () => ChatIntent;
  updateOutfitItem: (category: OutfitCategory, partial: Partial<OutfitItemPlan>) => OutfitPlan;
  resetOutfitPlan: () => OutfitPlan;
  hydrateFromSnapshots: (intentSnapshot?: ChatIntent, planSnapshot?: OutfitPlan) => void;
}

export interface UseChatIntentOptions {
  defaults?: ChatIntentDefaults;
}

export function useChatIntent(options: UseChatIntentOptions = {}): UseChatIntentReturn {
  const defaultsRef = useRef<ChatIntentDefaults | undefined>(options.defaults);

  useEffect(() => {
    defaultsRef.current = options.defaults;
  }, [options.defaults]);

  const [intent, setIntent] = useState<ChatIntent>(() => createInitialIntent(defaultsRef.current));
  const [outfitPlan, setOutfitPlan] = useState<OutfitPlan>(() => createDefaultPlan());

  const buildIntentWithDefaults = useCallback(
    (snapshot?: ChatIntent): ChatIntent => {
      const base = createInitialIntent(defaultsRef.current);
      if (!snapshot) {
        return { ...base, lastUpdatedAt: Date.now() };
      }

      const mergedPalette = mergeUnique(base.palette, snapshot.palette ?? []);
      const mergedBrands = mergeUnique(base.brandPreferences, snapshot.brandPreferences ?? []);
      const mergedStyles = mergeUnique(base.styleVibes, snapshot.styleVibes ?? []);

      return {
        ...base,
        ...snapshot,
        palette: mergedPalette,
        brandPreferences: mergedBrands,
        styleVibes: mergedStyles,
        fitNotes: mergeUnique(base.fitNotes, snapshot.fitNotes ?? []),
        secondaryItems: mergeUnique(base.secondaryItems, snapshot.secondaryItems ?? []),
        contextKeywords: mergeUnique(base.contextKeywords, snapshot.contextKeywords ?? []),
        lastUpdatedAt: Date.now(),
        confirmed: snapshot.confirmed ?? base.confirmed,
        needsClarification:
          snapshot.needsClarification ??
          !(snapshot.mainItem || snapshot.occasion)
      };
    },
    []
  );

  const ingestUserMessage = useCallback(
    (message: string) => {
      const lower = message.toLowerCase();
      const occasion = detectOccasion(lower);
      const mainItem = detectMainItem(lower);
      const secondaryItems = extractSecondaryItems(lower);
      const palette = extractPalette(lower);
      const styleVibes = extractStyleVibes(lower);
      const fitNotes = extractFitNotes(lower);
      const budget = extractBudget(lower);
      const brandMentions = extractBrands(lower, defaultsRef.current);

      let resultIntent: ChatIntent = intent;

      setIntent((previous) => {
        const next: ChatIntent = {
          ...previous,
          lastActor: 'user',
          lastUtterance: message,
          lastUpdatedAt: Date.now()
        };

        if (occasion) {
          next.occasion = occasion;
        }

        if (mainItem) {
          next.mainItem = mainItem;
        }

        if (palette.length > 0) {
          next.palette = mergeUnique(next.palette, palette);
        }

        if (styleVibes.length > 0) {
          next.styleVibes = mergeUnique(next.styleVibes, styleVibes);
        }

        if (fitNotes.length > 0) {
          next.fitNotes = mergeUnique(next.fitNotes, fitNotes);
        }

        if (brandMentions.length > 0) {
          next.brandPreferences = mergeUnique(next.brandPreferences, brandMentions);
        }

        if (secondaryItems.length > 0) {
          next.secondaryItems = mergeUnique(next.secondaryItems, secondaryItems);
        }

        if (budget) {
          next.budget = budget;
        } else if (!next.budget && defaultsRef.current?.budget) {
          next.budget = defaultsRef.current.budget;
        }

        next.contextKeywords = mergeUnique(next.contextKeywords, [
          ...(occasion ? [occasion] : []),
          ...(mainItem ? [mainItem] : []),
          ...palette,
          ...styleVibes
        ]);

        next.needsClarification = !(next.mainItem && next.occasion);
        next.confirmed = false;

        resultIntent = next;
        return next;
      });

      return resultIntent;
    },
    [intent]
  );

  const ingestAssistantMessage = useCallback(
    (message: string) => {
      const lower = message.toLowerCase();
      let resultIntent: ChatIntent = intent;

      const containsConfirmation =
        lower.includes("i'll pull") ||
        lower.includes("i’ll pull") ||
        lower.includes("let me pull") ||
        lower.includes('here are') ||
        lower.includes("i've found") ||
        lower.includes("i found") ||
        lower.includes("i can show");

      const asksForClarification =
        lower.includes('would you like') ||
        lower.includes('want me to clarify') ||
        lower.includes('need anything else') ||
        lower.includes('let me know if i missed');

      setIntent((previous) => {
        const next: ChatIntent = {
          ...previous,
          lastActor: 'assistant',
          lastUtterance: message,
          lastUpdatedAt: Date.now()
        };

        if (containsConfirmation && (next.mainItem || next.occasion)) {
          next.confirmed = true;
          next.needsClarification = false;
        }

        if (asksForClarification && !(next.mainItem && next.occasion)) {
          next.needsClarification = true;
        }

        resultIntent = next;
        return next;
      });

      return resultIntent;
    },
    [intent]
  );

  const confirmIntent = useCallback(() => {
    let resultIntent: ChatIntent = intent;
    setIntent((previous) => {
      const next: ChatIntent = {
        ...previous,
        confirmed: true,
        needsClarification: false,
        lastUpdatedAt: Date.now()
      };
      resultIntent = next;
      return next;
    });
    return resultIntent;
  }, [intent]);

  const resetIntent = useCallback(() => {
    const next = createInitialIntent(defaultsRef.current);
    next.lastUpdatedAt = Date.now();
    setIntent(next);
    return next;
  }, []);

  const updateOutfitItem = useCallback((category: OutfitCategory, partial: Partial<OutfitItemPlan>) => {
    let capturedPlan: OutfitPlan = createDefaultPlan();
    setOutfitPlan((previous) => {
      const next: OutfitPlan = {
        ...previous,
        [category]: {
          ...previous[category],
          ...partial,
          category,
          updatedAt: new Date().toISOString()
        }
      };
      capturedPlan = next;
      return next;
    });
    return capturedPlan;
  }, []);

  const resetOutfitPlan = useCallback(() => {
    const next = createDefaultPlan();
    setOutfitPlan(next);
    return next;
  }, []);

  const hydrateFromSnapshots = useCallback(
    (intentSnapshot?: ChatIntent, planSnapshot?: OutfitPlan) => {
      setIntent(buildIntentWithDefaults(intentSnapshot));
      setOutfitPlan(normalizePlan(planSnapshot));
    },
    [buildIntentWithDefaults]
  );

  return useMemo(
    () => ({
      intent,
      outfitPlan,
      ingestUserMessage,
      ingestAssistantMessage,
      confirmIntent,
      resetIntent,
      updateOutfitItem,
      resetOutfitPlan,
      hydrateFromSnapshots
    }),
    [
      intent,
      outfitPlan,
      ingestUserMessage,
      ingestAssistantMessage,
      confirmIntent,
      resetIntent,
      updateOutfitItem,
      resetOutfitPlan,
      hydrateFromSnapshots
    ]
  );
}
