import {
  bridgeRule,
  heroPrintRule,
  metalRule,
  paletteRule,
  proportionRule,
  shoeWeightRule,
  statementRule,
  styleTerms,
  textureRule,
} from '../engine/styleRules';
import type { EngineItem, Outfit } from '../engine/engineItem';
import type { DayRequirement, StylistAttributes } from '../types';
import type { WardrobeCategory } from '../../planner/types';

const ATTRS: StylistAttributes = {
  formality: 3,
  warmth: 3,
  colorFamily: 'black',
  colorValue: 'dark',
  isNeutral: true,
  patternScale: 'solid',
  statement: false,
  coverage: 'medium',
  activity: 'everyday',
  effectiveGender: 'unisex',
  source: 'heuristic',
};

const item = (
  name: string,
  category: WardrobeCategory,
  attrs: Partial<StylistAttributes> = {},
  extra: Partial<EngineItem> = {},
): EngineItem => ({
  id: name.toLowerCase().replace(/\s+/g, '-'),
  name,
  category,
  attrs: { ...ATTRS, ...attrs },
  styles: [],
  isBag: false,
  isHeel: false,
  ...extra,
});

const bag = (name: string, attrs: Partial<StylistAttributes> = {}) => item(name, 'accessories', attrs, { isBag: true });

const REQ: DayRequirement = {
  date: '2026-11-16',
  formality: [1, 5],
  warmth: [1, 5],
  outerwearRequired: false,
  activity: 'everyday',
  modest: false,
  comfortFirst: false,
  label: 'Test',
};

const look = (core: EngineItem[], footwear: EngineItem | null, rest: { outerwear?: EngineItem; bag?: EngineItem } = {}): Outfit => ({
  core,
  footwear,
  ...(rest.outerwear ? { outerwear: rest.outerwear } : {}),
  accessories: rest.bag ? [rest.bag] : [],
});

const camel = { colorFamily: 'brown' as const, colorValue: 'mid' as const };
const red = { colorFamily: 'red' as const, colorValue: 'mid' as const, isNeutral: false, statement: true };
const blue = { colorFamily: 'blue' as const, colorValue: 'mid' as const, isNeutral: false, statement: true };
const green = { colorFamily: 'green' as const, colorValue: 'mid' as const, isNeutral: false, statement: true };
const yellow = { colorFamily: 'yellow' as const, colorValue: 'light' as const, isNeutral: false, statement: true };
const white = { colorFamily: 'white' as const, colorValue: 'light' as const };

describe('bridgeRule', () => {
  it('+15 with a note when the bag repeats the warm tone of the knit', () => {
    const knit = item('Camel Knit Sweater', 'tops', { ...camel, texture: 'knit' });
    const r = bridgeRule(
      look([knit, item('Black Trousers', 'bottoms')], item('Black Loafers', 'footwear'), {
        bag: bag('Tan Suede Bag', { colorFamily: 'beige', colorValue: 'light', texture: 'suede' }),
      }),
      REQ,
    );
    expect(r).toEqual({ points: 15, note: 'the bag repeats the warm tone of the sweater' });
  });

  it('prefers a repeated accent colour, with plural verbs for shoes', () => {
    const r = bridgeRule(
      look([item('Red Silk Top', 'tops', red), item('Black Trousers', 'bottoms')], item('Red Pointed Pumps', 'footwear', red)),
      REQ,
    );
    expect(r).toEqual({ points: 15, note: 'the pumps repeat the red of the top' });
  });

  it('counts a repeated texture or metal', () => {
    const tex = bridgeRule(
      look([item('White Tee', 'tops', { ...white, texture: 'cotton' }), item('Blue Suede Skirt', 'bottoms', { ...blue, texture: 'suede' })],
        item('Grey Suede Boots', 'footwear', { colorFamily: 'grey', texture: 'suede' })),
      REQ,
    );
    expect(tex).toEqual({ points: 15, note: 'the boots echo the suede of the blue skirt' });
    const metal = bridgeRule(
      look([item('Green Top', 'tops', green), item('Yellow Skirt', 'bottoms', { ...yellow, metal: 'gold' })],
        item('Red Sandals', 'footwear', { ...red, metal: 'gold' })),
      REQ,
    );
    expect(metal).toEqual({ points: 15, note: 'the red sandals repeat the gold of the yellow skirt' });
  });

  it('plain cotton is not a texture echo; the colour echo is used instead', () => {
    const r = bridgeRule(
      look([item('Black Cotton Tee', 'tops', { texture: 'cotton' }), item('Blue Skirt', 'bottoms', blue)], item('Red Sneakers', 'footwear', red), {
        bag: bag('Black Canvas Tote', { texture: 'cotton' }),
      }),
      REQ,
    );
    expect(r).toEqual({ points: 15, note: 'the tote repeats the black of the tee' });
  });

  it('-10 when there are shoes or a bag but nothing repeats', () => {
    const r = bridgeRule(
      look([item('Red Top', 'tops', red), item('Blue Skirt', 'bottoms', blue)], item('Green Sneakers', 'footwear', green), {
        bag: bag('Yellow Bag', yellow),
      }),
      REQ,
    );
    expect(r).toEqual({ points: -10 });
  });

  it('0 without shoes or a bag', () => {
    expect(bridgeRule(look([item('Red Top', 'tops', red)], null), REQ)).toEqual({ points: 0 });
  });
});

