import { GEM_TOOLS, getTool } from '../tools';
import type { ToolContext, ToolResult } from '../types';
import { getFixtureWardrobe } from '../../../stylist/__evals__/fixtures/wardrobes';
import type { SearchResult } from '../../../../services/search/GoogleSearchService';
import type { PlannedDay } from '../../../planner/types';

const FEMALE = getFixtureWardrobe('female-full');
const MILD = { tempHighF: 68, tempLowF: 58, chanceOfRain: 0, condition: 'Sunny' };

const product = (n: number, price?: number): SearchResult => ({
  id: `p${n}`,
  title: `Loafer ${n}`,
  brand: `Brand ${n}`,
  url: `https://shop.test/${n}`,
  ...(price !== undefined ? { price: `$${price}`, priceNumeric: price } : {}),
});

const PLANNER: Record<string, PlannedDay> = {
  '2026-11-15': {
    date: '2026-11-15',
    outfit: {
      name: 'Sunday ease',
      createdAt: 0,
      wornStatus: 'worn',
      items: [{ id: 'ff-001', name: 'White Cotton T-Shirt', source: 'wardrobe', wardrobeItemId: 'ff-001' }],
    },
  },
  '2026-11-17': {
    date: '2026-11-17',
    outfit: {
      name: 'Office',
      createdAt: 0,
      items: [{ id: 'x', name: 'Black Tailored Trousers', source: 'wardrobe', wardrobeItemId: 'ff-014' }],
    },
  },
  '2026-11-30': { date: '2026-11-30', outfit: { name: 'Later', createdAt: 0, items: [] } },
};

function makeCtx(over: Partial<ToolContext> = {}): ToolContext {
  return {
    userId: 'user-1',
    userGender: 'female',
    wardrobe: FEMALE.items,
    prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() },
    today: '2026-11-16',
    plannerDays: PLANNER,
    searchProducts: jest.fn(async () => [] as SearchResult[]),
    getForecast: jest.fn(async () => MILD),
    ...over,
  };
}

const run = (name: string, args: Record<string, unknown>, ctx: ToolContext = makeCtx()): Promise<ToolResult> => {
  const tool = getTool(name);
  if (!tool) throw new Error(`missing tool ${name}`);
  return tool.execute(args, ctx);
};

type Listed = { id: string; name: string; category: string };
type Option = { items: Listed[]; why: string[] };

describe('tool registry', () => {
  it('registers the eight tools with matching declarations', () => {
    expect(GEM_TOOLS.map(t => t.name)).toEqual([
      'search_wardrobe',
      'build_outfit',
      'present_outfit',
      'search_products',
      'ask_choice',
      'get_weather',
      'get_planner',
      'start_week_plan',
    ]);
    for (const tool of GEM_TOOLS) {
      expect(tool.declaration.name).toBe(tool.name);
      expect(tool.declaration.description.length).toBeGreaterThan(20);
      if (tool.name !== 'start_week_plan') expect(tool.declaration.parameters?.type).toBe('object');
    }
    expect(getTool('nope')).toBeUndefined();
  });

  it('status labels', () => {
    const label = (name: string, args: Record<string, unknown> = {}) => getTool(name)!.statusLabel(args);
    expect(label('search_wardrobe')).toBe('Checking your wardrobe');
    expect(label('build_outfit')).toBe('Putting a look together');
    expect(label('present_outfit')).toBe('Styling your outfit');
    expect(label('search_products', { query: 'black loafers' })).toBe('Searching for black loafers');
    expect(label('ask_choice')).toBe('Thinking');
    expect(label('get_weather')).toBe('Checking the weather');
    expect(label('get_planner')).toBe('Looking at your planner');
    expect(label('start_week_plan')).toBe('Opening your week');
  });
});

