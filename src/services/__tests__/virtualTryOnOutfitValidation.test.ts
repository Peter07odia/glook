const { virtualTryOnService } = require('../virtualTryOnService');

describe('virtualTryOnService outfit validation', () => {
  const validateOutfitCombination = (items: any[]) =>
    (virtualTryOnService as any).validateOutfitCombination(items);

  const item = (categoryType: string | undefined, category: string, name: string) => ({
    id: `${category}-${name}`,
    image: 'https://example.com/item.png',
    name,
    category,
    ...(categoryType ? { categoryType } : {}),
  });

  it('allows a coordinated set with supplemental shoes', () => {
    expect(validateOutfitCombination([
      item('outfit_set', 'outfit_set', 'Matching skirt set'),
      item('shoes', 'shoes', 'Neutral heels'),
    ])).toEqual({ valid: true });
  });

  it('allows inferred shoe categories with a coordinated set', () => {
    expect(validateOutfitCombination([
      item('outfit_set', 'outfit_set', 'Matching skirt set'),
      item(undefined, 'heels', 'Neutral heels'),
    ])).toEqual({ valid: true });
  });

  it('allows a coat layered over a coordinated set', () => {
    expect(validateOutfitCombination([
      item('outfit_set', 'outfit_set', 'Brown top and leggings set'),
      item('outerwear', 'outerwear', 'Black longline coat'),
      item('shoes', 'shoes', 'White sneakers'),
    ])).toEqual({ valid: true });
  });

  it('still blocks coordinated sets with conflicting garments', () => {
    expect(validateOutfitCombination([
      item('outfit_set', 'outfit_set', 'Matching skirt set'),
      item('tops', 'tops', 'Extra blouse'),
    ])).toMatchObject({
      valid: false,
    });
  });
});
