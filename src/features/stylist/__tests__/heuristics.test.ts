import { deriveStylistAttributes, impliedGenderFromGarment } from '../attributes/heuristics';
import { getFixtureWardrobe, type FixtureWardrobe } from '../__evals__/fixtures/wardrobes';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

const make = (
  name: string,
  category: SavedWardrobeItem['category_type'],
  categorization: Record<string, unknown> = {},
  extra: Partial<SavedWardrobeItem> = {},
): SavedWardrobeItem => ({
  id: name,
  membership_id: `m-${name}`,
  is_favorite: false,
  name,
  image_url: '',
  source_type: 'user_upload',
  category_type: category,
  style_attributes: { categorization },
  ...extra,
});

describe('activity', () => {
  test.each([
    ['Gym Leggings', 'bottoms', 'athletic'],
    ['Seamless Sports Bra', 'tops', 'athletic'],
    ['Track Pants', 'bottoms', 'athletic'],
    ['Black Bikini Top', 'tops', 'swim'],
    ['Swim Trunks', 'bottoms', 'swim'],
    ['Silk Robe', 'outerwear', 'lounge'],
    ['Cotton Pajama Pants', 'bottoms', 'lounge'],
    ['Flannel Sleepwear Set', 'outfit_set', 'sleep'],
    ['Navy Chinos', 'bottoms', 'everyday'],
  ] as const)('%s is %s', (name, category, activity) => {
    expect(deriveStylistAttributes(make(name, category)).activity).toBe(activity);
  });

  test('an item whose only occasion is workout is athletic', () => {
    expect(deriveStylistAttributes(make('Grey Tee', 'tops', { occasions: ['workout'] })).activity).toBe('athletic');
  });
});

