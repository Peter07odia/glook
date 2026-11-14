import { buildAgentHistory, describeUiBlock } from '../modelContext';
import type { ChatMessage } from '../../types';
import type { PlannedOutfit } from '../../../planner/types';
import type { SearchResult } from '../../../../services/search/GoogleSearchService';

const OUTFIT: PlannedOutfit = {
  name: 'Polished interview',
  createdAt: 0,
  items: [
    { id: '1234567890abcdef', name: 'White Silk Blouse', source: 'wardrobe', wardrobeItemId: '1234567890abcdef', category: 'tops' },
    { id: 'ff-014', name: 'Black Tailored Trousers', source: 'wardrobe', wardrobeItemId: 'ff-014', category: 'bottoms' },
    { id: 'suggestion-1', name: 'Black leather loafers', source: 'suggestion', category: 'footwear' },
    { id: 'suggestion-2', name: 'Gold hoops', source: 'suggestion', category: 'accessories' },
  ],
};

const product = (n: number, price?: string): SearchResult => ({
  id: `p${n}`,
  title: `Loafer ${n}`,
  brand: `Brand ${n}`,
  url: `https://shop.test/${n}`,
  ...(price ? { price } : {}),
});

let seq = 0;
const msg = (isUser: boolean, text: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m${++seq}`,
  text,
  isUser,
  timestamp: new Date(0),
  ...over,
});

const textOf = (c: { parts?: Array<{ text?: string }> }) => (c.parts ?? []).map(p => p.text ?? '').join('');

describe('describeUiBlock', () => {
  it('outfit', () => {
    expect(describeUiBlock({ kind: 'outfit', outfit: OUTFIT })).toBe(
      '[Showed outfit "Polished interview": #12345678 White Silk Blouse (tops); #ff-014 Black Tailored Trousers (bottoms) | suggested to buy: Black leather loafers; Gold hoops]',
    );
  });

  it('outfit without suggestions', () => {
    const outfit = { ...OUTFIT, items: OUTFIT.items.slice(0, 2) };
    expect(describeUiBlock({ kind: 'outfit', outfit })).toBe(
      '[Showed outfit "Polished interview": #12345678 White Silk Blouse (tops); #ff-014 Black Tailored Trousers (bottoms)]',
    );
  });

  it('legacy items without wardrobe source or id are not marked owned', () => {
    const outfit: PlannedOutfit = {
      name: 'Old',
      createdAt: 0,
      items: [
        { id: 'abc123456789', name: 'Navy Blazer', source: 'wardrobe', category: 'outerwear' },
        { id: 'legacy-1', name: 'Grey Jeans' } as PlannedOutfit['items'][number],
      ],
    };
    expect(describeUiBlock({ kind: 'outfit', outfit })).toBe('[Showed outfit "Old": #abc12345 Navy Blazer (outerwear); Grey Jeans]');
  });

  it('products, first 8', () => {
    const results = Array.from({ length: 10 }, (_, i) => product(i + 1, `$${i + 50}`));
    results[1] = product(2);
    const text = describeUiBlock({ kind: 'products', query: 'loafers', results });
    expect(text).toBe(
      '[Showed 10 products for "loafers": 1. Loafer 1 (Brand 1, $50); 2. Loafer 2 (Brand 2); 3. Loafer 3 (Brand 3, $52); 4. Loafer 4 (Brand 4, $53); 5. Loafer 5 (Brand 5, $54); 6. Loafer 6 (Brand 6, $55); 7. Loafer 7 (Brand 7, $56); 8. Loafer 8 (Brand 8, $57)]',
    );
  });

  it('choice', () => {
    expect(describeUiBlock({ kind: 'choice', question: 'What vibe?', options: ['Polished', 'Relaxed', 'Bold'] })).toBe(
      '[Asked: What vibe? Options: Polished / Relaxed / Bold]',
    );
  });

  it('week plan intake', () => {
    expect(describeUiBlock({ kind: 'week_plan_intake' })).toBe('[Opened the week planner]');
  });
});

describe('buildAgentHistory', () => {
  it('appends modelContext to the visible text on a new line', () => {
    const history = buildAgentHistory([
      msg(true, 'outfit for an interview'),
      msg(false, 'Here is a polished look.', { modelContext: '[Showed outfit "X": #a A (tops)]' }),
    ]);
    expect(history).toEqual([
      { role: 'user', parts: [{ text: 'outfit for an interview' }] },
      { role: 'model', parts: [{ text: 'Here is a polished look.\n[Showed outfit "X": #a A (tops)]' }] },
    ]);
  });

  it('derives the outfit description for a legacy message with only outfitData', () => {
    const history = buildAgentHistory([msg(true, 'hi'), msg(false, 'Try this.', { outfitData: OUTFIT })]);
    expect(textOf(history[1])).toBe(`Try this.\n${describeUiBlock({ kind: 'outfit', outfit: OUTFIT })}`);
  });

  it('derives products and week plan descriptions for legacy messages', () => {
    const history = buildAgentHistory([
      msg(true, 'loafers'),
      msg(false, 'Found these.', { searchResults: [product(1, '$10')], currentSearchTerm: 'loafers' }),
      msg(true, 'plan my week'),
      msg(false, 'Your week.', {
        weeklyPlanData: {
          savedDays: {},
          outfits: {
            '2026-11-17': { ...OUTFIT, name: 'Tuesday', items: OUTFIT.items.slice(0, 2) },
            '2026-11-16': { ...OUTFIT, name: 'Monday', items: OUTFIT.items.slice(1, 2) },
          },
        },
      }),
    ]);
    expect(textOf(history[1])).toBe('Found these.\n[Showed 1 products for "loafers": 1. Loafer 1 (Brand 1, $10)]');
    expect(textOf(history[3])).toBe(
      'Your week.\n[Showed week plan: 2026-11-16 Monday: Black Tailored Trousers; 2026-11-17 Tuesday: White Silk Blouse, Black Tailored Trousers]',
    );
  });

  it('keeps the latest 30 of 40 messages', () => {
    const messages = Array.from({ length: 40 }, (_, i) => msg(i % 2 === 0, `message ${i}`));
    const history = buildAgentHistory(messages);
    expect(history).toHaveLength(30);
    expect(textOf(history[0])).toBe('message 10');
    expect(textOf(history[29])).toBe('message 39');
  });

  it('cuts a long history from the oldest side without splitting a message', () => {
    const messages = Array.from({ length: 20 }, (_, i) => msg(i % 2 === 0, `${i}:`.padEnd(1000, 'x')));
    const history = buildAgentHistory(messages);
    const texts = history.map(textOf);
    const total = texts.reduce((n, t) => n + t.length, 0);
    expect(total).toBeLessThanOrEqual(12000);
    expect(texts.every(t => t.length === 1000)).toBe(true);
    expect(texts[texts.length - 1].startsWith('19:')).toBe(true);
    expect(history[0].role).toBe('user');
  });

  it('always starts with a user turn and alternates roles', () => {
    const history = buildAgentHistory([
      msg(false, 'Hi, I am Gem.', { isGreeting: true }),
      msg(true, 'first'),
      msg(true, 'second'),
      msg(false, 'reply'),
      msg(false, 'more'),
    ]);
    expect(history.map(c => c.role)).toEqual(['user', 'model']);
    expect(textOf(history[0])).toBe('first\n\nsecond');
    expect(textOf(history[1])).toBe('reply\n\nmore');
  });

  it('skips an empty assistant message', () => {
    const history = buildAgentHistory([msg(true, 'a'), msg(false, '   '), msg(true, 'b')]);
    expect(history).toEqual([{ role: 'user', parts: [{ text: 'a\n\nb' }] }]);
  });

  it('handles an empty list and honours options', () => {
    expect(buildAgentHistory([])).toEqual([]);
    const messages = Array.from({ length: 6 }, (_, i) => msg(i % 2 === 0, `m${i}`));
    expect(buildAgentHistory(messages, { maxMessages: 2 })).toHaveLength(2);
  });
});

describe('restored sessions', () => {
  it('tolerates malformed legacy card data', () => {
    const broken = {
      outfitData: { name: 'Old', createdAt: 0 } as unknown as PlannedOutfit,
      weeklyPlanData: { savedDays: {}, outfits: { '2026-11-16': null } } as never,
    };
    expect(() => buildAgentHistory([msg(true, 'hi'), msg(false, 'Old reply', broken)])).not.toThrow();
    expect(textOf(buildAgentHistory([msg(true, 'hi'), msg(false, 'Old reply', broken)])[1])).toMatch(/^Old reply/);
  });
});
