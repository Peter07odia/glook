import { normalizeModelStylist, resolveStylistAttributes, toStylistItem } from '../attributes/resolve';
import { getFixtureWardrobe } from '../__evals__/fixtures/wardrobes';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const base = {
  id: 'i1',
  membership_id: 'm1',
  is_favorite: false,
  name: 'White Cotton Tee',
  image_url: '',
  source_type: 'user_upload',
  category_type: 'tops',
  style_attributes: {
    categorization: { colors: { primary: 'white' }, stylist: { formality: 2, warmth: 2, confidence: 0.9 } },
  },
} as SavedWardrobeItem;

describe('normalizeModelStylist', () => {
  test('keeps only in-range values', () => {
    expect(normalizeModelStylist({ formality: 7, coverage: 'huge', activity: 'swim' })).toEqual({ activity: 'swim' });
    expect(
      normalizeModelStylist({
        formality: 4,
        warmth: 1,
        colorValue: 'dark',
        patternScale: 'bold',
        statement: true,
        coverage: 'low',
        activity: 'everyday',
        confidence: 0.4,
      }),
    ).toEqual({
      formality: 4,
      warmth: 1,
      colorValue: 'dark',
      patternScale: 'bold',
      statement: true,
      coverage: 'low',
      activity: 'everyday',
      confidence: 0.4,
    });
  });

  test('drops non-integers, strings and out-of-range confidence', () => {
    expect(normalizeModelStylist({ formality: 2.5, warmth: 'hot', statement: 'yes', confidence: 3 })).toEqual({});
  });

  test.each([null, undefined, 'x', 3, []])('non-object input %p gives {}', raw => {
    expect(normalizeModelStylist(raw)).toEqual({});
  });
});

describe('resolveStylistAttributes', () => {
  test('model values beat the heuristic', () => {
    expect(resolveStylistAttributes(base)).toMatchObject({ formality: 2, warmth: 2, source: 'model' });
  });

  test('a user override beats the model, field by field', () => {
    expect(resolveStylistAttributes({ ...base, attribute_overrides: { formality: 4 } })).toMatchObject({
      formality: 4,
      warmth: 2,
      source: 'override',
    });
  });

  test('a gender override sets the effective gender', () => {
    expect(resolveStylistAttributes({ ...base, attribute_overrides: { gender: 'male' } }).effectiveGender).toBe('male');
  });

  test('a colour override sets the colour family', () => {
    const r = resolveStylistAttributes({ ...base, attribute_overrides: { colors: ['navy'] } });
    expect(r).toMatchObject({ colorFamily: 'blue', isNeutral: true, colorValue: 'dark', source: 'override' });
  });

  test('garbage from the model falls through to the heuristic', () => {
    const bad = {
      ...base,
      style_attributes: { categorization: { colors: { primary: 'white' }, stylist: { formality: 7, warmth: 'hot' } } },
    } as SavedWardrobeItem;
    expect(resolveStylistAttributes(bad)).toMatchObject({ source: 'heuristic' });
  });

  test('out-of-range overrides are ignored', () => {
    expect(resolveStylistAttributes({ ...base, attribute_overrides: { formality: 9 } as never })).toMatchObject({
      formality: 2,
      source: 'model',
    });
  });
});

describe('formality range', () => {
  const versatile = {
    ...base,
    name: 'Black Jeans',
    category_type: 'bottoms',
    style_attributes: { categorization: { occasions: ['casual', 'date', 'party', 'evening'] } },
  } as SavedWardrobeItem;
  const withModel = (stylist: Record<string, unknown>) =>
    ({
      ...versatile,
      style_attributes: { categorization: { ...versatile.style_attributes!.categorization, stylist } },
    }) as SavedWardrobeItem;
  const range = (item: SavedWardrobeItem) => {
    const a = resolveStylistAttributes(item);
    return [a.formality, a.formalityMax];
  };

  test('normalizeModelStylist keeps formalityMax only as an integer level at or above formality', () => {
    expect(normalizeModelStylist({ formality: 2, formalityMax: 4 })).toEqual({ formality: 2, formalityMax: 4 });
    expect(normalizeModelStylist({ formality: 3, formalityMax: 2 })).toEqual({ formality: 3 });
    expect(normalizeModelStylist({ formality: 2, formalityMax: 4.5 })).toEqual({ formality: 2 });
    expect(normalizeModelStylist({ formality: 2, formalityMax: 6 })).toEqual({ formality: 2 });
    expect(normalizeModelStylist({ formalityMax: 4 })).toEqual({});
  });

  test('the heuristic range survives when nothing overrides formality', () => {
    expect(range(versatile)).toEqual([2, 5]);
  });

  test('a model formality sets both ends unless the model gives formalityMax', () => {
    expect(range(withModel({ formality: 3 }))).toEqual([3, 3]);
    expect(range(withModel({ formality: 2, formalityMax: 4 }))).toEqual([2, 4]);
  });

  test('a user formality override sets both ends', () => {
    expect(range({ ...withModel({ formality: 2, formalityMax: 4 }), attribute_overrides: { formality: 3 } })).toEqual([3, 3]);
    expect(range({ ...versatile, attribute_overrides: { formality: 4 } })).toEqual([4, 4]);
  });
});

describe('toStylistItem', () => {
  test('null when the category cannot be resolved', () => {
    expect(toStylistItem({ ...base, id: 'z', name: 'Mystery', category_type: undefined })).toBeNull();
  });

  test('builds an item with resolved attributes', () => {
    const w = getFixtureWardrobe('male-full');
    const suit = w.items.find(i => i.category_type === 'outfit_set')!;
    expect(toStylistItem(suit)).toMatchObject({ id: suit.id, name: suit.name, category: 'outfit_set' });
  });
});

describe('style fields', () => {
  const style = {
    silhouette: 'relaxed',
    length: 'cropped',
    texture: 'knit',
    visualWeight: 'heavy',
    metal: 'gold',
    role: 'statement',
  };

  test('normalizeModelStylist keeps the exact style values', () => {
    expect(normalizeModelStylist(style)).toEqual(style);
  });

  test('normalizeModelStylist drops garbage style values', () => {
    expect(
      normalizeModelStylist({
        silhouette: 'baggy',
        length: 'Long',
        texture: 'velvet',
        visualWeight: 3,
        metal: 'rose gold',
        role: ['base'],
      }),
    ).toEqual({});
  });

  test('model style values beat the heuristic', () => {
    const item = {
      ...base,
      style_attributes: { categorization: { colors: { primary: 'white' }, stylist: { texture: 'silk_satin', silhouette: 'fitted' } } },
    } as SavedWardrobeItem;
    expect(resolveStylistAttributes(item)).toMatchObject({ texture: 'silk_satin', silhouette: 'fitted', length: 'regular', source: 'model' });
  });

  test('without a model role, the role follows the resolved statement', () => {
    const item = {
      ...base,
      style_attributes: { categorization: { colors: { primary: 'white' }, stylist: { statement: true } } },
    } as SavedWardrobeItem;
    expect(resolveStylistAttributes(item).role).toBe('statement');
  });

  test('garbage style values fall through to the heuristic', () => {
    const item = {
      ...base,
      style_attributes: { categorization: { colors: { primary: 'white' }, stylist: { texture: 'velvet' } } },
    } as SavedWardrobeItem;
    expect(resolveStylistAttributes(item)).toMatchObject({ texture: 'cotton', source: 'heuristic' });
  });
});
