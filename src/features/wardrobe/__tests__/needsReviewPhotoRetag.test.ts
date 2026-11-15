import { needsStylistReview } from '../needsReview';

const sneaker = (stylist: Record<string, unknown>) => ({
  id: 'nb',
  name: 'New Balance',
  category_override: 'footwear',
  gender_target: 'unknown',
  style_attributes: { categorization: { stylist } },
}) as never;

describe('needsStylistReview after a photo re-tag', () => {
  it('flags a low-confidence item whose name gives no gender', () => {
    expect(needsStylistReview(sneaker({ formality: 1, confidence: 0.5, stylistVersion: 4 }))).toBe(true);
  });

  it('clears once the photo gives a confident read and who it is for', () => {
    expect(needsStylistReview(sneaker({ formality: 1, confidence: 0.9, gender: 'unisex', stylistVersion: 5 }))).toBe(false);
  });
});
