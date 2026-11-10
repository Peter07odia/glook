import {
  isWardrobeDetailsDirty,
  mergeBrandNames,
  normalizeWardrobeDetails,
  suggestBrands,
} from '../wardrobeItemDetails';

describe('wardrobe item category editing', () => {
  it('keeps a valid category and drops an unknown one', () => {
    expect(normalizeWardrobeDetails({ title: 'Gown', brand: null, category: 'dresses' }))
      .toEqual({ title: 'Gown', brand: null, category: 'dresses' });
    expect(normalizeWardrobeDetails({ title: 'Gown', brand: null, category: 'capes' as any }))
      .toEqual({ title: 'Gown', brand: null });
  });

  it('marks the form dirty when only the category changes', () => {
    const original = { title: 'Gown', brand: null, category: null };
    expect(isWardrobeDetailsDirty(original, { ...original, category: 'dresses' })).toBe(true);
    expect(isWardrobeDetailsDirty({ ...original, category: 'dresses' }, { ...original, category: 'dresses' })).toBe(false);
  });
});

describe('brand suggestions', () => {
  const brands = ['Gucci', 'Guess', 'Levis', 'Calvin Klein', 'Saint Laurent', 'Zara', 'Prada'];

  it('suggests brands that start with what was typed', () => {
    expect(suggestBrands('gu', brands)).toEqual(['Gucci', 'Guess']);
  });

  it('matches the start of a later word and ignores punctuation, case, and accents', () => {
    expect(suggestBrands('klein', brands)).toEqual(['Calvin Klein']);
    expect(suggestBrands("LEVI'S", ['Levi\'s Strauss', 'Levis'])).toEqual([]);
    expect(suggestBrands('lev', ['Lévis'])).toEqual(['Lévis']);
  });

  it('only matches inside a name after three letters', () => {
    expect(suggestBrands('au', brands)).toEqual([]);
    expect(suggestBrands('aure', brands)).toEqual(['Saint Laurent']);
  });

  it('shows starts-with matches first and caps the list', () => {
    const many = ['Ann Taylor', 'Banana', 'Anine Bing', 'Anthropologie', 'Anna Sui', 'Ancien', 'Andor', 'Anya'];
    const result = suggestBrands('an', many);
    expect(result).toHaveLength(6);
    expect(result).not.toContain('Banana');
  });

  it('hides suggestions when the field is empty or the brand is already typed exactly', () => {
    expect(suggestBrands('  ', brands)).toEqual([]);
    expect(suggestBrands('zara', brands)).toEqual([]);
  });

  it('merges catalog and wardrobe brands without duplicates or the Unknown Brand label', () => {
    expect(mergeBrandNames(['Zara', "Levi's", null], ['ZARA', 'Levis', 'Unknown Brand', 'Mango']))
      .toEqual(["Levi's", 'Mango', 'Zara']);
  });
});

describe('wardrobe item detail editing', () => {
  it('normalizes whitespace and an empty brand', () => {
    expect(normalizeWardrobeDetails({
      title: '  Red Ruched Maxi Dress  ',
      brand: '   ',
    })).toEqual({ title: 'Red Ruched Maxi Dress', brand: null });
  });

  it('rejects missing and overlong values', () => {
    expect(() => normalizeWardrobeDetails({ title: '   ', brand: null }))
      .toThrow('Product name is required');
    expect(() => normalizeWardrobeDetails({ title: 'x'.repeat(81), brand: null }))
      .toThrow('80 characters or fewer');
    expect(() => normalizeWardrobeDetails({ title: 'Dress', brand: 'x'.repeat(61) }))
      .toThrow('60 characters or fewer');
  });

  it('compares normalized values when deciding whether the form is dirty', () => {
    const original = { title: 'Red Dress', brand: null };

    expect(isWardrobeDetailsDirty(original, { title: ' Red Dress ', brand: '' })).toBe(false);
    expect(isWardrobeDetailsDirty(original, { title: 'Red Maxi Dress', brand: '' })).toBe(true);
  });
});


describe('wardrobe colour, season, and occasion tags', () => {
  const {
    areWardrobeAttributesEqual,
    normalizeWardrobeAttributes,
    toggleWardrobeAttribute,
  } = require('../wardrobeItemDetails');

  it('keeps only known tags in picker order without duplicates', () => {
    expect(normalizeWardrobeAttributes({
      colors: ['Green', 'black', 'green', 'teal'],
      seasons: ['winter', 'all-season', 'spring'],
      occasions: 'formal',
    })).toEqual({ colors: ['black', 'green'], seasons: ['spring', 'winter'], occasions: [] });
  });

  it('turns a tag on and off', () => {
    const on = toggleWardrobeAttribute(undefined, 'occasions', 'formal');
    expect(on.occasions).toEqual(['formal']);
    expect(toggleWardrobeAttribute(on, 'occasions', 'formal').occasions).toEqual([]);
  });

  it('treats the same tags in any order as unchanged', () => {
    expect(areWardrobeAttributesEqual(
      { colors: ['green', 'black'], seasons: [], occasions: [] },
      { colors: ['black', 'green'], seasons: [], occasions: [] },
    )).toBe(true);
  });

  it('marks the form dirty when only a tag changes and keeps tags when saving', () => {
    const original = { title: 'Gown', brand: null, attributes: { colors: [], seasons: [], occasions: [] } };
    const draft = { ...original, attributes: { colors: ['green'], seasons: [], occasions: ['formal'] } };
    expect(isWardrobeDetailsDirty(original, draft)).toBe(true);
    expect(normalizeWardrobeDetails(draft).attributes)
      .toEqual({ colors: ['green'], seasons: [], occasions: ['formal'] });
  });
});
