import { searchCatalog, mergeSearchSources } from '../catalogSearch';
import type { SearchResult } from '../../services/search/GoogleSearchService';

const item = (id: string, title: string, brand = 'Zara', catalog: Partial<NonNullable<SearchResult['catalog']>> = {}, extra: Partial<SearchResult> = {}): SearchResult => ({
  id, title, brand, price: '40.00', currency: 'USD', image: `https://img/${id}`, url: `https://shop/${id}`, ...extra,
  catalog: { adult: true, department: 'women', country: 'US', currency: 'USD', retailer: brand, kind: 'clothing', category: 'tops', collectedAt: '2026-11-15T00:00:00Z', descriptionSource: 'retailer', ...catalog } as NonNullable<SearchResult['catalog']>,
});

describe('searchCatalog', () => {
  it('requires every meaningful query word, so loose matches stay out', () => {
    const items = [item('a', 'Black leather jacket'), item('b', 'Black satin dress'), item('c', 'Brown leather boots', 'Zara', { kind: 'footwear', category: 'footwear', footwearType: 'boot' })];
    expect(searchCatalog(items, 'black leather jacket').map(p => p.id)).toEqual(['a']);
    expect(searchCatalog(items, 'leather').map(p => p.id).sort()).toEqual(['a', 'c']);
  });

  it('matches plurals, joined words and brand names', () => {
    const items = [item('af1', 'Air Force 1 07 sneakers', 'Nike', { kind: 'footwear', category: 'footwear', footwearType: 'sneaker' }), item('dunk', 'Dunk Low Retro', 'Nike', { kind: 'footwear', category: 'footwear', footwearType: 'sneaker' })];
    expect(searchCatalog(items, 'Airforce 1').map(p => p.id)).toEqual(['af1']);
    expect(searchCatalog(items, 'nike dunks').map(p => p.id)).toEqual(['dunk']);
    expect(searchCatalog(items, 'nike trainers').map(p => p.id).sort()).toEqual(['af1', 'dunk']);
  });

  it('does not let a short number match inside other words or sizes', () => {
    const items = [item('x', 'Ribbed top 10 colours'), item('y', 'Air Force 1 low', 'Nike')];
    expect(searchCatalog(items, 'air force 1').map(p => p.id)).toEqual(['y']);
    expect(searchCatalog([item('z', 'Top 12')], '1')).toEqual([]);
  });

  it('uses an explicit gender word in the query over the profile department', () => {
    const items = [item('w', 'Wool coat', 'Zara', { department: 'women', category: 'coats' }), item('m', 'Wool coat', 'Zara', { department: 'men', category: 'coats' })];
    expect(searchCatalog(items, 'wool coat', { department: 'women' }).map(p => p.id)).toEqual(['w']);
    expect(searchCatalog(items, 'mens wool coat', { department: 'women' }).map(p => p.id)).toEqual(['m']);
    expect(searchCatalog(items, 'wool coat').length).toBe(1); // one listing per product
  });

  it('keeps the other department’s sneakers, after the shopper’s own', () => {
    const shoe = { kind: 'footwear' as const, category: 'footwear' };
    const items = [item('m', "Nike Air Force 1 '07 Men's Shoes", 'Nike', { ...shoe, department: 'men', footwearType: 'sneaker' }),
      item('w', "Nike Air Force 1 '07 SE Women's Shoes", 'Nike', { ...shoe, department: 'women' }),
      item('mh', 'Nike Club Fleece Hoodie', 'Nike', { department: 'men' })];
    expect(searchCatalog(items, 'air force 1', { department: 'women' }).map(p => p.id)).toEqual(['w', 'm']);
    expect(searchCatalog(items, 'nike sneakers', { department: 'women' }).map(p => p.id)).toEqual(['w', 'm']);
    expect(searchCatalog(items, 'nike hoodie', { department: 'women' })).toEqual([]);
  });

  it('shows one card per style when colour variants share a title', () => {
    const items = [item('1', 'Rasco Loafers', 'Nine West', { currentColor: 'Black' }), item('2', 'Rasco Loafers', 'Nine West', { currentColor: 'Tan' })];
    expect(searchCatalog(items, 'loafers').map(p => p.id)).toEqual(['1']);
  });

  it('ranks title phrase matches above scattered matches', () => {
    const items = [item('scatter', 'Midi skirt in black with slit', 'Zara', { category: 'skirts' }), item('phrase', 'Black midi skirt', 'H&M', { category: 'skirts' })];
    expect(searchCatalog(items, 'black midi skirt').map(p => p.id)).toEqual(['phrase', 'scatter']);
  });

  it('returns nothing for an empty or stopword-only query', () => {
    expect(searchCatalog([item('a', 'Top')], '   ')).toEqual([]);
    expect(searchCatalog([item('a', 'Top')], 'for women')).toEqual([]);
  });
});

describe('mergeSearchSources', () => {
  it('alternates catalog and web results, starting with the catalog', () => {
    const c = [item('c1', 'A'), item('c2', 'B')], w = [item('w1', 'C'), item('w2', 'D'), item('w3', 'E')];
    expect(mergeSearchSources(c, w).map(p => p.id)).toEqual(['c1', 'w1', 'c2', 'w2', 'w3']);
  });
  it('drops a web result with the same id as a catalog result', () => {
    expect(mergeSearchSources([item('same', 'A')], [item('same', 'A'), item('w', 'B')]).map(p => p.id)).toEqual(['same', 'w']);
  });
});