describe('search_wardrobe', () => {
  it('filters by category and labels dressiness and warmth', async () => {
    const { response, ui, endsTurn } = await run('search_wardrobe', { category: 'tops' });
    const items = response.items as Array<Record<string, unknown>>;
    expect(response.total).toBe(12);
    expect(items).toHaveLength(12);
    expect(items.every(i => i.category === 'tops')).toBe(true);
    const blouse = items.find(i => i.id === 'ff-004')!;
    expect(blouse).toMatchObject({ name: 'White Silk Blouse', color: 'white', warmth: 'Light' });
    expect(String(blouse.dressiness)).toContain('Business');
    expect(Array.isArray(blouse.styles)).toBe(true);
    expect(ui).toBeUndefined();
    expect(endsTurn).toBeFalsy();
  });

  it('defaults to 12 items and caps the limit at 25', async () => {
    const all = await run('search_wardrobe', {});
    expect(all.response.total).toBe(40);
    expect(all.response.items).toHaveLength(12);
    const big = await run('search_wardrobe', { limit: 100 });
    expect(big.response.items).toHaveLength(25);
  });

  it('filters by colour family, dressiness and query text', async () => {
    const black = await run('search_wardrobe', { colorFamily: 'black', category: 'footwear' });
    const names = (black.response.items as Listed[]).map(i => i.name);
    expect(names).toEqual(expect.arrayContaining(['Black Pointed Pumps', 'Black Ballet Flats', 'Black Knee-High Boots']));
    expect(names.every(n => n.startsWith('Black'))).toBe(true);

    const formal = await run('search_wardrobe', { dressinessMin: 5, dressinessMax: 5, category: 'dresses' });
    expect((formal.response.items as Listed[]).map(i => i.id).sort()).toEqual(['ff-023', 'ff-025']);

    const boots = await run('search_wardrobe', { query: 'boots' });
    expect((boots.response.items as Listed[]).map(i => i.name).sort()).toEqual([
      'Black Knee-High Boots',
      'Brown Leather Ankle Boots',
    ]);
  });

  it('rejects an unknown category', async () => {
    const { response } = await run('search_wardrobe', { category: 'hats' });
    expect(response.error).toMatch(/category/i);
  });
});

describe('build_outfit', () => {
  const owned = new Set(FEMALE.items.map(i => i.id));

  it('builds up to 3 complete options from owned items for the occasion', async () => {
    const ctx = makeCtx();
    const { response, ui, endsTurn } = await run('build_outfit', { occasion: 'interview', date: '2026-11-18' }, ctx);
    expect(ctx.getForecast).toHaveBeenCalledWith('2026-11-18');
    expect(String(response.requirement)).toMatch(/^Interview/);
    const options = response.options as Option[];
    expect(options.length).toBeGreaterThanOrEqual(1);
    expect(options.length).toBeLessThanOrEqual(3);
    for (const option of options) {
      expect(option.items.every(i => owned.has(i.id))).toBe(true);
      expect(option.items.some(i => i.category === 'footwear')).toBe(true);
      expect(Array.isArray(option.why)).toBe(true);
    }
    expect(response.gaps).toEqual([]);
    expect(ui).toBeUndefined();
    expect(endsTurn).toBeFalsy();
  });

  it('requires an occasion', async () => {
    const { response } = await run('build_outfit', {});
    expect(response.error).toMatch(/occasion/i);
  });

  it('only returns options containing every must-include id, exempt from the band', async () => {
    // Medium-wash jeans are casual (2); an interview is 4-5.
    const { response } = await run('build_outfit', { occasion: 'interview', mustIncludeItemIds: ['ff-013'] });
    const options = response.options as Option[];
    expect(options.length).toBeGreaterThanOrEqual(1);
    for (const option of options) {
      expect(option.items.map(i => i.id)).toContain('ff-013');
      expect(option.why.join(' ')).toMatch(/Straight-Leg Jeans.*asked/i);
    }
  });

  it('keeps a must-include outer layer in every option', async () => {
    const { response } = await run('build_outfit', { occasion: 'dinner', mustIncludeItemIds: ['ff-028'] });
    const options = response.options as Option[];
    expect(options.length).toBeGreaterThanOrEqual(1);
    for (const option of options) expect(option.items.map(i => i.id)).toContain('ff-028');
  });

  it('reports unknown must-include ids', async () => {
    const { response } = await run('build_outfit', { occasion: 'dinner', mustIncludeItemIds: ['missing-1'] });
    expect(response.error).toBe('Unknown item ids: missing-1');
  });

  it('never uses avoided items', async () => {
    const first = await run('build_outfit', { occasion: 'dinner' });
    const used = (first.response.options as Option[]).flatMap(o => o.items.map(i => i.id));
    const { response } = await run('build_outfit', { occasion: 'dinner', avoidItemIds: used });
    for (const option of response.options as Option[]) {
      expect(option.items.some(i => used.includes(i.id))).toBe(false);
    }
  });

  it('returns gaps when nothing fits', async () => {
    const { response } = await run('build_outfit', { occasion: 'dinner' }, makeCtx({ wardrobe: [] }));
    expect(response.options).toEqual([]);
    expect((response.gaps as string[]).length).toBeGreaterThan(0);
  });

  describe('kinds', () => {
    // The fixture has no jumpsuit; add two, filed as one-pieces like the live wardrobe.
    const dress = FEMALE.items.find(i => /dress/i.test(i.name))!;
    const withJumpsuits = () => makeCtx({
      wardrobe: [
        ...FEMALE.items,
        { ...dress, id: 'js-1', name: 'Black Corset Jumpsuit' },
        { ...dress, id: 'js-2', name: 'Knit Sweater', style_attributes: { ...(dress.style_attributes ?? {}), catalog: { category: 'jumpsuits' } } },
      ] as typeof FEMALE.items,
    });

    it('every option is built around an owned piece of the asked kind', async () => {
      const { response } = await run('build_outfit', { occasion: 'night out dancing', kinds: ['jumpsuit'] }, withJumpsuits());
      const options = response.options as Array<{ items: Array<Listed & { kinds?: string[] }> }>;
      expect(options.length).toBeGreaterThanOrEqual(1);
      for (const option of options) {
        expect(option.items.some(i => i.id === 'js-1' || i.id === 'js-2')).toBe(true);
        expect(option.items.some(i => i.category === 'tops' || i.category === 'bottoms')).toBe(false);
      }
      expect(response.notOwned).toBeUndefined();
    });

    it('a kind the user owns none of is reported, not silently replaced', async () => {
      const { response } = await run('build_outfit', { occasion: 'night out dancing', kinds: ['jumpsuit'] });
      expect(response.notOwned).toEqual(['jumpsuit']);
      expect((response.options as Option[]).length).toBeGreaterThanOrEqual(1);
    });

    it('a shoe kind limits the shoes', async () => {
      const ctx = makeCtx();
      const { response } = await run('build_outfit', { occasion: 'dinner', kinds: ['boots'] }, ctx);
      const options = response.options as Option[];
      expect(options.length).toBeGreaterThanOrEqual(1);
      for (const option of options) {
        const shoe = option.items.find(i => i.category === 'footwear')!;
        expect(shoe.name).toMatch(/boots/i);
      }
    });

    it('rejects unknown kinds', async () => {
      const { response } = await run('build_outfit', { occasion: 'dinner', kinds: ['spacesuit'] });
      expect(response.error).toBe('Unknown kinds: spacesuit');
    });

    it('search_wardrobe filters by kind, using the shop category too', async () => {
      const { response } = await run('search_wardrobe', { kinds: ['jumpsuit'] }, withJumpsuits());
      expect((response.items as Listed[]).map(i => i.id).sort()).toEqual(['js-1', 'js-2']);
    });
  });

  it('survives a forecast failure', async () => {
    const ctx = makeCtx({ getForecast: jest.fn(async () => { throw new Error('offline'); }) });
    const { response } = await run('build_outfit', { occasion: 'dinner' }, ctx);
    expect((response.options as Option[]).length).toBeGreaterThanOrEqual(1);
  });
});

