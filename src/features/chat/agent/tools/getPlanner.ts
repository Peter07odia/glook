import type { GemTool } from '../types';
import { MAX_TOOL_ITEMS, errorResult, isDateKey } from './shared';

export const getPlannerTool: GemTool = {
  name: 'get_planner',
  declaration: {
    name: 'get_planner',
    description:
      "Read the outfits saved in the user's planner between two dates, and whether they were worn. Use it when the user asks what they planned or wore.",
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'YYYY-MM-DD, inclusive.' },
        to: { type: 'string', description: 'YYYY-MM-DD, inclusive.' },
      },
      required: ['from', 'to'],
    },
  },
  statusLabel: () => 'Looking at your planner',
  async execute(args, ctx) {
    const { from, to } = args;
    if (!isDateKey(from) || !isDateKey(to)) return errorResult('from and to must be YYYY-MM-DD dates.');
    const [lo, hi] = from <= to ? [from, to] : [to, from];
    const days = Object.values(ctx.plannerDays)
      .filter(day => day.date >= lo && day.date <= hi && day.outfit && day.outfit.items.length > 0)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .slice(0, MAX_TOOL_ITEMS)
      .map(day => ({
        date: day.date,
        name: day.outfit!.name,
        items: day.outfit!.items.map(i => ({ id: i.wardrobeItemId ?? i.id, name: i.name })),
        worn: day.outfit!.wornStatus === 'worn',
      }));
    return { response: { days } };
  },
};
