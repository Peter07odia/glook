import { getVisibleDiscoverTabs, getDiscoverTabLabel, isFootwearProduct } from '../discoverPresentation';
describe('Discover clothing presentation', () => {
  it('has one For You catalog tab and a dedicated Footwear category', () => {
    const tabs = getVisibleDiscoverTabs(['trending', 'for you', 'tops', 'shoes', 'dresses']);
    expect(tabs.map(getDiscoverTabLabel)).toEqual(['for you', 'accessories', 'trending', 'footwear', 'tops', 'dresses']);
  });
  it('excludes shoes by product title or retailer URL', () => {
    for (const item of [
      { title: 'Black sneakers', url: 'https://shop/item' },
      { title: 'Black Cloudnova', url: 'https://shop/item' },
      { title: 'Leather product', url: 'https://shop/women/shoes/123' },
      { title: 'Leather ankle boot', url: 'https://shop/item' },
    ]) expect(isFootwearProduct(item)).toBe(true);
  });
  it('retains boot-cut jeans and avoids filtering on styling descriptions', () => {
    expect(isFootwearProduct({ title: 'Boot-cut jeans', url: 'https://shop/boot-cut-jeans' })).toBe(false);
    expect(isFootwearProduct({ title: 'Satin dress', url: 'https://shop/dress' })).toBe(false);
  });
});