describe('paletteRule', () => {
  it('+8 for neutrals with one accent, naming the palette', () => {
    const r = paletteRule(look([item('Red Top', 'tops', red), item('Black Jeans', 'bottoms')], item('White Sneakers', 'footwear', white)), REQ);
    expect(r).toEqual({ points: 8, note: 'red against black and white' });
  });

  it('+8 for a two-neutral palette; beige and brown count as one warm neutral; metallics are free', () => {
    const r = paletteRule(
      look([item('Cream Knit', 'tops', white), item('Camel Trousers', 'bottoms', camel)], item('Beige Loafers', 'footwear', { colorFamily: 'beige' }), {
        bag: bag('Gold Clutch', { colorFamily: 'metallic', metal: 'gold' }),
      }),
      REQ,
    );
    expect(r).toEqual({ points: 8, note: 'a white and warm neutral palette' });
  });

  it('-12 for more than two neutrals in the clothes', () => {
    const r = paletteRule(
      look([item('White Shirt', 'tops', white), item('Grey Skirt', 'bottoms', { colorFamily: 'grey' })], item('Black Boots', 'footwear'), {
        outerwear: item('Camel Coat', 'outerwear', camel),
      }),
      REQ,
    );
    expect(r).toEqual({ points: -12 });
  });

  it('-12 for more than three accents', () => {
    const r = paletteRule(
      look([item('Red Top', 'tops', red), item('Blue Skirt', 'bottoms', blue)], item('Green Shoes', 'footwear', green), { bag: bag('Yellow Bag', yellow) }),
      REQ,
    );
    expect(r).toEqual({ points: -12 });
  });
});

describe('statementRule', () => {
  it('+8 for exactly one statement piece', () => {
    const r = statementRule(look([item('Leopard Skirt', 'bottoms', { patternScale: 'bold' }), item('Black Tee', 'tops')], item('Black Boots', 'footwear')), REQ);
    expect(r).toEqual({ points: 8, note: 'one focal point, the leopard skirt' });
  });

  it('a model statement role counts', () => {
    const r = statementRule(look([item('Black Corset Top', 'tops', { role: 'statement' }), item('Black Jeans', 'bottoms')], item('Black Pumps', 'footwear')), REQ);
    expect(r.points).toBe(8);
  });

  it('+8 for a tonal look with no statement', () => {
    const r = statementRule(look([item('Black Tee', 'tops'), item('Black Jeans', 'bottoms')], item('Black Boots', 'footwear')), REQ);
    expect(r).toEqual({ points: 8, note: 'a quiet tonal look' });
  });

  it('-12 for two or more statement pieces', () => {
    const r = statementRule(
      look([item('Floral Top', 'tops', { patternScale: 'bold' }), item('Red Skirt', 'bottoms', red)], item('Black Boots', 'footwear')),
      REQ,
    );
    expect(r).toEqual({ points: -12 });
  });

  it('0 when nothing is a statement but an accent breaks the tone', () => {
    const r = statementRule(
      look([item('Forest Top', 'tops', { colorFamily: 'green', isNeutral: false, colorValue: 'dark' }), item('Black Jeans', 'bottoms')], item('Black Boots', 'footwear')),
      REQ,
    );
    expect(r).toEqual({ points: 0 });
  });
});

