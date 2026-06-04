import { canTryOnProduct, formatBuyNowPriceLabel } from '../productDetailsState';

describe('product details state', () => {
  it('allows try on only when the product has an image', () => {
    expect(canTryOnProduct({ image: 'https://example.com/item.jpg' })).toBe(true);
    expect(canTryOnProduct({ image: '' })).toBe(false);
    expect(canTryOnProduct({})).toBe(false);
  });

  it('formats the buy now price label when price is available', () => {
    expect(formatBuyNowPriceLabel({ price: 27.99 })).toBe('$27.99');
    expect(formatBuyNowPriceLabel({ price: 27.99, currency: 'CA$' })).toBe('CA$27.99');
    expect(formatBuyNowPriceLabel({})).toBeNull();
  });
});
