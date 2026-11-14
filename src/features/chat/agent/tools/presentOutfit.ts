import type { OutfitItem, PlannedOutfit, WardrobeCategory } from '../../../planner/types';
import { CORE_CATEGORIES, toEngineItems, type EngineItem } from '../../../stylist/engine/engineItem';
import { violatedRules } from '../../../stylist/engine/hardRules';
import type { DayRequirement, HardRuleCode, StylistAttributes } from '../../../stylist/types';
import type { GemTool } from '../types';
import { WARDROBE_CATEGORIES, errorResult, idError, isWardrobeCategory, resolveItemIds, str, strList } from './shared';

const MAX_FOLLOW_UPS = 3;
const MAX_SUGGESTIONS = 4;

/** Composition is the only rule read from violatedRules here, so the day is fully permissive. */
const ANY_DAY: DayRequirement = {
  date: '1970-01-01',
  formality: [1, 5],
  warmth: [1, 5],
  outerwearRequired: false,
  activity: 'swim',
  modest: false,
  comfortFirst: false,
  label: 'Any day',
};

const PLACEHOLDER_ATTRS: StylistAttributes = {
  formality: 3,
  warmth: 3,
  colorFamily: 'black',
  colorValue: 'mid',
  isNeutral: true,
  patternScale: 'solid',
  statement: false,
  coverage: 'medium',
  activity: 'everyday',
  effectiveGender: 'unisex',
  source: 'heuristic',
};

interface Suggestion {
  description: string;
  category: WardrobeCategory;
}

function readSuggestions(value: unknown): Suggestion[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return 'suggestions must be a list of { description, category }.';
  const out: Suggestion[] = [];
  for (const raw of value.slice(0, MAX_SUGGESTIONS)) {
    const entry = (raw ?? {}) as Record<string, unknown>;
    const description = typeof entry.description === 'string' ? entry.description.trim() : '';
    if (!description) return 'Each suggestion needs a description.';
    if (!isWardrobeCategory(entry.category)) {
      return `Unknown suggestion category: ${String(entry.category)}. Use one of ${WARDROBE_CATEGORIES.join(', ')}.`;
    }
    out.push({ description, category: entry.category });
  }
  return out;
}

const placeholder = (s: Suggestion, index: number): EngineItem => ({
  id: `suggestion-${index + 1}`,
  name: s.description,
  category: s.category,
  attrs: PLACEHOLDER_ATTRS,
  styles: [],
  isBag: false,
  isHeel: false,
});

function compositionBroken(pieces: EngineItem[]): boolean {
  const footwear = pieces.filter(i => i.category === 'footwear');
  const outerwear = pieces.filter(i => i.category === 'outerwear');
  if (footwear.length > 1 || outerwear.length > 1) return true;
  const outfit = {
    core: pieces.filter(i => CORE_CATEGORIES.has(i.category)),
    footwear: footwear[0] ?? null,
    accessories: [],
  };
  return violatedRules(outfit, ANY_DAY, { eligibleOuterwearExists: false }).includes('composition');
}

const ownedItem = (item: EngineItem): OutfitItem => ({
  id: item.id,
  name: item.name,
  ...(item.image ? { image: item.image } : {}),
  ...(item.brand ? { brand: item.brand } : {}),
  source: 'wardrobe',
  wardrobeItemId: item.id,
  category: item.category,
  ownershipSource: 'owned',
});

const suggestedItem = (s: Suggestion, index: number): OutfitItem => ({
  id: `suggestion-${index + 1}`,
  name: s.description,
  source: 'suggestion',
  category: s.category,
});

export const presentOutfitTool: GemTool = {
  name: 'present_outfit',
  declaration: {
    name: 'present_outfit',
    description:
      'Show the user one outfit as a card. Use item ids returned by build_outfit or search_wardrobe only. When the wardrobe lacks a piece, add it to suggestions as something to buy. Write a one-sentence lead-in before calling this. The card ends your reply.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short outfit name, e.g. "Polished interview".' },
        itemIds: { type: 'array', items: { type: 'string' }, description: 'Owned item ids.' },
        suggestions: {
          type: 'array',
          description: 'Pieces to buy that fill missing slots.',
          items: {
            type: 'object',
            properties: {
              description: { type: 'string', description: 'e.g. "Black leather loafers"' },
              category: { type: 'string', enum: [...WARDROBE_CATEGORIES] },
            },
            required: ['description', 'category'],
          },
        },
        rationale: { type: 'string', description: 'One or two sentences on why it works.' },
        followUps: { type: 'array', items: { type: 'string' }, description: 'Up to 3 short next requests.' },
      },
      required: ['title', 'itemIds', 'rationale'],
    },
  },
  statusLabel: () => 'Styling your outfit',
  async execute(args, ctx) {
    const suggestions = readSuggestions(args.suggestions);
    if (typeof suggestions === 'string') return errorResult(suggestions);

    const savedById = new Map(ctx.wardrobe.map(i => [i.id, i]));
    const resolution = resolveItemIds(strList(args, 'itemIds'), savedById.keys());
    const unresolved = idError(resolution);
    if (unresolved) return errorResult(unresolved);
    const itemIds = resolution.resolved;
    if (!itemIds.length) return errorResult('Include at least one piece from the wardrobe');

    // Resolve without the gender filter so a wrong-gender piece is reported, not silently dropped.
    const owned = toEngineItems(itemIds.map(id => savedById.get(id)!), null);
    const uncategorized = itemIds.filter(id => !owned.some(i => i.id === id));
    if (uncategorized.length) return errorResult(`Items without a category: ${uncategorized.join(', ')}`);

    const codes: HardRuleCode[] = [];
    if (compositionBroken([...owned, ...suggestions.map(placeholder)])) codes.push('composition');
    const opposite = ctx.userGender === 'male' ? 'female' : ctx.userGender === 'female' ? 'male' : null;
    if (opposite && owned.some(i => i.attrs.effectiveGender === opposite)) codes.push('gender');
    if (codes.length) return errorResult(`Outfit breaks rules: ${codes.join(', ')}`);

    const outfit: PlannedOutfit = {
      name: str(args, 'title') ?? 'Your look',
      items: [...owned.map(ownedItem), ...suggestions.map(suggestedItem)],
      createdAt: Date.now(),
      rationale: str(args, 'rationale') ?? '',
    };
    const followUps = strList(args, 'followUps').slice(0, MAX_FOLLOW_UPS);
    return {
      response: { shown: true },
      ui: { kind: 'outfit', outfit, ...(followUps.length ? { followUps } : {}) },
      endsTurn: true,
    };
  },
};
