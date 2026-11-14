import { formalityOverlaps } from '../../../stylist/engine/hardRules';
import type { GemTool } from '../types';
import {
  COLOR_FAMILIES,
  MAX_TOOL_ITEMS,
  WARDROBE_CATEGORIES,
  dressinessArg,
  dressinessLabel,
  engineItemsOf,
  errorResult,
  isWardrobeCategory,
  num,
  str,
  warmthLabel,
} from './shared';

const DEFAULT_LIMIT = 12;

export const searchWardrobeTool: GemTool = {
  name: 'search_wardrobe',
  declaration: {
    name: 'search_wardrobe',
    description:
      "Look up pieces the user owns. Use it to answer questions about their wardrobe or to find a specific piece by name, colour or dressiness. To put an outfit together use build_outfit instead.",
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: [...WARDROBE_CATEGORIES] },
        colorFamily: { type: 'string', enum: [...COLOR_FAMILIES] },
        dressinessMin: { type: 'integer', description: '1 sporty, 2 casual, 3 smart casual, 4 business, 5 formal' },
        dressinessMax: { type: 'integer', description: '1 sporty, 2 casual, 3 smart casual, 4 business, 5 formal' },
        query: { type: 'string', description: 'Words that must appear in the item name, e.g. "boots" or "silk".' },
        limit: { type: 'integer', description: `Default ${DEFAULT_LIMIT}, at most ${MAX_TOOL_ITEMS}.` },
      },
    },
  },
  statusLabel: () => 'Checking your wardrobe',
  async execute(args, ctx) {
    const category = args.category;
    if (category !== undefined && !isWardrobeCategory(category)) {
      return errorResult(`Unknown category: ${String(category)}. Use one of ${WARDROBE_CATEGORIES.join(', ')}.`);
    }
    const colorFamily = str(args, 'colorFamily')?.toLowerCase();
    const band = dressinessArg(args);
    const words = (str(args, 'query') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const limit = Math.min(MAX_TOOL_ITEMS, Math.max(1, Math.round(num(args, 'limit') ?? DEFAULT_LIMIT)));

    const matches = engineItemsOf(ctx).filter(item => {
      if (category && item.category !== category) return false;
      if (colorFamily && item.attrs.colorFamily !== colorFamily) return false;
      if (band && !formalityOverlaps(item.attrs, band)) return false;
      const name = item.name.toLowerCase();
      return words.every(w => name.includes(w) || name.includes(w.replace(/s$/, '')));
    });

    return {
      response: {
        total: matches.length,
        items: matches.slice(0, limit).map(item => ({
          id: item.id,
          name: item.name,
          category: item.category,
          color: item.attrs.colorFamily,
          dressiness: dressinessLabel(item.attrs),
          warmth: warmthLabel(item.attrs),
          styles: item.styles,
        })),
      },
    };
  },
};