describe('formality', () => {
  const range = (item: SavedWardrobeItem) => {
    const a = deriveStylistAttributes(item);
    return [a.formality, a.formalityMax];
  };

  test('lowest occasion sets formality, highest sets formalityMax', () => {
    expect(range(make('Black Dress', 'dresses', { occasions: ['casual', 'evening'] }))).toEqual([2, 5]);
    expect(range(make('Tee', 'tops', { occasions: ['casual'] }))).toEqual([2, 2]);
    expect(range(make('Shirt', 'tops', { occasions: ['business'] }))).toEqual([4, 4]);
    expect(range(make('Top', 'tops', { occasions: ['party'] }))).toEqual([4, 4]);
  });

  test('versatile items tagged for many occasions get a wide range', () => {
    expect(range(make('Black Jeans', 'bottoms', { occasions: ['casual', 'date', 'party', 'evening'] }))).toEqual([2, 5]);
    expect(range(make('Knee Boots', 'footwear', { occasions: ['work', 'casual', 'date', 'evening'] }))).toEqual([2, 5]);
    expect(range(make('Black Pumps', 'footwear', { occasions: ['work', 'business', 'evening', 'date', 'party'] }))).toEqual([3, 5]);
  });

  test('evening-only garment words raise the low end to 4', () => {
    const evening = { occasions: ['evening', 'formal', 'party', 'wedding', 'date'] };
    expect(range(make('Sequin Mini Dress', 'dresses', { occasions: ['date', 'party', 'evening'] }))).toEqual([4, 5]);
    expect(range(make('Bandage Dress', 'dresses', { occasions: ['date', 'evening'] }))).toEqual([4, 5]);
    expect(range(make('Embellished Top', 'tops', { occasions: ['casual', 'party'] }))).toEqual([4, 4]);
    expect(range(make('Rhinestone Heels', 'footwear', { occasions: ['date'] }))).toEqual([4, 4]);
    expect(range(make('Crystal Clutch', 'accessories', { occasions: ['date', 'evening'] }))).toEqual([4, 5]);
    expect(range(make('Crystals Hair Clip', 'accessories', { occasions: ['casual'] }))).toEqual([4, 4]);
    expect(range(make('Evening Satin Top', 'tops', { occasions: ['date'] }))).toEqual([4, 4]);
    expect(range(make('Satin Mini Skirt For Evening', 'bottoms', { occasions: ['date'] }))).toEqual([4, 4]);
    expect(range(make('Sequin Mini Dress', 'dresses', evening))).toEqual([5, 5]);
    expect(range(make('Satin Evening Dress', 'dresses', { occasions: ['date'] }))).toEqual([4, 4]);
    expect(range(make('Silk Gown', 'dresses'))).toEqual([4, 4]);
  });

  test("items tagged only work and business stay business: [3, 4] becomes [4, 4]", () => {
    expect(range(make('Pumps', 'footwear', { occasions: ['work', 'business'] }))).toEqual([4, 4]);
    expect(range(make('Shirt', 'tops', { occasions: ['business', 'work'] }))).toEqual([4, 4]);
    expect(range(make('Top', 'tops', { occasions: ['work', 'business', 'evening'] }))).toEqual([3, 5]);
    expect(range(make('Top', 'tops', { occasions: ['business', 'evening'] }))).toEqual([4, 5]);
  });

  test('date and party do not set the low end of evening pieces (two or more formal tags)', () => {
    const evening = { occasions: ['evening', 'party', 'wedding', 'formal', 'date'] };
    expect(range(make('Gold Clutch', 'accessories', evening))[0]).toBeGreaterThanOrEqual(4);
    expect(range(make('Gold Heeled Sandals', 'footwear', evening))[0]).toBeGreaterThanOrEqual(4);
    expect(range(make('Top', 'tops', { occasions: ['casual', 'evening', 'formal', 'date'] }))).toEqual([4, 5]);
    // One formal tag: date still sets the low end.
    expect(range(make('Top', 'tops', { occasions: ['date', 'party', 'evening'] }))).toEqual([3, 5]);
  });

  test('colour words do not count as crystal', () => {
    expect(range(make('Crystal Blue Midi Dress', 'dresses', { occasions: ['casual'] }))).toEqual([2, 2]);
    expect(range(make('Crystal Clear Tote', 'accessories', { occasions: ['casual'] }))).toEqual([2, 2]);
  });

  test('a ceiling word lowers both ends', () => {
    expect(range(make('Graphic Tee', 'tops', { occasions: ['casual', 'date', 'party'] }))).toEqual([2, 2]);
    expect(range(make('White Sneakers', 'footwear', { occasions: ['casual', 'evening'] }))).toEqual([2, 2]);
  });

  test('garment words set floors and ceilings', () => {
    expect(deriveStylistAttributes(make('Wool Blazer', 'outerwear', { occasions: ['casual'] })).formality).toBe(3);
    expect(deriveStylistAttributes(make('Two-Piece Suit', 'outfit_set', { occasions: ['casual'] })).formality).toBe(4);
    expect(deriveStylistAttributes(make('White Sneakers', 'footwear', { occasions: ['work', 'business'] })).formality).toBe(2);
    expect(deriveStylistAttributes(make('Grey Hoodie', 'tops', { occasions: ['work'] })).formality).toBe(2);
  });

  test('no signal gives 2; non-everyday activity gives 1', () => {
    expect(range(make('Mystery Piece', 'tops'))).toEqual([2, 2]);
    expect(range(make('Swim Trunks', 'bottoms', { occasions: ['evening', 'casual'] }))).toEqual([1, 1]);
  });
});

describe('warmth', () => {
  test('material sets the base', () => {
    expect(deriveStylistAttributes(make('Wide Trousers', 'bottoms', { materials: ['linen'] })).warmth).toBe(1);
    expect(deriveStylistAttributes(make('Blouse', 'tops', { materials: ['silk'] })).warmth).toBe(2);
    expect(deriveStylistAttributes(make('Jeans', 'bottoms', { materials: ['denim'] })).warmth).toBe(3);
    expect(deriveStylistAttributes(make('Sweater', 'tops', { materials: ['wool'] })).warmth).toBe(4);
    expect(deriveStylistAttributes(make('Jacket', 'outerwear', { materials: ['nylon', 'down'] })).warmth).toBe(5);
  });

  test('sleeve and length words adjust, seasons cap and floor', () => {
    expect(deriveStylistAttributes(make('Sleeveless Top', 'tops')).warmth).toBe(2);
    expect(deriveStylistAttributes(make('Wool Turtleneck', 'tops', { materials: ['wool'] })).warmth).toBe(5);
    expect(deriveStylistAttributes(make('Knit Top', 'tops', { materials: ['wool'], seasons: ['summer'] })).warmth).toBe(2);
    expect(deriveStylistAttributes(make('Trousers', 'bottoms', { seasons: ['winter'] })).warmth).toBe(4);
  });

  test('footwear warmth comes from the shoe type', () => {
    expect(deriveStylistAttributes(make('Leather Pumps', 'footwear', { materials: ['leather'] })).warmth).toBe(2);
    expect(deriveStylistAttributes(make('Leather Sandals', 'footwear', { materials: ['leather'] })).warmth).toBe(1);
    expect(deriveStylistAttributes(make('Chelsea Boots', 'footwear', { materials: ['leather'] })).warmth).toBe(4);
  });

  test('default is 3', () => {
    expect(deriveStylistAttributes(make('Mystery Piece', 'tops')).warmth).toBe(3);
  });
});

