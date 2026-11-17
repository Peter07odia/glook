import { garmentKindsFromText, garmentKindsOf, isGarmentKind } from '../garmentKind';

describe('garmentKindsOf', () => {
  it('reads a jumpsuit from the name or the shop category', () => {
    expect(garmentKindsOf({ name: "Clothing : Jumpsuits : 'Mylene' Black Corset Jumpsuit" }, 'dresses')).toEqual(['jumpsuit']);
    expect(garmentKindsOf({ name: 'Right Next To You Sweater', style_attributes: { catalog: { category: 'jumpsuits' } } }, 'dresses'))
      .toEqual(['jumpsuit']);
  });

  it('a romper sold under jumpsuits is both', () => {
    expect(garmentKindsOf(
      { name: 'Cabin Bound Fringe Sweater Romper', style_attributes: { catalog: { category: 'jumpsuits' } } },
      'dresses',
    ).sort()).toEqual(['jumpsuit', 'romper']);
  });

  it('only names kinds of the resolved category ("Blazer Dress" is a dress, "Shirt Dress" too)', () => {
    expect(garmentKindsOf({ name: 'Blazer Dress' }, 'dresses')).toEqual(['dress']);
    expect(garmentKindsOf({ name: 'Draped Shirt Dress' }, 'dresses')).toEqual(['dress']);
  });

  it('ignores the photo analysis when the name already says what it is', () => {
    // Live item: jeans photographed with a top; the photo analysis said "bandage top".
    const jeans = {
      name: 'San Diego Sculpting Stretch Flare Jeans',
      style_attributes: { catalog: { category: 'jeans' }, categorization: { detectedSubCategory: 'bandage top' } },
    };
    expect(garmentKindsOf(jeans, 'bottoms')).toEqual(['jeans']);
  });

  it('falls back to the photo analysis when name and shop category name nothing', () => {
    const item = { name: 'Cotton crochet and suede', style_attributes: { categorization: { detectedSubCategory: 'knit bomber jacket' } } };
    expect(garmentKindsOf(item, 'outerwear')).toEqual(['jacket']);
  });

  it('a shoe can be several kinds', () => {
    expect(garmentKindsOf({ name: 'Strappy heeled sandals' }, 'footwear').sort()).toEqual(['heels', 'sandals']);
    expect(garmentKindsOf({ name: 'Stiletto Mule' }, 'footwear').sort()).toEqual(['heels', 'mules']);
    expect(garmentKindsOf({ name: 'Nappa leather boots with buckle' }, 'footwear')).toEqual(['boots']);
  });

  it('a t-shirt is not a blouse, and a sweatshirt is a sweater', () => {
    expect(garmentKindsFromText('Boxy T-Shirt', 'tops')).toEqual(['tshirt']);
    expect(garmentKindsFromText('Cropped Sweatshirt', 'tops')).toEqual(['sweater']);
    expect(garmentKindsFromText('Silk pussy-bow blouse', 'tops')).toEqual(['blouse']);
    expect(garmentKindsFromText('Oversized Hooded Sweatshirt', 'tops').sort()).toEqual(['hoodie', 'sweater']);
  });

  it('outfit sets and unknown names have no kind', () => {
    expect(garmentKindsOf({ name: 'Just Vibes Strapless Pant Set' }, 'outfit_set')).toEqual([]);
    expect(garmentKindsOf({ name: 'Clothing: Jackets:' }, 'tops')).toEqual([]);
  });

  it('isGarmentKind', () => {
    expect(isGarmentKind('jumpsuit')).toBe(true);
    expect(isGarmentKind('bag')).toBe(false);
  });
});
