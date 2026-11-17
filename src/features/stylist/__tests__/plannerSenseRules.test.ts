/**
 * Rules for outfits that passed the engine but no stylist would pick:
 * summer sandals on a cold day, a casual shacket over an evening dress, and
 * a wrong photo description shown to the chooser.
 */
import { violatedRules } from '../engine/hardRules';
import { toEngineItems, type EngineItem, type Outfit } from '../engine/engineItem';
import type { DayRequirement, StylistAttributes } from '../types';
import type { WardrobeCategory } from '../../planner/types';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';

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

const item = (id: string, category: WardrobeCategory, attrs: Partial<StylistAttributes> = {}): EngineItem => ({
  id,
  name: id,
  category,
  attrs: { ...ATTRS, ...attrs },
  styles: [],
  isBag: false,
  isHeel: false,
});

const req = (o: Partial<DayRequirement> = {}): DayRequirement => ({
  date: '2026-11-17',
  formality: [2, 4],
  warmth: [3, 5],
  outerwearRequired: false,
  activity: 'everyday',
  modest: false,
  comfortFirst: false,
  label: 'Day off',
  ...o,
});

const outfit = (o: Partial<Outfit> = {}): Outfit => ({
  core: [item('top', 'tops'), item('jeans', 'bottoms')],
  footwear: item('boots', 'footwear', { warmth: 4 }),
  accessories: [],
  ...o,
});

const ctx = { eligibleOuterwearExists: true };

describe('footwear warmth', () => {
  it('rejects hot-weather sandals on a cold day', () => {
    const sandals = item('raffia', 'footwear', { warmth: 1 });
    expect(violatedRules(outfit({ footwear: sandals }), req(), ctx)).toContain('warmth_band');
  });

  it('rejects hot-weather sandals on a mild autumn day (50-65°F)', () => {
    const sandals = item('strappy-sandals', 'footwear', { warmth: 1 });
    expect(violatedRules(outfit({ footwear: sandals }), req({ warmth: [2, 4] }), ctx)).toContain('warmth_band');
  });

  it('allows sandals on a warm day', () => {
    const sandals = item('strappy-sandals', 'footwear', { warmth: 1 });
    const core = [item('tee', 'tops', { warmth: 1 }), item('skirt', 'bottoms', { warmth: 2 })];
    expect(violatedRules(outfit({ core, footwear: sandals }), req({ warmth: [1, 3] }), ctx)).not.toContain('warmth_band');
  });

  it('allows shoes one level outside the band (loafers on a cold day)', () => {
    const loafers = item('loafers', 'footwear', { warmth: 2 });
    expect(violatedRules(outfit({ footwear: loafers }), req(), ctx)).not.toContain('warmth_band');
  });

  it('rejects deep-winter boots on a hot day', () => {
    const hot = req({ warmth: [1, 2] });
    const core = [item('tee', 'tops', { warmth: 1 }), item('shorts', 'bottoms', { warmth: 1 })];
    const boots = item('snow-boots', 'footwear', { warmth: 5 });
    expect(violatedRules(outfit({ core, footwear: boots }), hot, ctx)).toContain('warmth_band');
  });
});

describe('open-toe shoes', () => {
  const shoe = (name: string, subCategory: string, warmth: number, overrides: Record<string, unknown> | null = null) =>
    ({
      id: name,
      membership_id: 'm',
      is_favorite: false,
      name,
      image_url: 'https://example.test/x.jpg',
      source_type: 'search',
      category_type: 'footwear',
      attribute_overrides: overrides,
      style_attributes: { categorization: { status: 'complete', categoryType: 'footwear', detectedSubCategory: subCategory, stylist: { formality: 3, warmth } } },
    }) as unknown as SavedWardrobeItem;

  it('counts a sandal tagged warmer as hot-weather footwear', () => {
    const [i] = toEngineItems([shoe('Windee Knotted Platform Sandals', 'platform sandals', 2)], 'female');
    expect(i.attrs.warmth).toBe(1);
  });

  it('leaves closed shoes alone', () => {
    const [i] = toEngineItems([shoe('Heron Loafer', 'loafers', 4)], 'female');
    expect(i.attrs.warmth).toBe(4);
  });

  it('keeps the warmth the user set by hand', () => {
    const [i] = toEngineItems([shoe('Windee Knotted Platform Sandals', 'platform sandals', 2, { warmth: 3 })], 'female');
    expect(i.attrs.warmth).toBe(3);
  });
});