describe('proportionRule', () => {
  it('+8 for a fitted piece with a relaxed one', () => {
    const r = proportionRule(
      look([item('Black Bodysuit', 'tops', { silhouette: 'fitted' }), item('Wide Leg Trousers', 'bottoms', { silhouette: 'relaxed' })], item('Loafers', 'footwear')),
      REQ,
    );
    expect(r).toEqual({ points: 8, note: 'the fitted bodysuit balances the relaxed trousers' });
  });

  it('+8 for a cropped top with a long bottom', () => {
    const r = proportionRule(
      look([item('Cropped Tank', 'tops', { silhouette: 'regular', length: 'cropped' }), item('Maxi Skirt', 'bottoms', { silhouette: 'regular', length: 'long' })], item('Sandals', 'footwear')),
      REQ,
    );
    expect(r).toEqual({ points: 8, note: 'the tank sits over the skirt' });
  });

  it('-8 for oversized with oversized and no long layer; a long coat makes it fine', () => {
    const top = item('Oversized Hoodie', 'tops', { silhouette: 'oversized' });
    const bottom = item('Baggy Jeans', 'bottoms', { silhouette: 'oversized' });
    expect(proportionRule(look([top, bottom], item('Sneakers', 'footwear')), REQ)).toEqual({ points: -8 });
    const coat = item('Long Coat', 'outerwear', { silhouette: 'regular', length: 'long' });
    expect(proportionRule(look([top, bottom], item('Sneakers', 'footwear'), { outerwear: coat }), REQ).points).toBe(0);
  });

  it('0 without silhouette facts', () => {
    expect(proportionRule(look([item('Top', 'tops'), item('Skirt', 'bottoms')], item('Shoes', 'footwear')), REQ)).toEqual({ points: 0 });
  });
});

describe('textureRule', () => {
  it('+4 for up to three textures, noting the contrast', () => {
    const r = textureRule(
      look([item('Knit', 'tops', { texture: 'knit' }), item('Leather Skirt', 'bottoms', { texture: 'leather' })], item('Suede Boots', 'footwear', { texture: 'suede' })),
      REQ,
    );
    expect(r).toEqual({ points: 4, note: 'knit against leather' });
  });

  it('plain leather shoes and bags do not add a texture', () => {
    const r = textureRule(
      look([item('Tee', 'tops', { texture: 'cotton' }), item('Jeans', 'bottoms', { texture: 'denim' })], item('Boots', 'footwear', { texture: 'leather' }), {
        outerwear: item('Wool Coat', 'outerwear', { texture: 'wool_tailored' }),
        bag: bag('Leather Bag', { texture: 'leather' }),
      }),
      REQ,
    );
    expect(r.points).toBe(4);
  });

  it('-8 for more than three textures', () => {
    const r = textureRule(
      look([item('Lace Top', 'tops', { texture: 'sheer_lace' }), item('Jeans', 'bottoms', { texture: 'denim' })], item('Suede Boots', 'footwear', { texture: 'suede' }), {
        outerwear: item('Fur Jacket', 'outerwear', { texture: 'fur_shearling' }),
      }),
      REQ,
    );
    expect(r).toEqual({ points: -8 });
  });

  it('0 without texture facts', () => {
    expect(textureRule(look([item('Top', 'tops'), item('Skirt', 'bottoms')], item('Shoes', 'footwear')), REQ)).toEqual({ points: 0 });
  });
});

