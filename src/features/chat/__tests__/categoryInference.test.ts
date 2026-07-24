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