describe('outer layer formality', () => {
  it('rejects a casual shacket over a dressy dress', () => {
    const dress = item('pleated-dress', 'dresses', { formality: 4, formalityMax: 5 });
    const heels = item('heels', 'footwear', { formality: 4, formalityMax: 5, warmth: 3 });
    const shacket = item('plaid-shacket', 'outerwear', { formality: 2 });
    const o = outfit({ core: [dress], footwear: heels, outerwear: shacket });
    expect(violatedRules(o, req({ formality: [2, 4] }), ctx)).toContain('formality_spread');
  });

  it('allows a blazer over a dressy dress', () => {
    const dress = item('pleated-dress', 'dresses', { formality: 4, formalityMax: 5 });
    const heels = item('heels', 'footwear', { formality: 4, formalityMax: 5, warmth: 3 });
    const blazer = item('blazer', 'outerwear', { formality: 4 });
    const o = outfit({ core: [dress], footwear: heels, outerwear: blazer });
    expect(violatedRules(o, req({ formality: [2, 4] }), ctx)).not.toContain('formality_spread');
  });
});

describe('chooser details', () => {
  const saved = (categorization: Record<string, unknown>, description: string): SavedWardrobeItem =>
    ({
      id: 'lace-trousers',
      membership_id: 'm',
      is_favorite: false,
      name: 'Sheer Lace Mid-Rise Flared Trousers',
      image_url: 'https://example.test/x.jpg',
      source_type: 'search',
      category_type: 'bottoms',
      description,
      style_attributes: { categorization: { status: 'complete', categoryType: 'bottoms', stylist: { formality: 3, warmth: 2 }, ...categorization } },
    }) as unknown as SavedWardrobeItem;

  it('ignores a photo description of a different garment and uses the retailer copy', () => {
    const [i] = toEngineItems([saved(
      { detectedCategory: 'tops', detectedSubCategory: 'corset top', description: 'A black corset top with boning.' },
      'Sheer black lace flared trousers with a mid rise and a fitted thigh.',
    )], 'female');
    expect(i.details).toBe('Sheer black lace flared trousers with a mid rise and a fitted thigh.');
  });

  it('keeps the photo description when it describes the same kind of garment', () => {
    const [i] = toEngineItems([saved(
      { detectedCategory: 'bottoms', detectedSubCategory: 'flared trousers', description: 'Black sheer lace flared trousers.' },
      'Retailer copy about these trousers that is long enough.',
    )], 'female');
    expect(i.details).toBe('Black sheer lace flared trousers.');
  });
});

describe('outer layer choice keeps the outfit', () => {
  it('a dressy outfit on a cold day gets a layer that suits it, instead of being dropped', () => {
    const { generateCandidates } = require('../engine/candidates') as typeof import('../engine/candidates');
    const coldDressy = req({ formality: [3, 4], warmth: [3, 5], outerwearRequired: true });
    const dress = item('sweater-dress', 'dresses', { formality: 3, formalityMax: 4, warmth: 3 });
    const boots = item('dressy-boots', 'footwear', { formality: 4, warmth: 4 });
    // Three casual black layers echo the black outfit, so they fill the layer
    // shortlist first; each is too casual for the dressy boots. The fur jacket fits.
    const casual = ['puffer', 'fleece', 'shacket'].map(id =>
      item(id, 'outerwear', { formality: 2, formalityMax: 2, warmth: 5, colorFamily: 'black' }));
    const fur = item('fur-jacket', 'outerwear', { formality: 4, formalityMax: 5, warmth: 5, colorFamily: 'brown', isNeutral: true });
    const prefs = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() };
    const { candidates } = generateCandidates([dress, boots, ...casual, fur], coldDressy, prefs, { optionalLayers: false });
    const withDressAndBoots = candidates.filter(c => c.core[0].id === 'sweater-dress' && c.footwear.id === 'dressy-boots');
    expect(withDressAndBoots.length).toBeGreaterThan(0);
    for (const c of withDressAndBoots) {
      expect(violatedRules({ core: c.core, footwear: c.footwear, outerwear: c.outerwear, accessories: [] }, coldDressy, ctx)).toEqual([]);
    }
  });
});
