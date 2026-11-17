jest.mock('../../../../services/ai/base/GeminiService', () => ({ GeminiService: jest.fn() }));
jest.mock('../../../../services/catalogBrowseService', () => ({ catalogBrowseService: { loadIndex: jest.fn() } }));
import { createJourney } from '../model';
import { journeyPrompt, pickCatalogOptions, validateJourneyPlan } from '../journeyService';
import type { SearchResult } from '../../../../services/search';

const product = (id: string, price: number, currency = 'USD', extra: any = {}): SearchResult => ({ id, title: 'Black leather loafers', brand: 'Brand '+id, image: 'https://img.example/'+id, url: 'https://shop.example/'+id, price: String(price), priceNumeric: price, currency, enriched: true, enrichedData: { images: [] }, catalog: { category: 'footwear', kind: 'footwear', department: 'men', country: currency === 'USD' ? 'US' : 'CA', currentColor: 'Black', adult: true, ...extra } } as any);
const priority = { id: 'p', title: 'Loafers', query: 'black leather loafers', category: 'footwear' as const, reason: 'Pair with trousers', wardrobeIds: [] };
describe('real catalog options and grounded plans', () => {
  it('keeps expensive options when the shopper chooses all price levels', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'Explore all price levels' } };
    expect(pickCatalogOptions([product('a', 80), product('b', 2200)], priority, s, 'male', 1).map(x => x.id)).toEqual(['a', 'b']);
  });
  it('enforces explicit money and category without relabeling a CAD price as USD', () => {
    const s = { ...createJourney('shopping'), answers: { budgetMode: 'A limit per piece', amount: '100', currency: 'USD' } };
    const options = pickCatalogOptions([product('cheap', 80), product('cad', 60, 'CAD'), product('high', 101), product('female', 50, 'USD', { department: 'women' }), { ...product('brown', 70), title: 'Brown leather loafers', catalog: { ...product('brown', 70).catalog!, currentColor: 'Brown' } }], priority, s, 'male', 1);
    expect(options.map(x => x.id)).toEqual(['cheap']);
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
});
