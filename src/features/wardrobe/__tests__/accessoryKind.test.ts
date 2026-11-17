import { accessoryKindFromText, accessoryKindOf, ACCESSORY_KINDS } from '../accessoryKind';

describe('accessoryKindFromText', () => {
  it.each([
    ['shoulder bag', 'bag'],
    ['Maria Faux Suede Shoulder Bag', 'bag'],
    ['chain strap crossbody', 'bag'],
    ['Bedford Sunglasses', 'sunglasses'],
    ['cat-eye shades', 'sunglasses'],
    ['gold pendant necklace', 'necklace'],
    ['hoop earrings', 'earrings'],
    ['stacked bangles', 'bracelet'],
    ['signet ring', 'ring'],
    ['leather strap watch', 'watch'],
    ['basic square buckle belt', 'belt'],
    ['wool beret', 'hat'],
    ['silk scarf', 'scarf'],
    ['claw hair clip', 'hair'],
  ])('%s -> %s', (text, kind) => {
    expect(accessoryKindFromText(text)).toBe(kind);
  });

  it('does not read "earring" as a ring, or a bag with studs as earrings', () => {
    expect(accessoryKindFromText('drop earring')).toBe('earrings');
    expect(accessoryKindFromText('mini bag with gold studs')).toBe('bag');
  });

  it('is null for text that names no accessory', () => {
    expect(accessoryKindFromText('Embellished stuff')).toBeNull();
  });
});

describe('accessoryKindOf', () => {
  it('reads the photo analysis type before the name', () => {
    const item = {
      name: 'Club Royale',
      style_attributes: { categorization: { detectedSubCategory: 'sunglasses' } },
    } as any;
    expect(accessoryKindOf(item)).toBe('sunglasses');
  });

  it('falls back to the name', () => {
    expect(accessoryKindOf({ name: 'Aventure mini nappa leather bag' } as any)).toBe('bag');
  });
});

it('every kind has a label and a search noun', () => {
  for (const k of ACCESSORY_KINDS) {
    expect(k.label).toBeTruthy();
    expect(k.noun).toBeTruthy();
  }
});
