jest.mock('../../../../services/ai/base/GeminiService', () => ({ GeminiService: jest.fn() }));
jest.mock('../../../../services/catalogBrowseService', () => ({ catalogBrowseService: { loadIndex: jest.fn() } }));
import { createJourney } from '../model';
import { allocateShoppingBudgets, convertPrice, journeyPrompt, pickCatalogOptions, validateJourneyPlan } from '../journeyService';
import type { SearchResult } from '../../../../services/search';

const product = (id: string, price: number, currency = 'USD', extra: any = {}): SearchResult => ({ id, title: 'Black leather loafers', brand: 'Brand '+id, image: 'https://img.example/'+id, url: 'https://shop.example/'+id, price: String(price), priceNumeric: price, currency, enriched: true, enrichedData: { images: [] }, catalog: { category: 'footwear', kind: 'footwear', department: 'men', country: currency === 'USD' ? 'US' : 'CA', currentColor: 'Black', adult: true, ...extra } } as any);
const priority = { id: 'p', title: 'Loafers', query: 'black leather loafers', category: 'footwear' as const, reason: 'Pair with trousers', wardrobeIds: [] };
describe('real catalog options and grounded plans', () => {
  it('keeps expensive options when the shopper chooses all price levels', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'Explore all price levels' } };
    expect(pickCatalogOptions([product('a', 80), product('b', 2200)], priority, s, 'male', 1).map(x => x.id)).toEqual(['a', 'b']);
  });
  it('enforces money and category, comparing other currencies approximately without relabeling them', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A limit per piece', amount: '100', currency: 'USD' } };
    const options = pickCatalogOptions([product('cheap', 80), product('cad', 60, 'CAD'), product('high', 101), product('female', 50, 'USD', { department: 'women' }), { ...product('brown', 70), title: 'Brown leather loafers', catalog: { ...product('brown', 70).catalog!, currentColor: 'Brown' } }], priority, s, 'male', 1);
    // 60 CAD is roughly 43 USD, so a CAD shop is no longer a blocker; its own CAD label is kept.
    expect(options.map(x => x.id)).toEqual(['cad', 'cheap']);
    expect(options[0].currency).toBe('CAD');
  });
  it('never fills a requested shoe type with another type that shares its color and material', () => {
    const s = createJourney('shopping');
    const sneaker = { ...product('sneaker', 40), title: 'Black leather Samba sneaker', catalog: { ...product('sneaker', 40).catalog!, footwearType: 'sneaker' } };
    expect(pickCatalogOptions([sneaker, product('loafer', 100)], priority, s, 'male', 1).map(p => p.id)).toEqual(['loafer']);
  });
  it('splits a total budget and leaves no-match groups empty instead of filling with unrelated items', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '90', currency: 'USD' } };
    expect(pickCatalogOptions([product('a', 31)], priority, s, 'male', 3)).toEqual([]);
    expect(pickCatalogOptions([product('b', 25)], { ...priority, query: 'pink running sneakers' }, s, 'male', 3)).toEqual([]);
  });
  it('rejects hallucinated wardrobe IDs, unknown categories and duplicate styles', () => {
    const plan = validateJourneyPlan({ intro: 'A few possibilities', priorities: [{ ...priority, wardrobeIds: ['real', 'invented'] }, { ...priority, category: 'madeup' }], directions: [{ styleId: 'minimalist', title: 'Clean lines', reason: 'Simple palette' }, { styleId: 'minimalist', title: 'Duplicate', reason: 'x' }, { styleId: 'unknown', title: 'x', reason: 'x' }] }, [{ id: 'real' }] as any);
    expect(plan.priorities).toHaveLength(1);
    expect(plan.priorities[0].wardrobeIds).toEqual(['real']);
    expect(plan.directions.map(x => x.styleId)).toEqual(['minimalist']);
    const prompt = journeyPrompt(createJourney('shopping'), [], null);
    expect(prompt).toContain('absent item is not proof');
    expect(prompt).toContain('Do not invent stock, prices, URLs');
  });

  // Regression cases from the 2026-11-17 live shopping session.
  const dress = (id: string, color: string, price = 80, currency = 'CAD', extra: any = {}): SearchResult => ({ ...product(id, price, currency), title: `${extra.title ?? 'Satin maxi dress'} - ${color}`, catalog: { category: 'dresses', kind: 'clothing', department: 'women', country: currency === 'CAD' ? 'CA' : 'US', currentColor: color, adult: true, styleTags: extra.styleTags ?? [] } } as any);
  const cadTrip = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '300', currency: 'CAD', lifestyle: 'Social plans and occasions', comfort: 'Fitted pieces' } };
  it('treats "red or pink" as either colour, and a gown as a dress', () => {
    const p = { ...priority, query: 'red or pink glamorous gown', category: 'dresses' as const };
    const ids = pickCatalogOptions([dress('pink', 'Soft Pink'), dress('red', 'Red'), dress('black', 'Black')], p, cadTrip, 'female', 3).map(x => x.id).sort();
    expect(ids).toEqual(['pink', 'red']);
  });
  it('keeps a product that exists in both markets when the budget is in CAD', () => {
    const p = { ...priority, query: 'satin maxi dress', category: 'dresses' as const };
    const us = { ...dress('us', 'Plum', 56, 'USD'), brand: 'MESHKI' }; const ca = { ...dress('ca', 'Plum', 74, 'CAD'), brand: 'MESHKI' };
    const options = pickCatalogOptions([us, ca], p, cadTrip, 'female', 3);
    expect(options.map(x => x.id)).toEqual(['ca']);
  });
  it('mixes colours when the shopper did not ask for one', () => {
    const p = { ...priority, query: 'satin maxi dress', category: 'dresses' as const };
    const items = [dress('b1', 'Black', 40), dress('b2', 'Black', 41), dress('b3', 'Black', 42), dress('pink', 'Soft Pink', 90), dress('green', 'Olive', 95)];
    const colors = pickCatalogOptions(items, p, cadTrip, 'female', 3).map(x => x.catalog?.currentColor);
    expect(new Set(colors).size).toBeGreaterThanOrEqual(3);
  });
  it('ranks gym pieces after occasion pieces unless the brief is about sport', () => {
    const p = { ...priority, query: 'long sleeve top', category: 'tops' as const };
    const top = (id: string, title: string, price: number, tags: string[]) => ({ ...dress(id, 'Black', price, 'CAD', { title, styleTags: tags }), catalog: { ...dress(id, 'Black').catalog!, category: 'tops', styleTags: tags } } as any);
    const items = [top('sport', 'ProStretch Long Sleeve Sports Top', 30, ['Sport']), top('mesh', 'Mesh Corset Long Sleeve Top', 45, ['Fitted', 'Occasion'])];
    expect(pickCatalogOptions(items, p, cadTrip, 'female', 3).map(x => x.id)).toEqual(['mesh', 'sport']);
    const gym = { ...cadTrip, answers: { ...cadTrip.answers, lifestyle: 'Gym and workouts' } };
    expect(pickCatalogOptions(items, p, gym, 'female', 3).map(x => x.id)).toEqual(['sport', 'mesh']);
  });
  it('does not force a colour into searches and grounds refinements in the previous plan', () => {
    const base = journeyPrompt(createJourney('shopping'), [], null);
    expect(base).not.toContain('with color/type/style');
    expect(base).toContain('Only include a colour');
    const refined = { ...cadTrip, refinements: ['I like the options, but all the gowns are black, why?'], refineFrom: [{ title: 'Fitted Dress', query: 'fitted black midi dress', category: 'dresses' as const, shown: ['Midi Dress (Black)'] }] };
    const prompt = journeyPrompt(refined, [], null);
    expect(prompt).toContain('fitted black midi dress');
    expect(prompt).toContain('all the gowns are black');
    expect(prompt).toContain('answer');
    expect(prompt).toMatch(/Keep every addition/);
  });
  it('puts the answer to the shopper\'s question ahead of the plan intro', () => {
    const plan = validateJourneyPlan({ answer: 'I searched for black to match your heels.', intro: 'Here are colourful picks.', priorities: [priority], directions: [] }, []);
    expect(plan.intro).toBe('I searched for black to match your heels.\n\nHere are colourful picks.');
  });
});


