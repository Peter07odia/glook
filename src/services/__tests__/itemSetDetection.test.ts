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
    'Knit skirt set',
    'Fashion Nova Monia Mini Dress Set in Blue',
    'Conjunto de Pantalón Heidy Pinstripe Vest',
    'Conjunto de Pantalón Janice Blazer and',
  ])('classifies "%s" as an outfit set', (name) => {
    expect(detectOutfitSetFromText({ name }).isSet).toBe(true);
  });

  it('does not classify single scrub pants as an outfit set', () => {
    expect(detectOutfitSetFromText({ name: 'Butter-Soft Scrub Pants' }).isSet).toBe(false);
  });

  it.each([
    { name: 'Diamond Cross Pendant Necklace', category: 'accessories', description: 'A cross pendant set with six clear stones.' },
    { name: 'Heeled Sandal', category: 'shoes', description: 'A brown sandal set on a high stiletto heel.' },
    { name: 'Denim Jacket', category: 'outerwear', description: 'A jacket set against a white background.' },
    { name: 'Set The Scene Mini Dress', category: 'dress' },
    { name: 'Two Piece Gold Necklace Set', category: 'accessories' },
    { name: 'Two Piece Gold Necklace Set' },
    { name: 'Two Piece Jewelry Set' },
    { name: 'Two Piece Clutch Set' },
    { name: 'Silk Dress', description: 'Styled over a matching set.' },
    { name: 'Matching Set of Sunglasses' },
    { name: 'Blue Jeans', description: 'Styled with a matching set of necklaces.' },
    { name: 'Black Blazer', description: 'Worn over a matching set.' },
    { name: 'Single Shirt', description: 'The model wears a two-piece outfit.' },
  ])('does not mistake non-outfit set wording for a clothing set: $name', (input) => {
    expect(detectOutfitSetFromText(input).isSet).toBe(false);
  });

  it('recognizes a genuine set from the image analysis when the upload has a placeholder name', () => {
    expect(detectOutfitSetFromText({
      name: 'Fashion Item', category: 'loungewear', subCategory: 'tracksuit set',
      description: 'A pink hoodie and matching wide-leg sweatpants.',
    }).isSet).toBe(true);
  });
});