describe('present_outfit', () => {
  it('renders owned items with wardrobe ids, images and source, and ends the turn', async () => {
    const { response, ui, endsTurn } = await run('present_outfit', {
      title: 'Interview polish',
      itemIds: ['ff-004', 'ff-014', 'ff-031'],
      rationale: 'Crisp and consistent.',
      followUps: ['Swap the shoes', 'Make it warmer', 'Add a bag', 'Too many'],
    });
    expect(response).toEqual({ shown: true });
    expect(endsTurn).toBe(true);
    expect(ui?.kind).toBe('outfit');
    if (ui?.kind !== 'outfit') throw new Error('expected outfit');
    expect(ui.outfit.name).toBe('Interview polish');
    expect(ui.outfit.rationale).toBe('Crisp and consistent.');
    expect(ui.outfit.items).toHaveLength(3);
    for (const item of ui.outfit.items) {
      expect(item.source).toBe('wardrobe');
      expect(item.wardrobeItemId).toBe(item.id);
      expect(item.image).toBe(`https://example.test/${item.id}.jpg`);
    }
    expect(ui.followUps).toEqual(['Swap the shoes', 'Make it warmer', 'Add a bag']);
  });

  it('reports unknown ids and renders nothing', async () => {
    const result = await run('present_outfit', { title: 'x', itemIds: ['ff-004', 'nope'], rationale: '' });
    expect(result.response).toEqual({ error: 'Unknown item ids: nope' });
    expect(result.ui).toBeUndefined();
    expect(result.endsTurn).toBeFalsy();
  });

  it('rejects owned items that break composition', async () => {
    const result = await run('present_outfit', { title: 'x', itemIds: ['ff-004', 'ff-013', 'ff-014', 'ff-031'], rationale: '' });
    expect(result.response.error).toBe('Outfit breaks rules: composition');
    expect(result.ui).toBeUndefined();
  });

  it('rejects an item made for the other gender', async () => {
    const male = getFixtureWardrobe('male-full').items[0];
    const ctx = makeCtx({ wardrobe: [...FEMALE.items, male] });
    const result = await run('present_outfit', { title: 'x', itemIds: [male.id, 'ff-014', 'ff-031'], rationale: '' }, ctx);
    expect(String(result.response.error)).toMatch(/^Outfit breaks rules: .*gender/);
  });

  it('suggestions fill missing slots', async () => {
    const { response, ui } = await run('present_outfit', {
      title: 'Starter',
      itemIds: ['ff-004'],
      suggestions: [
        { description: 'Black wide-leg trousers', category: 'bottoms' },
        { description: 'Black loafers', category: 'footwear' },
      ],
      rationale: 'Build from the blouse.',
    });
    expect(response).toEqual({ shown: true });
    if (ui?.kind !== 'outfit') throw new Error('expected outfit');
    expect(ui.outfit.items.map(i => i.source)).toEqual(['wardrobe', 'suggestion', 'suggestion']);
    expect(ui.outfit.items[1]).toMatchObject({ name: 'Black wide-leg trousers', category: 'bottoms' });
  });

  it('still rejects an incomplete outfit', async () => {
    const result = await run('present_outfit', { title: 'x', itemIds: ['ff-004'], rationale: '' });
    expect(result.response.error).toBe('Outfit breaks rules: composition');
  });
});

