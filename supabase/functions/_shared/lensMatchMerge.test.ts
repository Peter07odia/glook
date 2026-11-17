import { mergeLensMatches } from './lensMatchMerge';

describe('mergeLensMatches', () => {
  const visual = [
    { link: 'https://pinterest.com/pin/1', title: 'Exact dress' },
    { link: 'https://naborhi.com/dress', title: 'Brand page' },
  ];
  const products = [
    { link: 'https://naborhi.com/dress', title: 'Brand page (shop)', price: { value: '$120' } },
    { link: 'https://shop.example/similar', title: 'Similar dress' },
  ];

  it('leads with visual matches, then products', () => {
    const merged = mergeLensMatches(visual, products);
    expect(merged.map((m) => m.link)).toEqual([
      'https://pinterest.com/pin/1',
      'https://naborhi.com/dress',
      'https://shop.example/similar',
    ]);
  });

  it('dedupes by link with the visual occurrence winning', () => {
    const merged = mergeLensMatches(visual, products);
    const dupe = merged.find((m) => m.link === 'https://naborhi.com/dress');
    expect(dupe?.title).toBe('Brand page');
  });

  it('degrades to the surviving side when one call failed (empty list)', () => {
    expect(mergeLensMatches([], products)).toEqual(products);
    expect(mergeLensMatches(visual, [])).toEqual(visual);
    expect(mergeLensMatches([], [])).toEqual([]);
  });

  it('keeps link-less entries without letting them dedupe each other', () => {
    const merged = mergeLensMatches([{ title: 'no link a' }, { title: 'no link b' }], []);
    expect(merged).toHaveLength(2);
  });

  it('fills missing shopping money without replacing visual identity or mutating inputs', () => {
    const hit = { link: 'https://shop/item', title: 'Visual identity' };
    const money = { value: 'GBP 125', extracted_value: 125, currency: 'GBP' };
    const merged = mergeLensMatches([hit], [{ link: hit.link, title: 'Shopping title', price: money }]);
    expect(merged[0]).toMatchObject({ title: 'Visual identity', price: money });
    expect(hit).not.toHaveProperty('price');
  });
});
