import { canonicalProduct } from '../catalogDiscovery';
import { pinVisibleFirst } from '../forYouRefresh';
import type { SearchResult } from '../../services/search/GoogleSearchService';

const item = (id: string, title = `Piece ${id}`): SearchResult => ({
  id, brand: 'Brand', title, price: '10.00', currency: 'USD', image: `https://img/${id}`, url: `https://shop/${id}`,
  catalog: { adult: true, department: 'women', country: 'US', currency: 'USD', retailer: 'brand', kind: 'clothing', category: 'tops', currentColor: 'Black' },
} as SearchResult);

describe('pinVisibleFirst', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => item(id));
  const key = (id: string) => canonicalProduct(items.find(p => p.id === id)!);

  it('keeps visible cards first in on-screen order and the rest in their existing order', () => {
    expect(pinVisibleFirst(items, [key('e'), key('b')]).map(p => p.id)).toEqual(['e', 'b', 'a', 'c', 'd', 'f']);
  });

  it('ignores visible keys that are no longer in the catalog', () => {
    expect(pinVisibleFirst(items, ['gone', key('c')]).map(p => p.id)).toEqual(['c', 'a', 'b', 'd', 'e', 'f']);
  });

  it('does not reorder or mutate the input', () => {
    const input = [...items];
    pinVisibleFirst(input, [key('f')]);
    expect(input).toEqual(items);
  });

  it('stays fast on a full-size catalog (it runs on the JS thread during tab switches)', () => {
    const large = Array.from({ length: 12000 }, (_, i) => item(String(i)));
    const visible = large.slice(500, 520).map(canonicalProduct);
    const started = Date.now();
    const result = pinVisibleFirst(large, visible);
    expect(Date.now() - started).toBeLessThan(200);
    expect(result.slice(0, 20).map(p => p.id)).toEqual(large.slice(500, 520).map(p => p.id));
    expect(result).toHaveLength(12000);
  });
});

describe('canonicalProduct', () => {
  it('returns the same key for repeated calls on the same product', () => {
    const p = item('x', 'Relaxed Fleece Hoodie!');
    expect(canonicalProduct(p)).toBe('brand|relaxedfleecehoodie|black');
    expect(canonicalProduct(p)).toBe(canonicalProduct(p));
    expect(canonicalProduct({ ...p })).toBe(canonicalProduct(p));
  });
});
