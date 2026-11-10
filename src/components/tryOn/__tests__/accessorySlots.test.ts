import {
  MAX_ACCESSORIES,
  addAccessoryToList,
  getAccessoryLabel,
  getAccessoryType,
  hasRemovedCommittedAccessory,
  isAccessoryLimitReached,
  isAccessoryOnCanvas,
  removeAccessoryFromList,
} from '../accessorySlots';

const key = (item: any) => String(item?.id ?? '');
const item = (id: string, name: string) => ({ id, name });

describe('getAccessoryType', () => {
  it.each([
    ['Vince Women\'s Ava Clutch Bag', 'bag'],
    ['Louis Vuitton Bags', 'bag'],
    ['Quilted Chain Shoulder Bag', 'bag'],
    ['Leather Belt Bag', 'bag'],
    ['Sunglasses Women\'s Valentino VG0042SK', 'glasses'],
    ['Gafas de Sol Cuadradas Shades On', 'glasses'],
    ['Gold Cuban Chain', 'necklace'],
    ['Pearl Choker Necklace', 'necklace'],
    ['Gold Hoop Earrings', 'earrings'],
    ['Tennis Bracelet', 'bracelet'],
    ['Seiko Chronograph Watch', 'watch'],
    ['Diamond Ring', 'ring'],
    ['Wool Fedora Hat', 'hat'],
    ['Baseball Cap', 'hat'],
    ['Leather Waist Belt', 'belt'],
    ['Silk Scarf', 'scarf'],
  ])('reads %s as %s', (name, expected) => {
    expect(getAccessoryType({ name })).toBe(expected);
  });

  it('does not mistake words that only contain a type', () => {
    expect(getAccessoryType({ name: 'That Sparkle Piece' })).toBe('other');
    expect(getAccessoryType({ name: 'Capri Charm' })).toBe('other');
    expect(getAccessoryType({ name: 'Red unknown' })).toBe('other');
  });

  it('falls back to the saved analysis when the name has no type', () => {
    expect(getAccessoryType({ name: 'Fashion Item', analysisSubCategory: 'Earrings' })).toBe('earrings');
  });

  it('prefers the name over a broad saved category', () => {
    expect(getAccessoryType({ name: 'Square Sunglasses', supabaseCategoryName: 'Bags' })).toBe('glasses');
  });
});

describe('addAccessoryToList', () => {
  const bag = item('bag-1', 'Zara Clutch');
  const glasses = item('glasses-1', 'Valentino Sunglasses');

  it('keeps accessories of different types', () => {
    expect(addAccessoryToList([bag], glasses, key)).toEqual([bag, glasses]);
  });

  it('replaces an accessory of the same type', () => {
    const newBag = item('bag-2', 'Vince Tote');
    expect(addAccessoryToList([bag, glasses], newBag, key)).toEqual([glasses, newBag]);
  });

  it('does not duplicate the same item', () => {
    expect(addAccessoryToList([bag], bag, key)).toEqual([bag]);
  });

  it('adds an unknown type instead of replacing another unknown type', () => {
    const first = item('x-1', 'Red unknown');
    const second = item('x-2', 'Blue unknown');
    expect(addAccessoryToList([first], second, key)).toEqual([first, second]);
  });
});

describe('isAccessoryLimitReached', () => {
  const full = [item('1', 'Clutch'), item('2', 'Sunglasses'), item('3', 'Gold Chain')];

  it('allows three accessories', () => {
    expect(MAX_ACCESSORIES).toBe(3);
  });

  it('blocks a new type once the list is full', () => {
    expect(isAccessoryLimitReached(full, item('4', 'Silk Scarf'), key)).toBe(true);
  });

  it('allows swapping a type when the list is full', () => {
    expect(isAccessoryLimitReached(full, item('5', 'Tote Bag'), key)).toBe(false);
  });

  it('allows re-selecting an item already in the list', () => {
    expect(isAccessoryLimitReached(full, full[0], key)).toBe(false);
  });
});

describe('removing and comparing accessories', () => {
  const bag = item('bag-1', 'Clutch');
  const glasses = item('glasses-1', 'Sunglasses');

  it('removes only the selected accessory', () => {
    expect(removeAccessoryFromList([bag, glasses], bag, key)).toEqual([glasses]);
  });

  it('knows which accessories are already on the canvas', () => {
    expect(isAccessoryOnCanvas([bag], bag, key)).toBe(true);
    expect(isAccessoryOnCanvas([bag], glasses, key)).toBe(false);
  });

  it('detects a canvas accessory that was removed or swapped', () => {
    expect(hasRemovedCommittedAccessory([bag, glasses], [glasses], key)).toBe(true);
    expect(hasRemovedCommittedAccessory([bag], [bag, glasses], key)).toBe(false);
    expect(hasRemovedCommittedAccessory([], [glasses], key)).toBe(false);
  });

  it('labels accessories by their type', () => {
    expect(getAccessoryLabel(glasses)).toBe('Glasses');
    expect(getAccessoryLabel(item('x', 'Red unknown'))).toBe('Accessory');
  });
});
