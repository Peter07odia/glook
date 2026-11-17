import {
  isComparableReading,
  isNotifiablePriceDrop,
  isTrackableProductUrl,
  readJsonLdPrice,
  readProductPrice,
  readShopifyProductJs,
  shopifyJsUrl,
} from './priceReader';

const ld = (data: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;

describe('isTrackableProductUrl', () => {
  it('accepts https catalog retailer product pages only', () => {
    expect(isTrackableProductUrl('https://www.gap.com/browse/product.do?pid=1179743002')).toBe(true);
    expect(isTrackableProductUrl('http://www.gap.com/browse/product.do?pid=1')).toBe(false);
    expect(isTrackableProductUrl('https://evil.example/products/x')).toBe(false);
    expect(isTrackableProductUrl('https://www.gap.com.evil.example/x')).toBe(false);
    expect(isTrackableProductUrl('https://user:pw@www.gap.com/x')).toBe(false);
    expect(isTrackableProductUrl(42)).toBe(false);
    expect(isTrackableProductUrl('https://deadstock.ca/products/x')).toBe(true);
  });
});

describe('readJsonLdPrice', () => {
  it('reads a single Offer with currency (boohoo shape)', () => {
    const html = ld([{ '@type': 'Product', offers: { '@type': 'Offer', price: 15.6, priceCurrency: 'USD', availability: 'https://schema.org/InStock' } }]);
    expect(readJsonLdPrice(html, 'https://us.boohoo.com/product/x')).toEqual({ price: 15.6, currency: 'USD', available: true, method: 'jsonld' });
  });

  it('picks the offer for the ?variant in the URL (jaded shape)', () => {
    const html = ld({ '@type': 'Product', offers: [
      { '@type': 'Offer', price: 38, priceCurrency: 'CAD', availability: 'https://schema.org/OutOfStock', url: '/en-ca/products/t?variant=111' },
      { '@type': 'Offer', price: 20, priceCurrency: 'CAD', availability: 'https://schema.org/InStock', url: '/en-ca/products/t?variant=222' },
    ] });
    expect(readJsonLdPrice(html, 'https://jadedldn.com/products/t?variant=111')).toEqual({ price: 38, currency: 'CAD', available: false, method: 'jsonld' });
  });

  it('without a variant, uses the lowest in-stock offer', () => {
    const html = ld({ '@type': 'Product', offers: [
      { price: '90', priceCurrency: 'USD', availability: 'InStock' },
      { price: '70', priceCurrency: 'USD', availability: 'OutOfStock' },
      { price: '85', priceCurrency: 'USD', availability: 'InStock' },
    ] });
    expect(readJsonLdPrice(html, 'https://www.nike.com/t/x')?.price).toBe(85);
  });

  it('reads AggregateOffer lowPrice and string prices without currency (miu miu shape)', () => {
    expect(readJsonLdPrice(ld({ '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: '4,300' } }), 'https://www.miumiu.com/p')).toEqual({ price: 4300, currency: null, available: null, method: 'jsonld' });
  });

  it('finds the Product inside @graph and ignores non-product blocks and bad JSON', () => {
    const html = '<script type="application/ld+json">{bad</script>'
      + ld({ '@type': 'BreadcrumbList', itemListElement: [] })
      + ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'Product', offers: { price: 12, priceCurrency: 'usd' } }] });
    expect(readJsonLdPrice(html, 'https://www.quay.com/products/x')?.price).toBe(12);
  });

  it('reads priceSpecification and skips the strikethrough price (dolce vita shape)', () => {
    const html = ld({ '@type': 'Product', offers: [{ '@type': 'Offer', availability: 'http://schema.org/InStock', priceSpecification: [
      { '@type': 'UnitPriceSpecification', price: 135, priceCurrency: 'USD', priceType: 'https://schema.org/StrikethroughPrice' },
      { '@type': 'UnitPriceSpecification', price: '99.90', priceCurrency: 'USD' },
    ] }] });
    expect(readJsonLdPrice(html, 'https://www.dolcevita.com/products/x')).toMatchObject({ price: 99.9, currency: 'USD' });
  });

  it('matches the ?color of a colour-split ProductGroup (fashion nova shape)', () => {
    const html = ld({ '@type': 'ProductGroup', hasVariant: [
      { '@type': 'Product', color: 'Black', offers: { price: '16.00', priceCurrency: 'CAD', availability: 'InStock', url: 'https://www.fashionnova.com/en-ca/products/j?color=black&variant=1' } },
      { '@type': 'Product', color: 'Bleach Blue Wash', offers: { price: '32.00', priceCurrency: 'CAD', availability: 'InStock', url: 'https://www.fashionnova.com/en-ca/products/j?color=bleach-blue-wash&variant=2' } },
    ] });
    expect(readJsonLdPrice(html, 'https://www.fashionnova.com/en-ca/products/j?color=bleach-blue-wash')?.price).toBe(32);
  });

  it('returns null when no product price exists', () => {
    expect(readJsonLdPrice('<html></html>', 'https://www.gap.com/x')).toBeNull();
    expect(readJsonLdPrice(ld({ '@type': 'Product', offers: { price: 0 } }), 'https://www.gap.com/x')).toBeNull();
  });
});

describe('readShopifyProductJs', () => {
  const product = { price: 1800, available: true, variants: [
    { id: 1, price: 1800, available: true },
    { id: 2, price: 3800, available: true },
    { id: 3, price: 1500, available: false },
  ] };
  it('uses the exact variant from the URL', () => {
    expect(readShopifyProductJs(product, 'https://www.meshki.us/products/x?variant=2')).toEqual({ price: 38, currency: null, available: true, method: 'shopify' });
  });
  it('otherwise uses the cheapest in-stock variant', () => {
    expect(readShopifyProductJs(product, 'https://www.meshki.us/products/x')?.price).toBe(18);
  });
  it('builds the .js URL only for /products/ paths', () => {
    expect(shopifyJsUrl('https://www.meshki.us/products/bag-black?variant=1')).toBe('https://www.meshki.us/products/bag-black.js');
    expect(shopifyJsUrl('https://www.gap.com/browse/product.do?pid=1')).toBeNull();
  });
});

describe('readProductPrice', () => {
  const response = (body: string, ok = true, url = '') => ({ ok, url, text: async () => body }) as unknown as Response;

  it('prefers the page JSON-LD', async () => {
    const fetchImpl = jest.fn(async () => response(ld({ '@type': 'Product', offers: { price: 50, priceCurrency: 'USD' } })));
    await expect(readProductPrice('https://www.riverisland.com/us/p/x', fetchImpl)).resolves.toMatchObject({ price: 50, method: 'jsonld' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('falls back to Shopify .js when the page is blocked', async () => {
    const fetchImpl = jest.fn(async (url: string) => (url.endsWith('.js')
      ? response(JSON.stringify({ variants: [{ id: 9, price: 18000, available: true }] }))
      : response('Forbidden', false)));
    await expect(readProductPrice('https://www.meshki.us/products/bag', fetchImpl)).resolves.toMatchObject({ price: 180, method: 'shopify' });
  });

  it('never fetches hosts outside the catalog and ignores redirects off it', async () => {
    const fetchImpl = jest.fn();
    await expect(readProductPrice('https://evil.example/products/x', fetchImpl)).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    const redirected = jest.fn(async () => response(ld({ '@type': 'Product', offers: { price: 1 } }), true, 'https://evil.example/'));
    await expect(readProductPrice('https://www.gap.com/browse/product.do?pid=1', redirected)).resolves.toBeNull();
  });
});

describe('drop rules', () => {
  it('compares only same-method, same-currency readings', () => {
    expect(isComparableReading({ method: 'jsonld', currency: 'USD' }, { method: 'jsonld', currency: 'USD' })).toBe(true);
    expect(isComparableReading({ method: 'jsonld', currency: 'USD' }, { method: 'jsonld', currency: 'CAD' })).toBe(false);
    expect(isComparableReading({ method: 'jsonld', currency: null }, { method: 'shopify', currency: null })).toBe(false);
  });

  it('needs a 5% drop and a new low versus the last notification, while in stock', () => {
    expect(isNotifiablePriceDrop({ baselinePrice: 100, lastNotifiedPrice: null, currentPrice: 96, available: true })).toBe(false);
    expect(isNotifiablePriceDrop({ baselinePrice: 100, lastNotifiedPrice: null, currentPrice: 95, available: true })).toBe(true);
    expect(isNotifiablePriceDrop({ baselinePrice: 100, lastNotifiedPrice: 80, currentPrice: 80, available: true })).toBe(false);
    expect(isNotifiablePriceDrop({ baselinePrice: 100, lastNotifiedPrice: 80, currentPrice: 70, available: null })).toBe(true);
    expect(isNotifiablePriceDrop({ baselinePrice: 100, lastNotifiedPrice: null, currentPrice: 50, available: false })).toBe(false);
  });
});
