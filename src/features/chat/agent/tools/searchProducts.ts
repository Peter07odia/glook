import type { GemTool } from '../types';
import { MAX_TOOL_ITEMS, errorResult, num, str, strList } from './shared';

const MODEL_PRODUCTS = 8;
const MAX_FOLLOW_UPS = 3;

export const searchProductsTool: GemTool = {
  name: 'search_products',
  declaration: {
    name: 'search_products',
    description:
      'Search shops for products to buy and show them as a card. Use a specific query with colour, item type and style, e.g. "black leather penny loafers". If the user only names an item type, ask one question with ask_choice first. Write a one-sentence lead-in before calling this.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        maxPriceUsd: { type: 'number' },
        followUps: { type: 'array', items: { type: 'string' }, description: 'Up to 3 short next requests.' },
      },
      required: ['query'],
    },
  },
  statusLabel: args => {
    const query = str(args, 'query');
    return query ? `Searching for ${query}` : 'Searching';
  },
  async execute(args, ctx) {
    const query = str(args, 'query');
    if (!query) return errorResult('search_products needs a query.');
    const maxPrice = num(args, 'maxPriceUsd');
    const found = await ctx.searchProducts(query, { limit: MAX_TOOL_ITEMS });
    const results = (maxPrice === undefined
      ? found
      : found.filter(r => typeof r.priceNumeric !== 'number' || r.priceNumeric <= maxPrice)
    ).slice(0, MAX_TOOL_ITEMS);
    if (!results.length) return { response: { products: [] } };

    const followUps = strList(args, 'followUps').slice(0, MAX_FOLLOW_UPS);
    return {
      response: {
        products: results.slice(0, MODEL_PRODUCTS).map(r => ({
          id: r.id,
          title: r.title,
          brand: r.brand,
          ...(r.price ? { price: r.price } : {}),
        })),
      },
      ui: { kind: 'products', query, results, ...(followUps.length ? { followUps } : {}) },
      endsTurn: true,
    };
  },
};
