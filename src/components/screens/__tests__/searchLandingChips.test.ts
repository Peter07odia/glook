import { buildSearchLandingChips, uniqueRecentSearches } from '../searchLandingChips';

const product = (overrides: Record<string, any>) => ({
  id: overrides.id ?? overrides.title,
  title: overrides.title,
  url: `https://shop.example/${overrides.id ?? overrides.title}`,
  image: overrides.image ?? `https://img.example/${overrides.id ?? overrides.title}.jpg`,
  catalog: {
    adult: true,
    department: overrides.department ?? 'women',
    country: 'US',
    currency: 'USD',
    kind: overrides.kind ?? 'clothing',
    footwearType: overrides.footwearType,
    trendSignals: overrides.trendSignals ?? [],
    collectedAt: '2026-11-01',
    retailer: 'example',
    descriptionSource: 'retailer',
  },
}) as any;

describe('buildSearchLandingChips', () => {
  it('shows department-specific chips only for the shopper department', () => {
    const women = buildSearchLandingChips([], 'female').map(chip => chip.label);
    const men = buildSearchLandingChips([], 'male').map(chip => chip.label);
    const unknown = buildSearchLandingChips([], null).map(chip => chip.label);
    expect(women).toContain('Dresses');
    expect(women).not.toContain('Shirts');
    expect(men).toContain('Shirts');
    expect(men).not.toContain('Dresses');
    expect(unknown).toEqual(expect.arrayContaining(['Dresses', 'Shirts']));
  });

  it('uses the strongest-trending matching product photo for each chip', () => {
    const chips = buildSearchLandingChips([
      product({ id: 'plain-jacket', title: 'Wool Jacket' }),
      product({ id: 'hot-jacket', title: 'Cropped Jacket', trendSignals: ['best seller'] }),
      product({ id: 'jeans', title: 'Wide Leg Jeans' }),
    ], 'female');
    expect(chips.find(chip => chip.label === 'Jackets')?.image).toBe('https://img.example/hot-jacket.jpg');
    expect(chips.find(chip => chip.label === 'Jeans')?.image).toBe('https://img.example/jeans.jpg');
    expect(chips.find(chip => chip.label === 'Bags')?.image).toBeUndefined();
  });

  it('prefers a coloured product over an all-white one that vanishes in the light thumb', () => {
    const chips = buildSearchLandingChips([
      product({ id: 'white-sneaker', title: 'Court Sneaker - White', trendSignals: ['best seller', 'trending'] }),
      product({ id: 'black-sneaker', title: 'Runner Sneaker - Black' }),
    ], 'female');
    expect(chips.find(chip => chip.label === 'Sneakers')?.image).toBe('https://img.example/black-sneaker.jpg');
  });

  it('still uses an all-white product when nothing else matches', () => {
    const chips = buildSearchLandingChips([
      product({ id: 'white-sneaker', title: 'Court Sneaker - White' }),
    ], 'female');
    expect(chips.find(chip => chip.label === 'Sneakers')?.image).toBe('https://img.example/white-sneaker.jpg');
  });

  it('ignores products from the other department', () => {
    const chips = buildSearchLandingChips([
      product({ id: 'mens-jeans', title: 'Slim Jeans', department: 'men' }),
    ], 'female');
    expect(chips.find(chip => chip.label === 'Jeans')?.image).toBeUndefined();
  });
});

describe('uniqueRecentSearches', () => {
  it('dedupes case-insensitively and keeps most recent first', () => {
    expect(uniqueRecentSearches(['Black loafers', ' black Loafers ', 'Blue jeans', ''], 5))
      .toEqual(['Black loafers', 'Blue jeans']);
  });

  it('caps the list', () => {
    expect(uniqueRecentSearches(['a', 'b', 'c'], 2)).toEqual(['a', 'b']);
  });
});
