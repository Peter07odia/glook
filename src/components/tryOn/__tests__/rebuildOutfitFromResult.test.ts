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

describe('editing a finished try-on', () => {
  const { hasUncoveredRemoval } = require('../rebuildOutfitFromResult');
  const saved = rebuildOutfitFromClothingData({
    items: [
      { name: 'Flare Jeans', category: 'bottom', imageUrl: 'b.png' },
      { name: 'Ribbed Sweater', category: 'top', imageUrl: 't.png' },
      { name: 'Platform Sandals', category: 'shoes', imageUrl: 's.png' },
      { name: 'Aviator Sunglasses', category: 'bag', accessoryType: 'glasses', imageUrl: 'g.png' },
    ],
  });

  it('keeps the accessories that are on the photo', () => {
    expect(saved.accessories).toEqual([expect.objectContaining({ name: 'Aviator Sunglasses', category: 'accessories', image: 'g.png' })]);
  });

  it('treats swaps as edits of the photo, including across garment types', () => {
    expect(hasUncoveredRemoval(saved, { ...saved, tops: { name: 'Tee' } })).toBe(false);
    expect(hasUncoveredRemoval(saved, { ...saved, tops: null, bottoms: null, dress: { name: 'Midi dress' } })).toBe(false);
    const dressLook = { ...EMPTY_OUTFIT, dress: { name: 'Midi dress' }, shoes: { name: 'Mules' } };
    expect(hasUncoveredRemoval(dressLook, { ...dressLook, dress: null, tops: { name: 'Tee' }, bottoms: { name: 'Jeans' } })).toBe(false);
  });

  it('redraws only when a garment is taken off with nothing in its place', () => {
    expect(hasUncoveredRemoval(saved, { ...saved, shoes: null })).toBe(true);
    const dressLook = { ...EMPTY_OUTFIT, dress: { name: 'Midi dress' } };
    expect(hasUncoveredRemoval(dressLook, { ...dressLook, dress: null, tops: { name: 'Tee' } })).toBe(true);
  });

  it('lets a later top replace an earlier dress from the same session', () => {
    const outfit = rebuildOutfitFromClothingData({ items: [
      { name: 'Midi dress', category: 'dresses' },
      { name: 'Tee', category: 'top' },
      { name: 'Jeans', category: 'bottom' },
    ] });
    expect(outfit.dress).toBeNull();
    expect(outfit.tops).toMatchObject({ name: 'Tee' });
  });
});
