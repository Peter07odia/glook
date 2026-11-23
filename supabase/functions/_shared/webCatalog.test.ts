import { buildWebCatalogItem, parseWebCatalogTags, readableOffers, webCatalogId, webCatalogTagPrompt, type StorePage } from './webCatalog';

const page = (overrides: Partial<StorePage> = {}): StorePage => ({
  title: "Nike Air Force 1 '07 Women's Shoes", brand: 'Nike', url: 'https://www.nike.com/t/air-force-1-07-womens-shoes/DD8959-100',
  image: 'https://static.nike.com/a.png', description: 'Court classic.', priceNumeric: 115, currency: 'USD',
  enrichedData: { images: ['https://static.nike.com/a.png', 'https://static.nike.com/b.png', 'http://insecure/c.png'] },
  finder: { retailer: 'Nike' }, ...overrides,
});
const tags = { department: 'women' as const, kind: 'footwear' as const, category: 'footwear', footwearType: 'sneaker', color: 'White' };
const details = { title: "Nike Women's Air Force 1 '07", brand: 'Nike' };
const offer = (store: string, link: string, total: number) => ({ store, title: '', link, price: '', priceNumeric: total, total: '', totalNumeric: total, shipping: '', rating: null, reviews: null, details: [] });

describe('web products into the catalog', () => {
  it('builds a catalog item the app accepts, with the store page as the source of truth', () => {
    const result = buildWebCatalogItem({ key: '1775877576444125703', details, page: page(), tags, collectedAt: '2026-11-24T03:00:00.000Z' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.item).toMatchObject({
      id: 'apify_web_1775877576444125703', title: "Nike Air Force 1 '07 Women's Shoes", brand: 'Nike', price: '115.00', priceNumeric: 115,
      currency: 'USD', image: 'https://static.nike.com/a.png', url: page().url, source: 'web_catalog',
      enrichedData: { images: ['https://static.nike.com/a.png', 'https://static.nike.com/b.png'] },
      catalog: { adult: true, department: 'women', country: 'US', currency: 'USD', retailer: 'Nike', kind: 'footwear', category: 'footwear',
        footwearType: 'sneaker', currentColor: 'White', descriptionSource: 'retailer', sourceCollection: 'web' },
    });
  });

  it('holds web items to the catalog bar', () => {
    const build = (p: Partial<StorePage>) => buildWebCatalogItem({ key: '1775877576444125703', details, page: page(p), tags, collectedAt: 'x' });
    expect(build({ currency: 'CAD' })).toEqual({ ok: false, reason: 'not_usd' });
    expect(build({ priceNumeric: 0 })).toEqual({ ok: false, reason: 'no_price' });
    expect(build({ enrichedData: { images: [] } })).toEqual({ ok: false, reason: 'too_few_photos' });
    expect(build({ title: "Nike Air Force 1 LE Big Kids' Shoes" })).toEqual({ ok: false, reason: 'child_product' });
    expect(build({ url: 'https://www.nike.com/t/air-force-1-le-big-kids-shoes/X' })).toEqual({ ok: false, reason: 'child_product' });
    expect(build({ url: 'https://unknown-store.example/p/1' })).toEqual({ ok: false, reason: 'unsupported_store' });
  });

  it('accepts only tags from the catalog vocabulary', () => {
    expect(parseWebCatalogTags({ department: 'Women', kind: 'clothing', category: 'Dresses', color: 'Red' }))
      .toEqual({ department: 'women', kind: 'clothing', category: 'dresses', color: 'Red' });
    expect(parseWebCatalogTags({ department: 'men', kind: 'footwear', footwearType: 'boot' }))
      .toEqual({ department: 'men', kind: 'footwear', category: 'footwear', footwearType: 'boot' });
    expect(parseWebCatalogTags({ department: 'men', kind: 'accessories' })).toEqual({ department: 'men', kind: 'accessories', category: 'accessories' });
    expect(parseWebCatalogTags({ department: 'unisex', kind: 'clothing', category: 'tops' })).toBeNull();
    expect(parseWebCatalogTags({ department: 'men', kind: 'clothing', category: 'swimwear' })).toBeNull();
    expect(parseWebCatalogTags({ department: 'men', kind: 'footwear', footwearType: 'rollerblade' })).toBeNull();
    expect(parseWebCatalogTags('nope')).toBeNull();
  });

  it('only tries stores whose pages can be verified, cheapest first', () => {
    const offers = [offer('StockX', 'https://stockx.com/nike-af1', 71), offer('Nike', 'https://www.nike.com/t/af1', 115), offer('Nordstrom', 'https://www.nordstrom.com/s/af1/1', 110)];
    expect(readableOffers({ offers }).map(o => o.store)).toEqual(['Nordstrom', 'Nike']);
  });

  it('gives each colour its own id and keeps ids in the catalog id format', () => {
    expect(webCatalogId('1775877576444125703~EhQiBWNvbG9y-Kgt_x')).toBe('apify_web_1775877576444125703EhQiBWNvbG9yKgtx');
    expect(webCatalogId('1775877576444125703')).not.toBe(webCatalogId('1775877576444125703~abc'));
  });

  it('asks for the catalog vocabulary only', () => {
    const prompt = webCatalogTagPrompt(page());
    expect(prompt).toContain('jumpsuits');
    expect(prompt).toContain('sneaker');
    expect(prompt).toContain("Title: Nike Air Force 1 '07 Women's Shoes");
  });
});
