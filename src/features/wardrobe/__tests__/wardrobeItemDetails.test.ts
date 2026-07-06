import {
  isWardrobeDetailsDirty,
  normalizeWardrobeDetails,
} from '../wardrobeItemDetails';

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

