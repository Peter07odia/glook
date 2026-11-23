import { formatProductPrice, getProductDisplayTitle, getProductImages, getProductShopAction, hasProductDetails } from '../productPresentation';
import { findBrandLogo } from '../../../lib/brandLogos';

describe('source product presentation', () => {
  it('removes trailing colors while keeping non-color product names intact', () => {
    expect(getProductDisplayTitle({ title: 'Marine Satin & Velvet Corset Maxi Dress - Black/Blush Gold' })).toBe('Marine Satin & Velvet Corset Maxi Dress');
    expect(getProductDisplayTitle({ title: 'Relaxed shirt - Ocean Mist', enrichedData: { images: [], colors: ['Ocean Mist'] } })).toBe('Relaxed shirt');
    expect(getProductDisplayTitle({ title: 'Two-piece - Limited Edition' })).toBe('Two-piece - Limited Edition');
  });
  it('keeps the primary photo when gallery data is empty or duplicated', () => {
    const product = { image: 'https://img/front.jpg', enrichedData: { images: ['https://img/front.jpg', ' https://img/back.jpg ', '', null as any] } };
    expect(getProductImages(product)).toEqual(['https://img/front.jpg', 'https://img/back.jpg']);
    expect(getProductImages({ ...product, enrichedData: { images: [] } })).toEqual(['https://img/front.jpg']);
  });
  it('uses uncropped product-sized Shopify photos and removes thumbnail copies of the same view', () => {
    const base='https://cdn.shopify.com/s/files/1/0293/9277/files/dress-front.jpg?v=123';
    const back='https://cdn.shopify.com/s/files/1/0293/9277/files/dress-back.jpg?v=124';
    expect(getProductImages({image:base+'&width=461&height=691&crop=center',enrichedData:{images:[base+'&width=100&height=150&crop=center',back+'&width=100&height=150&crop=center']}}))
      .toEqual([base+'&width=1600',back+'&width=1600']);
  });
  it('uses the verified Nike product-page rendition and Balmain source asset', () => {
    expect(getProductImages({image:'https://static.nike.com/a/images/t_default/asset/photo.png'})).toEqual(['https://static.nike.com/a/images/t_PDP_1728_v1/asset/photo.png']);
    expect(getProductImages({image:'https://us.balmain.com/cdn/shop/files/style_grande.jpg?v=1'})).toEqual(['https://us.balmain.com/cdn/shop/files/style.jpg?v=1']);
  });
  it('leaves unrelated retailer and signed image URLs intact', () => {
    for(const image of ['https://other.example/photo.jpg?width=100&crop=center','https://cdn.shopify.com/s/files/1/photo.jpg?width=100&signature=123'])expect(getProductImages({image})).toEqual([image]);
  });
  it('qualifies known currencies but never guesses what an ambiguous dollar means', () => {
    expect(formatProductPrice('$409.00', 'CAD')).toBe('CA$409.00');
    expect(formatProductPrice('CA$409.00', 'CAD')).toBe('CA$409.00');
    expect(formatProductPrice(62, 'USD')).toBe('US$62.00');
    expect(formatProductPrice('$62.00')).toBe('$62.00');
    expect(formatProductPrice(0, 'USD')).toBe('US$0.00');
    expect(formatProductPrice(undefined)).toBeUndefined();
    expect(formatProductPrice(NaN)).toBeUndefined();
  });
  it('preserves exact retailer links including the selected color and market', () => {
    const url = 'https://www.prettylittlething.us/a-dress.html?colour=cream&ref=test';
    expect(getProductShopAction(url)).toEqual({ url, label: 'Shop' });
  });
  it('does not turn unsafe URLs, private provider lookups or inspiration pages into shopping links', () => {
    for (const url of ['javascript:alert(1)', 'https://name:secret@shop.com/item',
      'https://api.hasdata.com/scrape/google/immersive-product?token=abc',
      'https://pinterest.com/pin/123', 'https://www.google.com/search?q=dress',
      'https://www.google.com/search?ibp=oshop&q=dress', 'not a URL']) {
      expect(getProductShopAction(url)).toBeNull();
    }
    expect(getProductShopAction('https://www.google.com/shopping/product/123')?.label).toBe('View listing');
    const listing = 'https://www.google.com/search?ibp=oshop&q=dress&prds=catalogid%3A123%2CheadlineOfferDocid%3A456';
    expect(getProductShopAction(listing)).toEqual({ url: listing, label: 'View listing' });
  });
  it('only offers details when source information exists beyond the title', () => {
    expect(hasProductDetails({ id: '1', title: 'Dress', description: 'Dress' })).toBe(false);
    expect(hasProductDetails({ id: '1', title: 'Dress', description: 'Satin fabric.' })).toBe(true);
    expect(hasProductDetails({ id: '1', title: 'Dress', enrichedData: { images: [], features: ['Lined'] } })).toBe(true);
  });
  it('uses existing logos with exact punctuation-insensitive brand matching', () => {
    const brands = [{ 'Brand Name': 'H&M', 'Public URL': 'https://logos/hm.png' },
      { 'Brand Name': 'Levis', 'Public URL': 'https://logos/levis.png' }];
    expect(findBrandLogo(brands, 'H and M')).toBe('https://logos/hm.png');
    expect(findBrandLogo(brands, 'Levi’s')).toBe('https://logos/levis.png');
    expect(findBrandLogo(brands, 'H&M Home')).toBeUndefined();
    expect(findBrandLogo(brands, 'Unknown')).toBeUndefined();
  });
});
