import { normalizeModelStylist, resolveStylistAttributes, STYLIST_VERSION, toStylistItem } from '../attributes/resolve';
import { buildCategorizationStylist, STYLIST_VISION_PROMPT_BLOCK, STYLIST_VISION_SCHEMA } from '../attributes/visionStylist';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const saved = (over: Partial<SavedWardrobeItem> & { stylist?: Record<string, unknown> } = {}): SavedWardrobeItem => {
  const { stylist, ...rest } = over;
  return {
    id: 'i1',
    membership_id: 'm1',
    is_favorite: false,
    name: 'White Marble Print Midi Dress',
    image_url: '',
    source_type: 'user_upload',
    category_type: 'dresses',
    style_attributes: {
      categorization: { colors: { primary: 'white' }, stylist: { formality: 3, warmth: 2, ...(stylist ?? {}) } },
    },
    ...rest,
  } as SavedWardrobeItem;
};

describe('stylist version 3 fields', () => {
  test('STYLIST_VERSION is at least 3', () => {
    expect(STYLIST_VERSION).toBeGreaterThanOrEqual(3);
  });

  test('normalize keeps valid aesthetic, hasLogoPrint, colorFamily, isNeutral and setContents', () => {
    expect(
      normalizeModelStylist({
        aesthetic: 'sporty',
        hasLogoPrint: true,
        colorFamily: 'green',
        isNeutral: false,
        setContents: ['outerwear', 'bottom', 'bottom'],
      }),
    ).toEqual({ aesthetic: 'sporty', hasLogoPrint: true, colorFamily: 'green', isNeutral: false, setContents: ['bottom', 'outerwear'] });
  });

  test('normalize drops garbage values', () => {
    expect(
      normalizeModelStylist({
        aesthetic: 'cottagecore',
        hasLogoPrint: 'yes',
        colorFamily: 'teal',
        isNeutral: 1,
        setContents: ['shoes', 7],
      }),
    ).toEqual({});
    expect(normalizeModelStylist({ setContents: 'top' })).toEqual({});
    expect(normalizeModelStylist({ setContents: ['top', 'hat'] })).toEqual({ setContents: ['top'] });
  });

  test('the model colour beats the name-derived colour', () => {
    const attrs = resolveStylistAttributes(saved({ stylist: { colorFamily: 'blue', isNeutral: false } }));
    expect(attrs.colorFamily).toBe('blue');
    expect(attrs.isNeutral).toBe(false);
    expect(attrs.colorKnown).toBe(true);
  });

  test('a model colour without isNeutral derives neutrality from the family', () => {
    expect(resolveStylistAttributes(saved({ stylist: { colorFamily: 'green' } })).isNeutral).toBe(false);
    expect(resolveStylistAttributes(saved({ name: 'Green Dress', stylist: { colorFamily: 'black' } })).isNeutral).toBe(true);
  });

  test('a user colour override still beats the model colour', () => {
    const attrs = resolveStylistAttributes(
      saved({ stylist: { colorFamily: 'blue', isNeutral: false }, attribute_overrides: { colors: ['black'] } }),
    );
    expect(attrs.colorFamily).toBe('black');
    expect(attrs.isNeutral).toBe(true);
  });

  test('hasLogoPrint makes the pattern bold', () => {
    const bag = saved({ name: 'Brown Canvas Shoulder Bag', category_type: 'accessories', stylist: { patternScale: 'solid', hasLogoPrint: true } });
    expect(resolveStylistAttributes(bag).patternScale).toBe('bold');
    expect(resolveStylistAttributes(bag).hasLogoPrint).toBe(true);
  });

  test('aesthetic passes through; missing fields stay absent', () => {
    expect(resolveStylistAttributes(saved({ stylist: { aesthetic: 'romantic' } })).aesthetic).toBe('romantic');
    const plain = resolveStylistAttributes(saved());
    expect(plain.aesthetic).toBeUndefined();
    expect(plain.hasLogoPrint).toBeUndefined();
    expect(plain.setContents).toBeUndefined();
  });

  test('setContents is kept only on outfit sets', () => {
    const set = toStylistItem(
      saved({ name: 'Taupe Suit Set', category_type: 'outfit_set', stylist: { setContents: ['outerwear', 'bottom'] } }),
    );
    expect(set?.category).toBe('outfit_set');
    expect(set?.attrs.setContents).toEqual(['bottom', 'outerwear']);
    const dress = toStylistItem(saved({ stylist: { setContents: ['top'] } }));
    expect(dress?.attrs.setContents).toBeUndefined();
  });

  test('the vision prompt and schema ask for the new fields', () => {
    const props = STYLIST_VISION_SCHEMA.properties as Record<string, any>;
    expect(props.aesthetic).toEqual({
      type: 'string',
      enum: ['classic', 'minimal', 'edgy', 'sporty', 'romantic', 'glam', 'boho', 'street', 'preppy'],
    });
    expect(props.hasLogoPrint).toEqual({ type: 'boolean' });
    expect(props.isNeutral).toEqual({ type: 'boolean' });
    expect(props.colorFamily.enum).toContain('metallic');
    expect(props.setContents).toEqual({ type: 'array', items: { type: 'string', enum: ['top', 'bottom', 'outerwear', 'dress'] } });
    for (const field of ['aesthetic', 'hasLogoPrint', 'colorFamily', 'isNeutral', 'setContents']) {
      expect(STYLIST_VISION_PROMPT_BLOCK).toContain(`"${field}"`);
    }
  });

  test('categorization stores the new fields at the current version', () => {
    expect(buildCategorizationStylist({ stylist: { aesthetic: 'glam', hasLogoPrint: false } } as never)).toEqual({
      aesthetic: 'glam',
      hasLogoPrint: false,
      stylistVersion: STYLIST_VERSION,
    });
  });
});
