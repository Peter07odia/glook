import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useCatalogDiscovery } from '../useCatalogDiscovery';
import { canonicalProduct, EMPTY_CATALOG_FILTERS, type CatalogFilters } from '../../../lib/catalogDiscovery';
import type { SearchResult } from '../../../services/search/GoogleSearchService';

const mockLoad = jest.fn();
jest.mock('../../../services/catalogBrowseService', () => ({ catalogBrowseService: { loadIndex: (...args: unknown[]) => mockLoad(...args) } }));

const product = (i: number, overrides: Partial<SearchResult> = {}, catalog: Partial<NonNullable<SearchResult['catalog']>> = {}): SearchResult => ({
  id: `apify_${i}`, title: `Dress style ${i}`, brand: i % 2 ? 'Gap' : 'MESHKI',
  image: `https://images.example/${i}.jpg`, url: `https://shop.example/${i}`, price: '40.00', currency: 'USD', ...overrides,
  catalog: { adult: true, department: 'women', country: 'US', currency: 'USD', retailer: 'gap', kind: 'clothing', category: 'dresses', currentColor: 'Black', collectedAt: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(), descriptionSource: 'retailer', ...catalog },
});
const catalog = Array.from({ length: 80 }, (_, i) => product(i));
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
};

describe('Discover refresh selection', () => {
  let tree: ReactTestRenderer;
  let feed: ReturnType<typeof useCatalogDiscovery>;
  const ids = () => feed.items.map(item => item.id);
  const keys = () => new Set(feed.items.map(canonicalProduct));
  function Harness({ category = 'new arrivals', filters = EMPTY_CATALOG_FILTERS, brands = [] }: { category?: string; filters?: CatalogFilters; brands?: string[] }) {
    feed = useCatalogDiscovery(category, filters, brands);
    return null;
  }
  async function render(props: React.ComponentProps<typeof Harness> = {}) {
    await act(async () => { tree = create(<Harness {...props} />); });
  }
  const refresh = () => act(async () => { await feed.refresh(); });
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    mockLoad.mockReset().mockResolvedValue(catalog);
  });
  afterEach(() => { act(() => tree?.unmount()); });

  it.each(['new arrivals', 'for you'])('brings 20 different recommendations forward for %s even with an unchanged catalog', async category => {
    await render({ category });
    const first = keys();
    await refresh();
    expect(feed.items).toHaveLength(20);
    expect(feed.items.every(item => !first.has(canonicalProduct(item)))).toBe(true);
    const second = keys();
    await refresh();
    expect(feed.items.every(item => !first.has(canonicalProduct(item)) && !second.has(canonicalProduct(item)))).toBe(true);
    expect(feed.total).toBe(80);
    expect(mockLoad).toHaveBeenLastCalledWith(true);
  });

  it('prioritizes newly published products and preserves their real source data', async () => {
    await render();
    const added = product(999, { brand: 'New brand', currency: 'CAD', price: '37.00' }, { country: 'CA', currency: 'CAD' });
    mockLoad.mockResolvedValue([...catalog, added]);
    await refresh();
    expect(feed.items[0]).toBe(added);
    expect(feed.items[0]).toMatchObject({ price: '37.00', currency: 'CAD', url: added.url, image: added.image });
    expect(feed.total).toBe(81);
  });

  it('preserves department, brand, color and price filters while rotating recommendations', async () => {
    const eligible = Array.from({ length: 60 }, (_, i) => product(i, { brand: 'Gap' }));
    mockLoad.mockResolvedValue([...eligible,
      product(100, { brand: 'Gap' }, { department: 'men' }),
      product(101, { brand: 'Gap' }, { currentColor: 'Blue' }),
      product(102, { brand: 'Gap', price: '70.00' }),
      product(103, { brand: 'Other' }),
      product(104, { brand: 'Gap' }, { kind: 'footwear', category: 'footwear' }),
    ]);
    const filters: CatalogFilters = { ...EMPTY_CATALOG_FILTERS, department: 'women', brands: ['Gap'], colors: ['Black'], priceBracket: 'under50' };
    await render({ filters });
    const before = keys();
    await refresh();
    expect(feed.total).toBe(60);
    expect(feed.items.every(item => !before.has(canonicalProduct(item)) && item.brand === 'Gap' && item.catalog?.department === 'women' && item.catalog.currentColor === 'Black' && Number(item.price) < 50)).toBe(true);
    expect(filters).toEqual({ ...EMPTY_CATALOG_FILTERS, department: 'women', brands: ['Gap'], colors: ['Black'], priceBracket: 'under50' });
  });

  it('resets the reveal to 20 and keeps that refreshed order stable while loading more', async () => {
    await render();
    act(() => feed.loadMore());
    expect(feed.items).toHaveLength(40);
    const before = keys();
    await refresh();
    const fresh = ids();
    expect(fresh).toHaveLength(20);
    expect(feed.items.every(item => !before.has(canonicalProduct(item)))).toBe(true);
    act(() => feed.loadMore());
    expect(feed.items).toHaveLength(40);
    expect(ids().slice(0, 20)).toEqual(fresh);
    expect(new Set(ids()).size).toBe(40);
  });

  it('does not reset or reshuffle on unrelated renders with equivalent query values', async () => {
    await render({ brands: ['Gap'] });
    await refresh();
    act(() => feed.loadMore());
    const before = ids();
    await act(async () => { tree.update(<Harness filters={{ ...EMPTY_CATALOG_FILTERS }} brands={['Gap']} />); });
    expect(ids()).toEqual(before);
  });

  it('keeps Recently added in date order instead of rotating it', async () => {
    await render({ filters: { ...EMPTY_CATALOG_FILTERS, sort: 'newest' } });
    const before = ids();
    await refresh();
    expect(ids()).toEqual(before);
    const added = product(1000);
    mockLoad.mockResolvedValue([...catalog, added]);
    await refresh();
    expect(feed.items[0]).toBe(added);
  });

  it('retains Trending membership and ordering when its catalog has not changed', async () => {
    mockLoad.mockResolvedValue(catalog.map(item => ({ ...item, catalog: { ...item.catalog!, trendSignals: ['bestseller'] } })));
    await render({ category: 'trending' });
    const before = ids();
    await refresh();
    expect(ids()).toEqual(before);
    expect(feed.items.every(item => item.catalog?.trendSignals?.includes('bestseller'))).toBe(true);
  });

  it('uses older selections after a small pool is exhausted without inventing or duplicating items', async () => {
    mockLoad.mockResolvedValue(catalog.slice(0, 25));
    await render();
    const before = keys();
    await refresh();
    expect(feed.items.slice(0, 5).every(item => !before.has(canonicalProduct(item)))).toBe(true);
    const firstRefresh = ids();
    await refresh();
    expect(ids()).not.toEqual(firstRefresh);
    expect(new Set(ids()).size).toBe(20);
    expect(feed.items.every(item => catalog.includes(item))).toBe(true);
  });

  it('preserves the current selection and pagination on failure, then retries successfully', async () => {
    await render();
    act(() => feed.loadMore());
    const before = ids();
    mockLoad.mockRejectedValueOnce(new Error('Offline'));
    await refresh();
    expect(feed.error).toBe('Offline');
    expect(feed.loading).toBe(false);
    expect(ids()).toEqual(before);
    await refresh();
    expect(feed.error).toBeNull();
    expect(feed.items).toHaveLength(20);
    expect(ids().every(id => !before.includes(id))).toBe(true);
  });

  it('does not apply an old refresh selection after the user changes filters', async () => {
    const men = Array.from({ length: 30 }, (_, i) => product(200 + i, {}, { department: 'men' }));
    mockLoad.mockResolvedValue([...catalog, ...men]);
    await render({ filters: { ...EMPTY_CATALOG_FILTERS, department: 'women' } });
    const next = deferred<SearchResult[]>();
    mockLoad.mockReturnValueOnce(next.promise);
    let pending!: Promise<void>;
    act(() => { pending = feed.refresh(); });
    await act(async () => { tree.update(<Harness filters={{ ...EMPTY_CATALOG_FILTERS, department: 'men' }} />); });
    const added = product(999, { brand: 'New brand' }, { department: 'men' });
    await act(async () => { next.resolve([...catalog, ...men, added]); await pending; });
    expect(feed.items.every(item => item.catalog?.department === 'men')).toBe(true);
    expect(feed.items[0]).not.toBe(added);
    expect(feed.items).toHaveLength(20);
  });

  it('coalesces repeated pulls while the same refresh is still in flight', async () => {
    await render();
    const next = deferred<SearchResult[]>();
    mockLoad.mockReturnValueOnce(next.promise);
    let first!: Promise<void>, second!: Promise<void>;
    act(() => { first = feed.refresh(); second = feed.refresh(); });
    expect(first).toBe(second);
    expect(mockLoad).toHaveBeenCalledTimes(2);
    await act(async () => { next.resolve(catalog); await first; });
    expect(feed.items).toHaveLength(20);
  });

  it('does not let a slow initial load overwrite a completed refresh', async () => {
    const initial = deferred<SearchResult[]>();
    mockLoad.mockReturnValueOnce(initial.promise);
    await render();
    const added = product(999, { brand: 'New brand' });
    mockLoad.mockResolvedValue([...catalog, added]);
    await refresh();
    const before = ids();
    await act(async () => { initial.resolve(catalog); await initial.promise; });
    expect(ids()).toEqual(before);
    expect(feed.total).toBe(81);
  });
});
