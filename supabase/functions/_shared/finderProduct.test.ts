import { readFileSync } from 'fs';
import { join } from 'path';
import { addFinderShopifyGallery, finderRetailerUrl, parseFinderProduct, readFinderProduct } from './finderProduct';

const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__/finder', name), 'utf8');
const fnUrl = 'https://www.fashionnova.com/en-ax/products/workwear-corduroy-vest?color=brown';
const uwUrl = 'https://universalworks.com/products/scarlet-wool-fleece-zip-waistcoat';
const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const product = { '@type': 'Product', name: 'Waistcoat', url: uwUrl, image: 'https://cdn.shopify.com/s/files/1/1831/8429/files/vest.jpg', offers: { price: '125', priceCurrency: 'GBP' } };

it('extracts the reported Fashion Nova PDP, actual international money and four distinct source photos', () => {
  const found = parseFinderProduct(fixture('fashionnova.html'), fnUrl)!;
  expect(found).toMatchObject({ title: 'Workwear Corduroy Vest', brand: 'Fashion Nova', price: 'EUR 22.95', currency: 'EUR', url: fnUrl, finder: { status: 'verified', shippingToUser: 'unknown' } });
  expect(found.enrichedData.images).toHaveLength(4);
  expect(found.enrichedData.images.every(url => url.includes('Brown') && url.includes('width=1600'))).toBe(true);
});
it('retains the six Universal Works views and deduplicates Shopify CDN aliases', () => {
  const found = parseFinderProduct(fixture('universalworks.html'), uwUrl)!;
  const enriched = addFinderShopifyGallery(found, JSON.parse(fixture('universalworks.json')));
  expect(enriched).toMatchObject({ brand: 'Universal Works', priceNumeric: 125, currency: 'GBP' });
  expect(enriched.enrichedData.images).toHaveLength(6);
  expect(enriched.description).toContain('Zip Waistcoat');
});
it('does not scrape category pages, social sites, credentials, unknown hosts or private IPs', () => {
  for (const url of ['https://www.boohooman.com/mens/trousers/pleated', 'https://www.fashionnova.com/collections/mens', 'https://instagram.com/p/x', 'https://127.0.0.1/products/a', 'https://www.fashionnova.com.evil.test/products/a', 'https://u:p@www.fashionnova.com/products/a', 'http://universalworks.com/products/a']) expect(finderRetailerUrl(url)).toBeNull();
});
it('never treats a category/recommendation Product as the requested item', () => {
  expect(parseFinderProduct(ld({ '@type': 'ItemList', itemListElement: [product] }), uwUrl)).toBeNull();
  expect(parseFinderProduct(ld({ ...product, url: uwUrl + '-different' }), uwUrl)).toBeNull();
  expect(parseFinderProduct(ld([product, { ...product, url: uwUrl + '-different' }]), uwUrl)?.title).toBe('Waistcoat');
});
it('binds requested colour and variant without silently changing the offer', () => {
  const root = { ...product, '@type': 'ProductGroup', offers: undefined, hasVariant: [
    { ...product, color: 'Brown', offers: { price: 125, priceCurrency: 'GBP', url: uwUrl + '?variant=1' } },
    { ...product, color: 'Red', image: 'https://universalworks.com/cdn/shop/files/red.jpg', offers: { price: 150, priceCurrency: 'GBP', url: uwUrl + '?variant=2' } },
  ] };
  const selected = parseFinderProduct(ld(root), uwUrl + '?color=red&variant=2')!;
  expect(selected.priceNumeric).toBe(150); expect(selected.enrichedData.images).toHaveLength(1); expect(selected.image).toContain('red.jpg');
  expect(parseFinderProduct(ld(root), uwUrl + '?color=blue')).toBeNull();
  expect(parseFinderProduct(ld(root), uwUrl + '?color=red&variant=1')).toBeNull();
});
it('rejects missing/ambiguous currency and invalid prices instead of assuming dollars', () => {
  for (const offer of [{ price: 10, priceCurrency: '$' }, { price: -1, priceCurrency: 'GBP' }, { price: 'NaN', priceCurrency: 'USD' }, { lowPrice: 10, priceCurrency: 'GBP' }]) expect(parseFinderProduct(ld({ ...product, offers: offer }), uwUrl)).toBeNull();
});
it('checks redirects before fetching and respects retailer access refusal', async () => {
  const fetcher = jest.fn().mockResolvedValue({ status: 302, headers: { get: () => 'https://127.0.0.1/products/a' }, body: { cancel: jest.fn() } });
  expect(await readFinderProduct(uwUrl, fetcher)).toEqual({ url: uwUrl, status: 'unavailable' });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const denied = jest.fn().mockResolvedValue({ status: 403, ok: false, headers: { get: () => null }, body: { cancel: jest.fn() } });
  expect((await readFinderProduct(uwUrl, denied)).status).toBe('unavailable');
  expect(denied).toHaveBeenCalledTimes(1);
});