describe('pattern, statement, coverage', () => {
  test('pattern scale', () => {
    expect(deriveStylistAttributes(make('Tee', 'tops', { patterns: ['solid'] })).patternScale).toBe('solid');
    expect(deriveStylistAttributes(make('Tee', 'tops')).patternScale).toBe('solid');
    expect(deriveStylistAttributes(make('Dress', 'dresses', { patterns: ['floral'] })).patternScale).toBe('bold');
    expect(deriveStylistAttributes(make('Shirt', 'tops', { patterns: ['pinstripe'] })).patternScale).toBe('small');
  });

  test('statement', () => {
    expect(deriveStylistAttributes(make('Dress', 'dresses', { patterns: ['leopard'] })).statement).toBe(true);
    expect(deriveStylistAttributes(make('Top', 'tops', { colors: { primary: 'red' } })).statement).toBe(true);
    expect(deriveStylistAttributes(make('Sequin Top', 'tops', { colors: { primary: 'black' } })).statement).toBe(true);
    expect(deriveStylistAttributes(make('Top', 'tops', { colors: { primary: 'navy' } })).statement).toBe(false);
    expect(deriveStylistAttributes(make('Top', 'tops', { colors: { primary: 'burgundy' } })).statement).toBe(false);
  });

  test('coverage', () => {
    expect(deriveStylistAttributes(make('Cropped Knit Top', 'tops')).coverage).toBe('low');
    expect(deriveStylistAttributes(make('Backless Mini Dress', 'dresses')).coverage).toBe('low');
    expect(deriveStylistAttributes(make('Maxi Dress', 'dresses')).coverage).toBe('high');
    expect(deriveStylistAttributes(make('Wool Coat', 'outerwear')).coverage).toBe('high');
    expect(deriveStylistAttributes(make('Oxford Shirt', 'tops')).coverage).toBe('medium');
  });
});

describe('gender', () => {
  test('impliedGenderFromGarment', () => {
    expect(impliedGenderFromGarment('pleated midi skirt')).toBe('female');
    expect(impliedGenderFromGarment('black block heels')).toBe('female');
    expect(impliedGenderFromGarment('silk camisole')).toBe('female');
    expect(impliedGenderFromGarment('navy silk tie')).toBe('male');
    expect(impliedGenderFromGarment('grey crewneck sweater')).toBeNull();
  });

  test('stored target wins, then title words, then garment type', () => {
    expect(deriveStylistAttributes(make('Pleated Skirt', 'bottoms', {}, { gender_target: 'unisex' })).effectiveGender).toBe(
      'unisex',
    );
    expect(deriveStylistAttributes(make("Men's Linen Shirt", 'tops', {}, { gender_target: 'unknown' })).effectiveGender).toBe(
      'male',
    );
    expect(deriveStylistAttributes(make('Block Heels', 'footwear', {}, { gender_target: 'unknown' })).effectiveGender).toBe(
      'female',
    );
    expect(deriveStylistAttributes(make('Crewneck Sweater', 'tops', {}, { gender_target: 'unknown' })).effectiveGender).toBe(
      'unknown',
    );
  });
});

