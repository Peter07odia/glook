import { usableProductDescription } from '../productDescription';

describe('usableProductDescription', () => {
  it('keeps real retailer copy, trimmed', () => {
    const text = '  Crafted from our premium stretch lace, it features a square neckline and long sleeves.  ';
    expect(usableProductDescription(text)).toBe(text.trim());
  });

  it('rejects unresolved page-data references like $ac', () => {
    expect(usableProductDescription('$ac')).toBeNull();
    expect(usableProductDescription('$ad')).toBeNull();
    expect(usableProductDescription('$ac.')).toBeNull();
    expect(usableProductDescription('$1f')).toBeNull();
  });

  it('rejects the "<title> from <brand>" placeholder written at save', () => {
    expect(usableProductDescription("'Viola' Black Vegan Leather Midi Dress from House of CB")).toBeNull();
  });

  it('rejects storefront SEO boilerplate', () => {
    expect(usableProductDescription(
      'Buy City Rebel Faux Leather Jacket from Fashion Nova. These Fashion Nova Designed are available in most sizes. Receive free US shipping on orders over $75.',
    )).toBeNull();
  });

  it('rejects empty and too-short text', () => {
    expect(usableProductDescription(null)).toBeNull();
    expect(usableProductDescription('')).toBeNull();
    expect(usableProductDescription('Dress')).toBeNull();
  });
});