describe('shoeWeightRule', () => {
  it('+6 for heavy boots under a long or wide bottom', () => {
    const r = shoeWeightRule(
      look([item('Knit Midi Dress', 'dresses', { silhouette: 'fitted', length: 'long', texture: 'knit' })], item('Suede Knee Boots', 'footwear', { visualWeight: 'heavy' })),
      REQ,
    );
    expect(r).toEqual({ points: 6, note: 'the knee boots carry the volume of the midi dress' });
  });

  it('+6 for light shoes with a slim skirt or dress', () => {
    const r = shoeWeightRule(
      look([item('Sequin Mini Dress', 'dresses', { silhouette: 'fitted', length: 'regular', texture: 'sequin_embellished', visualWeight: 'light' })], item('Black Pumps', 'footwear', { visualWeight: 'light' })),
      REQ,
    );
    expect(r).toEqual({ points: 6, note: 'the pumps keep the mini dress light' });
  });

  it('-4 for heavy boots with a slim mini dress and a light top', () => {
    const r = shoeWeightRule(
      look([item('Sequin Mini Dress', 'dresses', { silhouette: 'fitted', length: 'regular', texture: 'sequin_embellished', visualWeight: 'light' })], item('Combat Boots', 'footwear', { visualWeight: 'heavy' })),
      REQ,
    );
    expect(r).toEqual({ points: -4 });
  });

  it('heavy boots with a slim leather skirt are not a mismatch', () => {
    const r = shoeWeightRule(
      look([item('Lace Top', 'tops', { silhouette: 'regular', texture: 'sheer_lace' }), item('Leather Mini Skirt', 'bottoms', { silhouette: 'fitted', texture: 'leather' })], item('Combat Boots', 'footwear', { visualWeight: 'heavy' })),
      REQ,
    );
    expect(r.points).toBe(0);
  });

  it('0 without weight facts', () => {
    expect(shoeWeightRule(look([item('Top', 'tops'), item('Skirt', 'bottoms')], item('Shoes', 'footwear')), REQ)).toEqual({ points: 0 });
  });
});

describe('metalRule', () => {
  it('+4 for one metal family across pieces', () => {
    const r = metalRule(look([item('Top', 'tops'), item('Jeans', 'bottoms')], item('Gold Sandals', 'footwear', { metal: 'gold' }), { bag: bag('Chain Bag', { metal: 'gold' }) }), REQ);
    expect(r).toEqual({ points: 4, note: 'gold on the bag and the sandals' });
  });

  it('-6 for clashing gold and silver statement metals', () => {
    const r = metalRule(look([item('Top', 'tops'), item('Jeans', 'bottoms')], item('Silver Sandals', 'footwear', { metal: 'silver' }), { bag: bag('Gold Clutch', { metal: 'gold' }) }), REQ);
    expect(r).toEqual({ points: -6 });
  });

  it('small hardware on clothes does not clash', () => {
    const r = metalRule(look([item('Top', 'tops'), item('Jeans', 'bottoms', { metal: 'silver' })], item('Flats', 'footwear'), { bag: bag('Gold Bag', { metal: 'gold' }) }), REQ);
    expect(r.points).toBe(0);
  });
});

describe('styleTerms', () => {
  it('sums the rules and orders notes most specific first', () => {
    const knit = item('Camel Knit Sweater', 'tops', { ...camel, texture: 'knit', silhouette: 'relaxed' });
    const trousers = item('Black Slim Trousers', 'bottoms', { texture: 'wool_tailored', silhouette: 'fitted' });
    const r = styleTerms(
      look([knit, trousers], item('Black Loafers', 'footwear', { texture: 'leather', visualWeight: 'medium' }), {
        bag: bag('Tan Suede Bag', { colorFamily: 'beige', texture: 'suede' }),
      }),
      REQ,
    );
    expect(r.notes[0]).toBe('the bag repeats the warm tone of the sweater');
    expect(r.notes[1]).toBe('the relaxed sweater balances the fitted trousers');
    expect(r.points).toBe(15 + 8 + 8 + 8 + 4);
  });
});