describe('against the fixture ground truth', () => {
  const ids: FixtureWardrobe['id'][] = ['female-full', 'male-full', 'female-sparse', 'male-sparse', 'mixed-untagged'];
  const all = ids.flatMap(id => {
    const w = getFixtureWardrobe(id);
    return w.items.map(i => ({ item: i, got: deriveStylistAttributes(i), want: w.truth.get(i.id)!.attrs }));
  });
  const within1 = (k: 'formality' | 'warmth') =>
    all.filter(x => Math.abs(x.got[k] - x.want[k]) <= 1).length / all.length;
  /** Within one of the heuristic's low end, or inside its [formality, formalityMax] range. */
  const formalityMatch = () =>
    all.filter(x => {
      const lo = x.got.formality;
      const hi = x.got.formalityMax ?? lo;
      return Math.abs(lo - x.want.formality) <= 1 || (x.want.formality >= lo && x.want.formality <= hi);
    }).length / all.length;

  test('formality and warmth within one level for at least 90% of items', () => {
    expect(formalityMatch()).toBeGreaterThanOrEqual(0.9);
    expect(within1('warmth')).toBeGreaterThanOrEqual(0.9);
  });

  test('activity matches exactly for every item', () => {
    expect(all.filter(x => x.got.activity !== x.want.activity).map(x => x.item.name)).toEqual([]);
  });

  test('untagged female garments in a male wardrobe resolve to female', () => {
    const w = getFixtureWardrobe('mixed-untagged');
    const untagged = w.items.filter(
      i => i.gender_target === 'unknown' && w.truth.get(i.id)!.attrs.effectiveGender === 'female',
    );
    expect(untagged).toHaveLength(6);
    expect(untagged.map(i => deriveStylistAttributes(i).effectiveGender)).toEqual(Array(6).fill('female'));
  });
});

test('an item with no style_attributes still gets a full record', () => {
  const a = deriveStylistAttributes({
    id: 'x',
    membership_id: 'mx',
    is_favorite: false,
    name: 'Black Leather Ankle Boots',
    image_url: '',
    source_type: 'search',
    category_type: 'footwear',
  });
  expect(a).toMatchObject({
    formality: expect.any(Number),
    warmth: expect.any(Number),
    colorFamily: 'black',
    activity: 'everyday',
    source: 'heuristic',
  });
});

