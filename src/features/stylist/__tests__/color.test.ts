import { colorFamilyOf, colorValueOf, isNeutralColor } from '../attributes/color';

describe('colorFamilyOf', () => {
  test.each([
    ['burgundy', 'red'],
    ['navy', 'blue'],
    ['ivory', 'white'],
    ['charcoal', 'grey'],
    ['khaki', 'beige'],
    ['nude', 'beige'],
    ['emerald', 'green'],
    ['medium wash', 'blue'],
    ['Light Wash Denim', 'blue'],
    ['gold', 'metallic'],
  ])('%s -> %s', (name, family) => {
    expect(colorFamilyOf(name)).toBe(family);
  });

  test('unknown or missing names give null', () => {
    expect(colorFamilyOf(undefined)).toBeNull();
    expect(colorFamilyOf('')).toBeNull();
    expect(colorFamilyOf('chartreuse sparkle')).toBeNull();
  });
});

describe('isNeutralColor', () => {
  test.each(['navy', 'light wash denim', 'black', 'charcoal', 'camel', 'brown', 'ivory'])('%s is neutral', name => {
    expect(isNeutralColor(name)).toBe(true);
  });
  test.each(['cobalt', 'red', 'pink', 'emerald', 'mustard', undefined])('%s is not neutral', name => {
    expect(isNeutralColor(name)).toBe(false);
  });
  test.each([
    'chocolate',
    'espresso',
    'burgundy',
    'oxblood',
    'wine',
    'camel',
    'cream',
    'taupe',
    'olive',
    'olive green',
    'leopard',
    'leopard print',
    'animal print',
  ])('trend colour %s is treated as a neutral', name => {
    expect(isNeutralColor(name)).toBe(true);
  });
});

describe('colorValueOf', () => {
  test.each([
    ['ivory', 'light'],
    ['pastel pink', 'light'],
    ['charcoal', 'dark'],
    ['navy', 'dark'],
    ['olive', 'mid'],
    [undefined, 'mid'],
  ])('%s -> %s', (name, value) => {
    expect(colorValueOf(name)).toBe(value);
  });
});
