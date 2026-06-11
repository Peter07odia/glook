import { inferCategory } from '../categoryInference';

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
});
