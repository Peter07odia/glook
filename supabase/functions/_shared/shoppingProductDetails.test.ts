import { bestOffer, isRetailerLink, isValidProductId, normalizeImmersiveProduct, tokenCacheKey, tokenProductId } from './shoppingProductDetails';

const decode = (b64: string) => Buffer.from(b64, 'base64').toString('utf8');
const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Shaped like HasData's real immersive-product response (2026-11-23 test).
const response = {
  requestMetadata: { status: 'ok' },
  productResults: {
    title: "Nike Women's Air Force 1 '07",
    brand: 'Nike',
    rating: 4.8,
    reviews: 3070,
    priceRange: '$120-$125',
    aboutTheProduct: { description: 'Classic court style.' },
    thumbnails: ['https://encrypted-tbn0.gstatic.com/a', 'https://encrypted-tbn0.gstatic.com/a', 'http://insecure/b', 'https://encrypted-tbn2.gstatic.com/c'],
    stores: [
      { name: 'Journeys', tag: 'Most popular', link: 'https://www.journeys.com/product/af1', title: 'Womens AF1', price: '$119.99', extractedPrice: 119.99, shipping: 'Free', total: '$119.99', extractedTotal: 119.99, rating: 4.7, reviews: 57833, detailsAndOffers: ['In stock', '60-day returns'] },
      { name: 'Nike', tag: 'Best price', link: 'https://www.nike.com/t/af1', price: '$125.00', extractedPrice: 125, shipping: 'Free', total: '$93.75', extractedTotal: 93.75 },
      { name: 'Foot Locker', link: 'https://www.footlocker.com/product/af1.html', price: '$93.75', extractedPrice: 93.75, shipping: '+ $8.99', total: '$102.74', extractedTotal: 102.74 },
      { name: 'Google redirect', link: 'https://www.google.com/search?ibp=oshop', price: '$1.00', extractedPrice: 1 },
      { name: 'journeys', link: 'https://www.journeys.com/other', price: '$1.00', extractedPrice: 1 },
      { name: '', link: 'https://shop.example/x', price: '$1.00' },
    ],
  },
};

describe('shopping product details', () => {
  it('keeps real retailer offers, photos and details', () => {
    const d = normalizeImmersiveProduct(response, '1775877576444125703')!;
    expect(d.title).toBe("Nike Women's Air Force 1 '07");
    expect(d.photos).toEqual(['https://encrypted-tbn0.gstatic.com/a', 'https://encrypted-tbn2.gstatic.com/c']);
    expect(d.offers.map(o => o.store)).toEqual(['Journeys', 'Nike', 'Foot Locker']);
    expect(d.offers[0]).toMatchObject({ link: 'https://www.journeys.com/product/af1', tag: 'Most popular', details: ['In stock', '60-day returns'] });
    expect(d).toMatchObject({ description: 'Classic court style.', rating: 4.8, reviews: 3070, priceRange: '$120-$125' });
  });

  it('opens Shop at the lowest total, counting checkout deals and shipping', () => {
    const d = normalizeImmersiveProduct(response, '1775877576444125703')!;
    expect(bestOffer(d.offers)?.store).toBe('Nike');
    expect(bestOffer([])).toBeNull();
  });

  it('returns null when the lookup has nothing usable', () => {
    expect(normalizeImmersiveProduct({ productResults: { title: 'x', stores: [], thumbnails: [] } }, '123456')).toBeNull();
    expect(normalizeImmersiveProduct({ errors: [{ message: 'outdated' }] }, '123456')).toBeNull();
    expect(normalizeImmersiveProduct(null, '123456')).toBeNull();
  });

  it('accepts only retailer https links', () => {
    expect(isRetailerLink('https://www.stockx.com/nike-af1')).toBe(true);
    expect(isRetailerLink('http://www.stockx.com/nike-af1')).toBe(false);
    expect(isRetailerLink('https://www.google.co.uk/search?q=1')).toBe(false);
    expect(isRetailerLink('https://api.hasdata.com/scrape/google/immersive-product?x')).toBe(false);
    expect(isRetailerLink('https://user:pw@shop.example/x')).toBe(false);
    expect(isRetailerLink('not a url')).toBe(false);
  });

  it('accepts only Google Shopping style product ids', () => {
    expect(isValidProductId('17077873234841643454')).toBe(true);
    expect(isValidProductId('abc')).toBe(false);
    expect(isValidProductId('12345')).toBe(false);
    expect(isValidProductId(42)).toBe(false);
  });

  it('reads the product id from the lookup token, plain or JWT-wrapped', () => {
    const payload = { rds: 'PC_1|PROD_PC_1', productid: '1775877576444125703', catalogid: '4059711908514543997', q: 'air force 1 women' };
    expect(tokenProductId(b64url(payload), decode)).toBe('1775877576444125703');
    expect(tokenProductId(`${b64url({ alg: 'HS256' })}.${b64url(payload)}.sig-nature_x`, decode)).toBe('1775877576444125703');
    expect(tokenProductId(b64url({ ...payload, productid: 'abc' }), decode)).toBeNull();
    expect(tokenProductId(b64url({ q: 'no id here at all' }), decode)).toBeNull();
    expect(tokenProductId('not*base64*at*all*padding', decode)).toBeNull();
    expect(tokenProductId('short', decode)).toBeNull();
  });

  it('lists the colours someone can pick, without Google\'s "Any Color" view', () => {
    const tok = (n: number) => `colour-token-${n}-xxxxxxxxxxxxxxxx`;
    const withColours = { productResults: { ...response.productResults, variants: [
      { title: 'Color', items: [
        { name: 'Any Color', available: true, immersiveProductPageToken: tok(0) },
        { name: 'Black/Black', available: true, selected: true, immersiveProductPageToken: tok(1) },
        { name: 'College Grey', available: true, immersiveProductPageToken: tok(2) },
        { name: 'Sold out', available: false, immersiveProductPageToken: tok(3) },
        { name: 'No token', available: true },
      ] },
      { title: 'Size', items: [{ name: '7', available: true, immersiveProductPageToken: tok(4) }] },
    ] } };
    expect(normalizeImmersiveProduct(withColours, '1')!.colors).toEqual([
      { name: 'Black/Black', token: tok(1), selected: true },
      { name: 'College Grey', token: tok(2) },
    ]);
    expect(normalizeImmersiveProduct(response, '1')!.colors).toBeUndefined();
  });

  it('keys each colour separately, since colours share one product id', () => {
    const base = { productid: '1775877576444125703', q: 'af1' };
    expect(tokenCacheKey(b64url(base), decode)).toBe('1775877576444125703');
    expect(tokenCacheKey(b64url({ ...base, pvf: 'EhQiBWNvbG9yKgtibGFjay9ibGFjaw' }), decode)).toBe('1775877576444125703~EhQiBWNvbG9yKgtibGFjay9ibGFjaw');
    expect(tokenCacheKey(b64url({ ...base, pvf: 'a+b/c=' }), decode)).toBe('1775877576444125703~abc');
    expect(tokenProductId(b64url({ ...base, pvf: 'xyz' }), decode)).toBe('1775877576444125703');
  });
});
