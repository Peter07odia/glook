import { detectOutfitSetFromText } from '../itemSetDetection';

describe('detectOutfitSetFromText', () => {
  it.each([
    'Monarch Cargo Pants Premium Scrub Set',
    'Fashion Nova Pick Me Plisse Pant Set',
    'two piece linen outfit',
    '2 piece lounge outfit',
    'scrub set',
    'co-ord short set',
    'up and down white ribbed outfit',
    'top and bottom summer outfit',
    'shirt and pants',
    'matching set',
  ])('classifies "%s" as an outfit set', (name) => {
    expect(detectOutfitSetFromText({ name }).isSet).toBe(true);
  });

  it('does not classify single scrub pants as an outfit set', () => {
    expect(detectOutfitSetFromText({ name: 'Butter-Soft Scrub Pants' }).isSet).toBe(false);
  });
});