describe('search_products', () => {
  it('returns the first 8 products to the model and all results to the card', async () => {
    const results = Array.from({ length: 10 }, (_, i) => product(i + 1, 50 + i));
    const searchProducts = jest.fn(async () => results);
    const ctx = makeCtx({ searchProducts });
    const { response, ui, endsTurn } = await run('search_products', { query: 'black loafers', followUps: ['Cheaper'] }, ctx);
    expect(searchProducts).toHaveBeenCalledWith('black loafers', { limit: 25 });
    const products = response.products as Array<Record<string, unknown>>;
    expect(products).toHaveLength(8);
    expect(products[0]).toEqual({ id: 'p1', title: 'Loafer 1', brand: 'Brand 1', price: '$50' });
    expect(ui).toEqual({ kind: 'products', query: 'black loafers', results, followUps: ['Cheaper'] });
    expect(endsTurn).toBe(true);
  });

  it('applies maxPriceUsd and keeps unpriced results', async () => {
    const results = [product(1, 40), product(2, 200), product(3)];
    const ctx = makeCtx({ searchProducts: jest.fn(async () => results) });
    const { response } = await run('search_products', { query: 'loafers', maxPriceUsd: 100 }, ctx);
    expect((response.products as Listed[]).map(p => p.id)).toEqual(['p1', 'p3']);
  });

  it('zero results: empty list, no card, turn continues', async () => {
    const result = await run('search_products', { query: 'unicorn loafers' });
    expect(result.response).toEqual({ products: [] });
    expect(result.ui).toBeUndefined();
    expect(result.endsTurn).toBeFalsy();
  });

  it('requires a query', async () => {
    expect((await run('search_products', {})).response.error).toMatch(/query/i);
  });
});

describe('ask_choice', () => {
  it('shows the question and ends the turn', async () => {
    const result = await run('ask_choice', { question: 'What vibe?', options: ['Polished', 'Relaxed', 'Bold'] });
    expect(result.response).toEqual({ shown: true });
    expect(result.ui).toEqual({ kind: 'choice', question: 'What vibe?', options: ['Polished', 'Relaxed', 'Bold'] });
    expect(result.endsTurn).toBe(true);
  });

  it('needs at least 2 options', async () => {
    const result = await run('ask_choice', { question: 'What vibe?', options: ['Polished'] });
    expect(result.response.error).toBeDefined();
    expect(result.ui).toBeUndefined();
  });
});