describe('shopping relevance and shared totals', () => {
  it('makes room for a pricier addition when the other piece is inexpensive', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '200', currency: 'CAD' } };
    const dress = { id: 'dress', title: 'Maxi dress', query: 'maxi dress', category: 'dresses' as const, reason: 'An evening option', wardrobeIds: [] };
    const index = [product('shoe', 130, 'CAD'), { ...product('dress', 40, 'CAD', { category: 'dresses', kind: 'clothing' }), title: 'Cotton maxi dress' }, product('usd', 120, 'USD')];
    const allocation = allocateShoppingBudgets(index, [priority, dress], s, 'male')!;
    expect(allocation).toEqual({ p: 145, dress: 55 });
    expect(Object.values(allocation).reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(200);
    expect(pickCatalogOptions(index, priority, { ...s, answers: { ...s.answers, budgetMode: 'A limit per piece', amount: String(allocation.p) } }, 'male', 2).map(p => p.id)).toEqual(['shoe']);
  });
  it('counts a cheaper shop in another currency at its converted price instead of hiding it', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '200', currency: 'CAD' } };
    const dress = { id: 'dress', title: 'Maxi dress', query: 'maxi dress', category: 'dresses' as const, reason: 'An evening option', wardrobeIds: [] };
    const index = [product('shoe', 130, 'CAD'), { ...product('dress', 40, 'CAD', { category: 'dresses', kind: 'clothing' }), title: 'Cotton maxi dress' }, product('usd', 50, 'USD')];
    const allocation = allocateShoppingBudgets(index, [priority, dress], s, 'male')!;
    expect(Object.values(allocation).reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(200);
    expect(allocation.p).toBeGreaterThan(convertPrice(50, 'USD', 'CAD')!);
    expect(pickCatalogOptions(index, priority, { ...s, answers: { ...s.answers, budgetMode: 'A limit per piece', amount: String(allocation.p) } }, 'male', 2).map(p => p.id)).toContain('usd');
  });
  it('keeps the original safe caps when the cheapest full selection exceeds the total', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '100', currency: 'CAD' } };
    expect(allocateShoppingBudgets([product('shoe', 130, 'CAD')], [priority], s, 'male')).toBeUndefined();
    expect(pickCatalogOptions([product('shoe', 130, 'CAD')], priority, s, 'male', 1)).toEqual([]);
  });
  it('does not recommend wedges as comfortable walking sandals', () => {
    const sandal = { ...priority, title: 'Sandals', query: 'comfortable sandals', reason: 'For exploring on foot' };
    const index = [{ ...product('wedge', 20), title: 'Leather wedge sandals' }, { ...product('flat', 35), title: 'Leather flat sandals' }];
    expect(pickCatalogOptions(index, sandal, createJourney('shopping'), 'male', 1).map(p => p.id)).toEqual(['flat']);
  });
  it('requires source support for requested dress length and lightweight construction', () => {
    const dress = { ...priority, query: 'lightweight maxi dress', category: 'dresses' as const };
    const index = [
      { ...product('mini', 10, 'USD', { category: 'dresses', kind: 'clothing' }), title: 'Lightweight mini dress' },
      { ...product('unknown', 20, 'USD', { category: 'dresses', kind: 'clothing' }), title: 'Long sleeve maxi dress' },
      { ...product('match', 40, 'USD', { category: 'dresses', kind: 'clothing' }), title: 'Maxi dress', description: 'A lightweight cotton dress.' },
    ];
    expect(pickCatalogOptions(index, dress, createJourney('shopping'), 'male', 1).map(p => p.id)).toEqual(['match']);
  });
  it('a larger budget actually admits newly eligible products', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '200', currency: 'CAD' } };
    const index = [product('a', 60, 'CAD'), product('b', 100, 'CAD')];
    expect(pickCatalogOptions(index, priority, s, 'male', 3).map(p => p.id)).toEqual(['a']);
    expect(pickCatalogOptions(index, priority, { ...s, answers: { ...s.answers, amount: '400' } }, 'male', 3).map(p => p.id)).toEqual(['a', 'b']);
  });
});


