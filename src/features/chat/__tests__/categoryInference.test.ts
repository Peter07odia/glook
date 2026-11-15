import { inferCategory, wardrobeItemCategory } from '../categoryInference';

describe('inferCategory', () => {
  it('classifies common garments', () => {
    expect(inferCategory('White Oxford Shirt')).toBe('tops');
    expect(inferCategory('Dark wash straight jeans')).toBe('bottoms');
    expect(inferCategory('Black Leather Jacket')).toBe('outerwear');
    expect(inferCategory('Emerald wrap dress')).toBe('dresses');
    expect(inferCategory('Black Leather Boots')).toBe('footwear');
    expect(inferCategory('Gold pendant necklace')).toBe('accessories');
  });

  it('prefers one-piece and outerwear over their fabric words', () => {
    expect(inferCategory('Knit shirt dress')).toBe('dresses');
    expect(inferCategory('Chunky knit cardigan')).toBe('outerwear');
  });

  it('returns undefined for unknown items', () => {
    expect(inferCategory('Mystery thing')).toBeUndefined();
  });

  it('classifies singular garment names (product titles often use singular)', () => {
    // The real bug: "Levi's Men's 578 Baggy Fit Jean" showed "Still needs: bottoms"
    expect(inferCategory("Levi's Men's 578 Baggy Fit Jean")).toBe('bottoms');
    expect(inferCategory('Tailored Trouser')).toBe('bottoms');
    expect(inferCategory('Pleated Chino')).toBe('bottoms');
    expect(inferCategory('Ankle Boot')).toBe('footwear');
    expect(inferCategory('Leather Loafer')).toBe('footwear');
    expect(inferCategory('Strappy Sandal')).toBe('footwear');
    expect(inferCategory('Block Heel')).toBe('footwear');
    expect(inferCategory('Running Sneaker')).toBe('footwear');
    expect(inferCategory('Crossbody Bag')).toBe('accessories');
  });
});

describe('wardrobeItemCategory', () => {
  it('trusts a stored category_type', () => {
    expect(wardrobeItemCategory({ category_type: 'bottoms', name: 'Weird jacket name' })).toBe('bottoms');
  });

  it('repairs a wrongly stored outfit_set by inferring a single garment from its name', () => {
    expect(wardrobeItemCategory({ category_type: 'outfit_set', name: 'Blue baggy jeans' })).toBe('bottoms');
  });

  it('keeps a genuine coordinated set as one planner category', () => {
    expect(wardrobeItemCategory({
      category_type: 'outfit_set',
      name: 'Soft hoodie and joggers matching set',
    })).toBe('outfit_set');
    expect(wardrobeItemCategory({
      category_type: 'outfit_set',
      category_override: 'outfit_set',
      name: 'Coordinated look',
    })).toBe('outfit_set');
  });

  it('infers from name when category_type missing', () => {
    expect(wardrobeItemCategory({ name: 'Chain handbag' })).toBe('accessories');
  });
});

describe('wardrobeItemCategory: mis-filed sets', () => {
  // How the vision path stores an item it maps to outfit_set.
  const storedAsSet = (name: string, extra: Record<string, unknown> = {}) => ({
    category_type: 'outfit_set',
    name,
    style_attributes: { extraction: { kind: 'set' }, categorization: { categoryType: 'outfit_set' } },
    ...extra,
  });

  it.each([
    ['Blue Patbo Fitted Embellished Denim Jacket', 'outerwear'],
    ['White Relaxed Synthetic Blend Cropped Zip-up Jacket', 'outerwear'],
    ['Camel Wool Coat', 'outerwear'],
    ['Black Satin Bomber', 'outerwear'],
    ['Quilted Vest', 'outerwear'],
    ['Long Trench', 'outerwear'],
    ['Pleated Midi Skirt', 'bottoms'],
    ['Wide Leg Trousers', 'bottoms'],
    ['Ivory Silk Blouse', 'tops'],
    ['Denim Shorts', 'bottoms'],
    ['Denim Shirt Jacket', 'outerwear'],
  ])('%s stored as outfit_set resolves to %s', (name, category) => {
    expect(wardrobeItemCategory(storedAsSet(name))).toBe(category);
  });

  it.each([
    ['Denim Shirt Dress', 'dresses'],
    ['Blazer Dress', 'dresses'],
    ['Black Satin Gown', 'dresses'],
    ['Wide Leg Jumpsuit', 'dresses'],
    ['Jacket Top', 'tops'],
    ['Knit Vest Top', 'tops'],
    ['Cropped Cardigan Top', 'tops'],
  ])('single-garment %s stored as outfit_set resolves to %s', (name, category) => {
    expect(wardrobeItemCategory(storedAsSet(name))).toBe(category);
  });

  it('reads a single garment from the detected sub-category', () => {
    const item = storedAsSet('Patbo Look 12');
    item.style_attributes.categorization = { categoryType: 'outfit_set', detectedSubCategory: 'denim jacket' } as never;
    expect(wardrobeItemCategory(item)).toBe('outerwear');
  });

  it.each([
    'Strapless Eyelet Top & Wide Leg Pants Set',
    'Conjunto de Pantalón Janice Blazer and',
    'Linen Shirt and Shorts',
    'Knit Co-ord',
    'Two-Piece Suit',
    'Grey Tracksuit',
    'Matching Blazer Look',
    'Plaid Blazer Mini Skirt',
    'Blazer with Shorts',
    'Jacket + Trousers',
    'Top, Skirt',
    'Cropped Top Pants Set',
  ])('%s stays an outfit_set', name => {
    expect(wardrobeItemCategory(storedAsSet(name))).toBe('outfit_set');
  });

  it('keeps a set that the description names, when the name has no garment word', () => {
    expect(wardrobeItemCategory(storedAsSet('Janice Look', {
      ai_analysis: { description: 'A matching set of a cropped top and wide leg pants' },
    }))).toBe('outfit_set');
  });

  it('a two-garment name stays a set even without the extraction flag', () => {
    expect(wardrobeItemCategory({ category_type: 'outfit_set', name: 'Plaid Blazer Mini Skirt' })).toBe('outfit_set');
    expect(wardrobeItemCategory({ category_type: 'outfit_set', name: 'Blazer with Shorts' })).toBe('outfit_set');
  });

  it('a user category override always wins', () => {
    expect(wardrobeItemCategory(storedAsSet('Denim Jacket', { category_override: 'outfit_set' }))).toBe('outfit_set');
    expect(wardrobeItemCategory(storedAsSet('Two-Piece Suit', { category_override: 'outerwear' }))).toBe('outerwear');
    expect(wardrobeItemCategory({ category_type: 'tops', category_override: 'outerwear', name: 'Shacket' })).toBe('outerwear');
  });
});

describe('wardrobeItemCategory: category read from the photo', () => {
  const withPhoto = (photoCategory: unknown, extra: Record<string, unknown> = {}) => ({
    category_type: 'bottoms',
    name: 'Plaid Button Up Shirt',
    style_attributes: { categorization: { stylist: { photoCategory, stylistVersion: 4 } } },
    ...extra,
  });

  it('the photo category beats the stored category and the name', () => {
    expect(wardrobeItemCategory(withPhoto('outfit_set'))).toBe('outfit_set');
  });

  it("the user's override still wins", () => {
    expect(wardrobeItemCategory(withPhoto('outfit_set', { category_override: 'tops' }))).toBe('tops');
  });

  it('an unknown photo category is ignored', () => {
    expect(wardrobeItemCategory(withPhoto('hat'))).toBe('bottoms');
    expect(wardrobeItemCategory(withPhoto(undefined))).toBe('bottoms');
  });
});