describe('get_weather', () => {
  it('returns the forecast for the date, defaulting to today', async () => {
    const ctx = makeCtx();
    const { response } = await run('get_weather', {}, ctx);
    expect(ctx.getForecast).toHaveBeenCalledWith('2026-11-16');
    expect(response).toEqual({ date: '2026-11-16', highF: 68, lowF: 58, rainChance: 0, condition: 'Sunny' });
  });

  it('reports unavailable', async () => {
    const ctx = makeCtx({ getForecast: jest.fn(async () => null) });
    expect((await run('get_weather', { date: '2026-11-20' }, ctx)).response).toEqual({ unavailable: true });
  });
});

describe('get_planner', () => {
  it('lists planned days in the range', async () => {
    const { response } = await run('get_planner', { from: '2026-11-15', to: '2026-11-21' });
    expect(response.days).toEqual([
      { date: '2026-11-15', name: 'Sunday ease', items: [{ id: 'ff-001', name: 'White Cotton T-Shirt' }], worn: true },
      { date: '2026-11-17', name: 'Office', items: [{ id: 'ff-014', name: 'Black Tailored Trousers' }], worn: false },
    ]);
  });

  it('rejects malformed dates', async () => {
    expect((await run('get_planner', { from: 'monday', to: '2026-11-21' })).response.error).toBeDefined();
  });
});

describe('start_week_plan', () => {
  it('declares no parameters', () => {
    expect(Object.prototype.hasOwnProperty.call(getTool('start_week_plan')!.declaration, 'parameters')).toBe(false);
  });

  it('opens the week intake and ends the turn', async () => {
    const result = await run('start_week_plan', {});
    expect(result).toEqual({ response: { started: true }, ui: { kind: 'week_plan_intake' }, endsTurn: true });
  });
});

describe('id prefixes from history', () => {
  const uuidItem = { ...FEMALE.items[3], id: '1234567890abcdef-uuid' };
  const ctx = () => makeCtx({ wardrobe: [...FEMALE.items.filter(i => i.id !== 'ff-004'), uuidItem] });

  it('present_outfit resolves a unique "#id8" prefix to the full id', async () => {
    const { response, ui } = await run('present_outfit', { title: 'x', itemIds: ['#12345678', 'ff-014', 'ff-031'], rationale: '' }, ctx());
    expect(response).toEqual({ shown: true });
    if (ui?.kind !== 'outfit') throw new Error('expected outfit');
    expect(ui.outfit.items[0].wardrobeItemId).toBe('1234567890abcdef-uuid');
  });

  it('build_outfit resolves must-include prefixes and rejects short ones', async () => {
    const ok = await run('build_outfit', { occasion: 'interview', mustIncludeItemIds: ['#12345678'] }, ctx());
    for (const option of ok.response.options as Option[]) expect(option.items.map(i => i.id)).toContain('1234567890abcdef-uuid');
    const bad = await run('build_outfit', { occasion: 'interview', mustIncludeItemIds: ['123'] }, ctx());
    expect(bad.response.error).toBe('Unknown item ids: 123');
  });
});

describe('id matching', () => {
  it('matches ids and prefixes case-insensitively', async () => {
    const result = await run('present_outfit', { title: 'x', itemIds: ['FF-004', 'ff-014', 'Ff-031'], rationale: '' });
    expect(result.response).toEqual({ shown: true });
    if (result.ui?.kind !== 'outfit') throw new Error('expected outfit');
    expect(result.ui.outfit.items.map(i => i.id)).toEqual(['ff-004', 'ff-014', 'ff-031']);
  });

  it('reports an ambiguous prefix', async () => {
    const a = { ...FEMALE.items[3], id: 'abcdef12-one' };
    const b = { ...FEMALE.items[13], id: 'abcdef12-two' };
    const ctx = makeCtx({ wardrobe: [...FEMALE.items, a, b] });
    const shown = await run('present_outfit', { title: 'x', itemIds: ['#abcdef12', 'ff-031'], rationale: '' }, ctx);
    expect(shown.response).toEqual({ error: 'Ambiguous item id: #abcdef12' });
    const built = await run('build_outfit', { occasion: 'dinner', mustIncludeItemIds: ['abcdef12'] }, ctx);
    expect(built.response).toEqual({ error: 'Ambiguous item id: abcdef12' });
  });
});

describe('present_outfit ownership', () => {
  it('requires at least one owned piece', async () => {
    const result = await run('present_outfit', {
      title: 'All new',
      itemIds: [],
      suggestions: [
        { description: 'Navy dress', category: 'dresses' },
        { description: 'Black flats', category: 'footwear' },
      ],
      rationale: '',
    });
    expect(result.response).toEqual({ error: 'Include at least one piece from the wardrobe' });
    expect(result.ui).toBeUndefined();
  });
});