describe('fix round: bridge wording and evidence', () => {
  it('names the garment noun and uses plural verbs only for plural shoe nouns', () => {
    const r = bridgeRule(
      look([item('Red Silk Top', 'tops', red), item('Black Trousers', 'bottoms')], item('Red Pointed Pumps', 'footwear', red), {
        bag: bag('Black Canvas Tote', { colorFamily: 'grey' }),
      }),
      REQ,
    );
    expect(r.note).toBe('the pumps repeat the red of the top');
    const single = bridgeRule(
      look([item('Camel Knit Sweater', 'tops', camel), item('Black Trousers', 'bottoms')], item('Grey Runners', 'footwear', { colorFamily: 'grey' }), {
        bag: bag('Tan Canvas Tote', { colorFamily: 'beige' }),
      }),
      REQ,
    );
    expect(single.note).toBe('the tote repeats the warm tone of the sweater');
    // A name ending in "s" is not plural unless the noun is a known plural.
    const glass = bridgeRule(
      look([item('Red Silk Top', 'tops', red), item('Black Trousers', 'bottoms')], item('Grey Runners', 'footwear', { colorFamily: 'grey' }), {
        bag: bag('Red Glass', red),
      }),
      REQ,
    );
    expect(glass.note).toBe('the red glass repeats the red of the top');
  });

  it('leather is never a bridging echo from a shoe or bag', () => {
    const r = bridgeRule(
      look([item('Blue Top', 'tops', blue), item('Green Leather Skirt', 'bottoms', { ...green, texture: 'leather' })], item('Red Leather Boots', 'footwear', { ...red, texture: 'leather' })),
      REQ,
    );
    expect(r).toEqual({ points: -10 });
  });

  it('a metal echo needs a prominent piece and comes after the neutral echo', () => {
    const plainHardware = bridgeRule(
      look([item('Blue Top', 'tops', blue), item('Green Jeans', 'bottoms', { ...green, statement: false, metal: 'silver' })], item('Red Flats', 'footwear', red), {
        bag: bag('Yellow Bag', { ...yellow, metal: 'silver' }),
      }),
      REQ,
    );
    expect(plainHardware).toEqual({ points: -10 });
    const statementMetal = bridgeRule(
      look([item('Blue Top', 'tops', blue), item('Green Skirt', 'bottoms', { ...green, metal: 'gold', role: 'statement' })], item('Red Flats', 'footwear', red), {
        bag: bag('Yellow Bag', { ...yellow, metal: 'gold' }),
      }),
      REQ,
    );
    expect(statementMetal.note).toBe('the yellow bag repeats the gold of the green skirt');
    const neutralFirst = bridgeRule(
      look([item('Black Top', 'tops', { metal: 'gold', role: 'statement' }), item('Blue Skirt', 'bottoms', blue)], item('Red Flats', 'footwear', red), {
        bag: bag('Black Bag', { metal: 'gold' }),
      }),
      REQ,
    );
    expect(neutralFirst.note).toBe('the bag repeats the black of the top');
  });

  it('an item whose colour was defaulted never makes a colour note', () => {
    const unknown = item('Ribbed Tank', 'tops', { colorFamily: 'grey', colorKnown: false });
    const r = bridgeRule(look([unknown, item('Blue Skirt', 'bottoms', blue)], item('Grey Runners', 'footwear', { colorFamily: 'grey' })), REQ);
    expect(r).toEqual({ points: -10 });
    const palette = paletteRule(look([unknown, item('Black Jeans', 'bottoms')], item('Black Boots', 'footwear')), REQ);
    expect(palette.note).toBe('a tonal black palette');
  });
});

