const mockInvoke = jest.fn();
jest.mock('../../lib/supabase', () => ({ supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } } }));
const mockCatalogFull = jest.fn(async (item: any) => ({ ...item, enrichedData: { images: ['https://images.hm.com/front.jpg','https://images.hm.com/back.jpg'] }, enriched: true }));
jest.mock('../catalogBrowseService', () => ({ catalogBrowseService: {
  loadIndex: async () => [{ id: 'catalog-hm', title: 'Shoulder-Pad Dress', brand: 'H&M', price: '59.99', currency: 'USD', url: 'https://www2.hm.com/en_us/productpage.1372540001.html', image: 'https://images.hm.com/front.jpg', catalog: { collectedAt: '2026-11-15', department: 'women', country: 'US', currency: 'USD', adult: true } }],
  getFullProduct: (item: unknown) => mockCatalogFull(item),
} }));
import { finderCatalogKey, finderProductDetailsService, isFinderShoppingCandidate } from '../finderProductDetailsService';
import type { SearchResult } from '../search/GoogleSearchService';
const item = (key: string): SearchResult => ({ id: key, url: `https://universalworks.com/products/${key}`, image: 'https://thumb.test/small.jpg', title: 'Lens title', brand: 'Unknown', source: 'google_lens' });
beforeEach(() => mockInvoke.mockReset());
it('replaces provider thumbnails with verified source money, gallery, brand and direct link; caches by exact variant URL', async () => {
  const raw = item('one');
  mockInvoke.mockResolvedValue({ data: { success: true, results: [{ url: raw.url, status: 'verified', product: { title: 'Source waistcoat', brand: 'Universal Works', price: 'GBP 125.00', currency: 'GBP', image: 'https://photos.test/front.jpg', url: raw.url, enriched: true, enrichedData: { images: ['https://photos.test/front.jpg','https://photos.test/back.jpg'] }, finder: { status: 'verified' } } }] } });
  const found = await finderProductDetailsService.enrich(raw);
  expect(found).toMatchObject({ id: 'one', title: 'Source waistcoat', brand: 'Universal Works', currency: 'GBP', source: 'google_lens' });
  expect(found.enrichedData?.images).toHaveLength(2);
  expect(found.image).not.toContain('thumb');
  expect(await finderProductDetailsService.enrich(raw)).toEqual(found); expect(mockInvoke).toHaveBeenCalledTimes(1);
});
it('keeps an individual Lens product when its schema cannot be extracted', async () => {
  const raw = item('category');
  mockInvoke.mockResolvedValue({ data: { success: true, results: [{ url: raw.url, status: 'not_product' }] } });
  expect((await finderProductDetailsService.enrichBatch([raw]))[0]).toMatchObject({ id: raw.id, url: raw.url, finder: { status: 'unavailable' } });
  expect(await finderProductDetailsService.enrich(raw)).toMatchObject({ url: raw.url, finder: { status: 'unavailable' } });
});
it('keeps the original retailer link usable when scraping is blocked', async () => {
  const raw = item('blocked');
  mockInvoke.mockResolvedValue({ data: { success: true, results: [{ url: raw.url, status: 'unavailable' }] } });
  expect((await finderProductDetailsService.enrichBatch([raw]))[0]?.finder?.status).toBe('unavailable');
  expect(await finderProductDetailsService.enrich(raw)).toMatchObject({ url: raw.url, image: raw.image, finder: { status: 'unavailable' } });
});
it('filters social and collection links before the shopping grid', () => {
  expect(isFinderShoppingCandidate({ url: 'https://www.instagram.com/p/abc/' })).toBe(false);
  expect(isFinderShoppingCandidate({ url: 'https://www.boohooman.com/mens/trousers' })).toBe(false);
  expect(isFinderShoppingCandidate({ url: 'https://unknown-store.test/products/a' })).toBe(false);
  expect(isFinderShoppingCandidate({ url: 'https://another-real-retailer.com/products/dress' })).toBe(true);
  expect(isFinderShoppingCandidate({ url: 'https://www2.hm.com/en_ca/productpage.123.html' })).toBe(true);
  expect(isFinderShoppingCandidate({ url: 'https://www.fashionnova.com/en-ca/products/a?color=red' })).toBe(true);
  expect(isFinderShoppingCandidate({ url: 'https://www.fashionnova.com/collections/mens' })).toBe(false);
});
it('falls back to the source without invented money when the details service fails', async () => {
  const raw = { ...item('hm-timeout'), url: 'https://www2.hm.com/en_us/productpage.123.html' };
  mockInvoke.mockResolvedValue({ error: { message: 'timeout' } });
  expect(await finderProductDetailsService.enrich(raw)).toMatchObject({ brand: 'H&M', url: raw.url, finder: { status: 'unavailable' } });
  expect(await finderProductDetailsService.enrich(raw)).not.toHaveProperty('price');
});
it('hydrates the exact H&M catalog item before trying a blocked retailer scrape', async () => {
  const found = await finderProductDetailsService.enrich({ ...item('hm-known'), url: 'https://www2.hm.com/en_us/productpage.1372540001.html?utm_source=lens' });
  expect(mockInvoke).not.toHaveBeenCalled();
  expect(found).toMatchObject({ id: 'hm-known', title: 'Shoulder-Pad Dress', price: '59.99', currency: 'USD', finder: { status: 'verified', detailsSource: 'catalog' } });
  expect(found.enrichedData?.images).toHaveLength(2);
});
it('never joins different markets, colours or variants in the catalog fallback', () => {
  expect(finderCatalogKey('https://www2.hm.com/en_us/productpage.1372540001.html?utm_source=lens')).toBe(finderCatalogKey('https://www.hm.com/en_us/productpage.1372540001.html'));
  expect(finderCatalogKey('https://www2.hm.com/en_us/productpage.1372540001.html')).not.toBe(finderCatalogKey('https://www2.hm.com/en_ca/productpage.1372540001.html'));
  expect(finderCatalogKey('https://shop.com/products/a?color=red&variant=1')).not.toBe(finderCatalogKey('https://shop.com/products/a?color=blue&variant=2'));
});