describe('style fields', () => {
  const style = (item: SavedWardrobeItem) => {
    const a = deriveStylistAttributes(item);
    return { silhouette: a.silhouette, length: a.length, texture: a.texture, visualWeight: a.visualWeight, metal: a.metal, role: a.role };
  };

  test.each([
    ['Fitted Ribbed Top', 'tops', 'fitted'],
    ['Black Bodycon Dress', 'dresses', 'fitted'],
    ['Skinny Jeans', 'bottoms', 'fitted'],
    ['Slim Trousers', 'bottoms', 'fitted'],
    ['Satin Corset Top', 'tops', 'fitted'],
    ['Wide-Leg Trousers', 'bottoms', 'relaxed'],
    ['Wide Leg Jeans', 'bottoms', 'relaxed'],
    ['Relaxed Linen Shirt', 'tops', 'relaxed'],
    ['Loose Tee', 'tops', 'relaxed'],
    ['Flowy Maxi Skirt', 'bottoms', 'relaxed'],
    ['Slouchy Sweater', 'tops', 'relaxed'],
    ['Oversized Blazer', 'outerwear', 'oversized'],
    ['Boyfriend Jeans', 'bottoms', 'oversized'],
    ['Straight Jeans', 'bottoms', 'regular'],
  ] as const)('silhouette: %s is %s', (name, category, silhouette) => {
    expect(deriveStylistAttributes(make(name, category)).silhouette).toBe(silhouette);
  });

  test.each([
    ['Cropped Cardigan', 'outerwear', 'cropped'],
    ['Crop Top', 'tops', 'cropped'],
    ['Maxi Dress', 'dresses', 'long'],
    ['Midi Skirt', 'bottoms', 'long'],
    ['Long Wool Coat', 'outerwear', 'long'],
    ['Camel Trench', 'outerwear', 'long'],
    ['Navy Coat', 'outerwear', 'long'],
    ['Long Sleeve Tee', 'tops', 'regular'],
    ['Lace Petticoat Skirt', 'bottoms', 'regular'],
    ['White Shirt', 'tops', 'regular'],
  ] as const)('length: %s is %s', (name, category, length) => {
    expect(deriveStylistAttributes(make(name, category)).length).toBe(length);
  });

  test.each([
    ['Chunky Knit Sweater', {}, 'knit'],
    ['Jumper', { materials: ['cashmere'] }, 'knit'],
    ['Straight Jeans', {}, 'denim'],
    ['Biker Jacket', { materials: ['faux leather'] }, 'leather'],
    ['Suede Ankle Boots', {}, 'suede'],
    ['Slip Dress', { materials: ['satin'] }, 'silk_satin'],
    ['Silk Blouse', {}, 'silk_satin'],
    ['Cotton Tee', {}, 'cotton'],
    ['Shirt', { materials: ['linen'] }, 'cotton'],
    ['Wool Tailored Trousers', {}, 'wool_tailored'],
    ['Tweed Blazer', {}, 'wool_tailored'],
    ['Lace Blouse', {}, 'sheer_lace'],
    ['Top', { materials: ['mesh'] }, 'sheer_lace'],
    ['Nylon Windbreaker', {}, 'technical'],
    ['Sequin Mini Dress', {}, 'sequin_embellished'],
    ['Embellished Denim Jacket', {}, 'sequin_embellished'],
    ['Faux Fur Jacket', {}, 'fur_shearling'],
    ['Shearling Coat', {}, 'fur_shearling'],
    ['Mystery Top', {}, 'other'],
    ['Tailored Trousers', { materials: ['cotton'] }, 'cotton'],
    ['Tailored Trousers', {}, 'wool_tailored'],
  ] as const)('texture: %s %p is %s', (name, categorization, texture) => {
    expect(deriveStylistAttributes(make(name, 'tops', categorization as Record<string, unknown>)).texture).toBe(texture);
  });

  test.each([
    ['Strappy Sandals', 'light'],
    ['Ballet Flats', 'light'],
    ['Slingback Heels', 'light'],
    ['Black Pumps', 'light'],
    ['Kitten Heels', 'light'],
    ['White Sneakers', 'medium'],
    ['Penny Loafers', 'medium'],
    ['Ankle Boots', 'heavy'],
    ['Combat Boots', 'heavy'],
    ['Platform Sandals', 'heavy'],
    ['Chunky Loafers', 'heavy'],
  ] as const)('visualWeight: %s is %s', (name, weight) => {
    expect(deriveStylistAttributes(make(name, 'footwear')).visualWeight).toBe(weight);
  });

  test.each([
    ['Gold Chain Clutch', {}, 'gold'],
    ['Bag', { colors: { primary: 'black', accents: ['brass'] } }, 'gold'],
    ['Silver Hoop Earrings', {}, 'silver'],
    ['Chrome Buckle Belt', {}, 'silver'],
    ['Gunmetal Watch', {}, 'silver'],
    ['Pewter Cuff', {}, 'silver'],
    ['Gold and Silver Bangle', {}, 'mixed'],
    ['Black Canvas Tote', {}, 'none'],
    ['Marigold Scarf', {}, 'none'],
    ['Brassy Orange Bag', {}, 'none'],
  ] as const)('metal: %s %p is %s', (name, categorization, metal) => {
    expect(deriveStylistAttributes(make(name, 'accessories', categorization as Record<string, unknown>)).metal).toBe(metal);
  });

  test.each([
    ['Navy Parka', 'outerwear', 'layer'],
    ['Black Blazer', 'tops', 'layer'],
    ['Grey Cardigan', 'tops', 'layer'],
    ['Silver Sequin Top', 'tops', 'statement'],
    ['Black Tee', 'tops', 'base'],
  ] as const)('role: %s is %s', (name, category, role) => {
    expect(deriveStylistAttributes(make(name, category, { colors: { primary: 'black' } })).role).toBe(role);
  });

  test('every style field is filled for an item with no tags', () => {
    expect(style(make('Mystery', 'tops'))).toEqual({
      silhouette: 'regular',
      length: 'regular',
      texture: 'other',
      visualWeight: 'medium',
      metal: 'none',
      role: 'base',
    });
  });
});