describe('heroPrintRule', () => {
  it('+4 for one bold print with every other core piece solid', () => {
    const r = heroPrintRule(look([item('Leopard Skirt', 'bottoms', { patternScale: 'bold' }), item('Black Tee', 'tops')], item('Black Boots', 'footwear')), REQ);
    expect(r).toEqual({ points: 4, note: 'one print against solids' });
  });
  it('0 when another core piece has a pattern, or with no print', () => {
    expect(heroPrintRule(look([item('Leopard Skirt', 'bottoms', { patternScale: 'bold' }), item('Striped Tee', 'tops', { patternScale: 'small' })], item('Boots', 'footwear')), REQ).points).toBe(0);
    expect(heroPrintRule(look([item('Black Skirt', 'bottoms'), item('Black Tee', 'tops')], item('Boots', 'footwear')), REQ).points).toBe(0);
  });
});


describe('garment nouns', () => {
  const { nounOf } = require('../engine/styleRules');
  const named = (name: string) => ({ id: name, name, category: 'bottoms', attrs: {}, styles: [], isBag: false, isHeel: false });
  it.each([
    ['Black Dress Pants', 'pants'],
    ['White Dress Shirt', 'shirt'],
    ['Light Blue Shirt Dress', 'shirt dress'],
    ['Brown Suede Knee Boots', 'knee boots'],
    ['Black Leather Jacket', 'leather jacket'],
    ['Tan Suede Shoulder Bag', 'shoulder bag'],
  ])('%s -> the %s', (name, noun) => {
    expect(nounOf(named(name))).toBe(noun);
  });
});

describe('noun detail: accent colour or bold print in the label', () => {
  it('prefixes a known accent colour taken from the name', () => {
    const r = statementRule(
      look([item('Black Tee', 'tops'), item('Black Jeans', 'bottoms')], item('Red Pointed Pumps', 'footwear', red)),
      REQ,
    );
    expect(r.note).toBe('one focal point, the red pumps');
  });

  it('uses the colour word as written in the name', () => {
    const r = statementRule(
      look([item('Emerald Satin Dress', 'dresses', green)], item('Black Pumps', 'footwear')),
      REQ,
    );
    expect(r.note).toBe('one focal point, the emerald dress');
  });

  it('prefixes the print word for a bold print, even when the print is a neutral', () => {
    const r = statementRule(
      look([item('Leopard Skirt', 'bottoms', { colorFamily: 'brown', patternScale: 'bold' }), item('Black Tee', 'tops')], item('Black Boots', 'footwear')),
      REQ,
    );
    expect(r.note).toBe('one focal point, the leopard skirt');
  });

  it('keeps the bare noun for neutrals and for colours that were defaulted', () => {
    const r = bridgeRule(
      look([item('Black Cotton Tee', 'tops'), item('Blue Skirt', 'bottoms', blue)], item('Grey Runners', 'footwear', { colorFamily: 'grey' }), {
        bag: bag('Black Leather Tote'),
      }),
      REQ,
    );
    expect(r.note).toBe('the tote repeats the black of the tee');
    const defaulted = statementRule(
      look([item('Black Tee', 'tops'), item('Black Jeans', 'bottoms')], item('Red Pumps', 'footwear', { ...red, colorKnown: false })),
      REQ,
    );
    expect(defaulted.note).toBe('one focal point, the pumps');
  });

  it('does not repeat the colour when the note already names it', () => {
    const r = bridgeRule(
      look([item('Red Silk Top', 'tops', red), item('Black Trousers', 'bottoms')], item('Red Pointed Pumps', 'footwear', red)),
      REQ,
    );
    expect(r.note).toBe('the pumps repeat the red of the top');
  });

  it('never doubles a word already in a fallback noun', () => {
    const r = statementRule(look([item('Black Tee', 'tops'), item('Black Jeans', 'bottoms')], item('Black Boots', 'footwear'), { bag: bag('Red Glass', red) }), REQ);
    expect(r.note).toBe('one focal point, the red glass');
  });
});
