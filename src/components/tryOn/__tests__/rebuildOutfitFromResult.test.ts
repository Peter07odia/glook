import { rebuildOutfitFromClothingData, EMPTY_OUTFIT } from '../rebuildOutfitFromResult';

describe('rebuildOutfitFromClothingData', () => {
  it('returns an empty outfit when there is no clothing data', () => {
    expect(rebuildOutfitFromClothingData(null)).toEqual(EMPTY_OUTFIT);
    expect(rebuildOutfitFromClothingData({})).toEqual(EMPTY_OUTFIT);
    expect(rebuildOutfitFromClothingData({ items: [] })).toEqual(EMPTY_OUTFIT);
  });

  it('maps a single dress into the dress slot', () => {
    const outfit = rebuildOutfitFromClothingData({
      items: [{ name: 'Lace Midi Dress', category: 'dress', imageUrl: 'https://i/d.png' }],
    });
    expect(outfit.dress).toMatchObject({ name: 'Lace Midi Dress', category: 'dress' });
    expect(outfit.tops).toBeNull();
    expect(outfit.bottoms).toBeNull();
  });

  it('maps top + bottom + shoes into their slots (normalizing singular categories)', () => {
    const outfit = rebuildOutfitFromClothingData({
      items: [
        { name: 'Rib Tank', category: 'top', imageUrl: 'https://i/t.png' },
        { name: 'Flare Jeans', category: 'bottom', imageUrl: 'https://i/b.png' },
        { name: 'Slingbacks', category: 'shoes', imageUrl: 'https://i/s.png' },
      ],
    });
    expect(outfit.tops).toMatchObject({ name: 'Rib Tank' });
    expect(outfit.bottoms).toMatchObject({ name: 'Flare Jeans' });
    expect(outfit.shoes).toMatchObject({ name: 'Slingbacks' });
    expect(outfit.dress).toBeNull();
  });

  it('carries imageUrl onto the staged item as image', () => {
    const outfit = rebuildOutfitFromClothingData({
      items: [{ name: 'Rib Tank', category: 'top', imageUrl: 'https://i/t.png' }],
    });
    expect(outfit.tops.image).toBe('https://i/t.png');
  });
});