describe('shopping relevance and shared totals', () => {
  it('makes room for a pricier addition when the other piece is inexpensive', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '200', currency: 'CAD' } };
    const dress = { id: 'dress', title: 'Maxi dress', query: 'maxi dress', category: 'dresses' as const, reason: 'An evening option', wardrobeIds: [] };
    const index = [product('shoe', 130, 'CAD'), { ...product('dress', 40, 'CAD', { category: 'dresses', kind: 'clothing' }), title: 'Cotton maxi dress' }, product('usd', 1, 'USD')];
    const allocation = allocateShoppingBudgets(index, [priority, dress], s, 'male')!;
    expect(allocation).toEqual({ p: 145, dress: 55 });
    expect(Object.values(allocation).reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(200);
    expect(pickCatalogOptions(index, priority, { ...s, answers: { ...s.answers, budgetMode: 'A limit per piece', amount: String(allocation.p) } }, 'male', 2).map(p => p.id)).toEqual(['shoe']);
  });
  it('keeps the original safe caps when the cheapest full selection exceeds the total', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '100', currency: 'CAD' } };
    expect(allocateShoppingBudgets([product('shoe', 130, 'CAD')], [priority], s, 'male')).toBeUndefined();
    expect(pickCatalogOptions([product('shoe', 130, 'CAD')], priority, s, 'male', 1)).toEqual([]);
  });
  it('does not recommend wedges as comfortable walking sandals', () => {
    const sandal = { ...priority, title: 'Sandals', query: 'comfortable sandals', reason: 'For exploring on foot' };
    const index = [{ ...product('wedge', 20), title: 'Leather wedge sandals' }, { ...product('flat', 35), title: 'Leather flat sandals' }];
    expect(pickCatalogOptions(index, sandal, createJourney('shopping'), 'male', 1).map(p => p.id)).toEqual(['flat']);
  });
  it('requires source support for requested dress length and lightweight construction', () => {
    const dress = { ...priority, query: 'lightweight maxi dress', category: 'dresses' as const };
    const index = [
      { ...product('mini', 10, 'USD', { category: 'dresses', kind: 'clothing' }), title: 'Lightweight mini dress' },
      { ...product('unknown', 20, 'USD', { category: 'dresses', kind: 'clothing' }), title: 'Long sleeve maxi dress' },
      { ...product('match', 40, 'USD', { category: 'dresses', kind: 'clothing' }), title: 'Maxi dress', description: 'A lightweight cotton dress.' },
    ];
    expect(pickCatalogOptions(index, dress, createJourney('shopping'), 'male', 1).map(p => p.id)).toEqual(['match']);
  });
  it('a larger budget actually admits newly eligible products', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A total for this trip', amount: '200', currency: 'CAD' } };
    const index = [product('a', 60, 'CAD'), product('b', 100, 'CAD')];
    expect(pickCatalogOptions(index, priority, s, 'male', 3).map(p => p.id)).toEqual(['a']);
    expect(pickCatalogOptions(index, priority, { ...s, answers: { ...s.answers, amount: '400' } }, 'male', 3).map(p => p.id)).toEqual(['a', 'b']);
  });
});
