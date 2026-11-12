import { auditOutfit } from '../audit/auditOutfit';
import { eligibleOuterwear, violatedRules } from '../engine/hardRules';
import { toEngineItems, type EngineItem, type Outfit } from '../engine/engineItem';
import { resolveStyleId } from '../../style/styleOntology';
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

const REQ: DayRequirement = {
  date: '2026-11-16',
  formality: [3, 3],
  warmth: [2, 4],
  outerwearRequired: false,
  activity: 'everyday',
  modest: false,
  comfortFirst: false,
  label: 'Test',
};

const outfit = (o: Partial<Outfit> = {}): Outfit => ({
  core: [item('top', 'tops'), item('bottom', 'bottoms')],
  footwear: item('shoes', 'footwear'),
  accessories: [],
  ...o,
});

const run = (o: Outfit, req: Partial<DayRequirement> = {}, eligibleOuterwearExists = false) =>
  violatedRules(o, { ...REQ, ...req }, { eligibleOuterwearExists });

describe('violatedRules', () => {
  it('passes a valid top + bottom + shoes outfit', () => {
    expect(run(outfit())).toEqual([]);
  });

  it('accepts a dress, and a set worn over at most one top', () => {
    expect(run(outfit({ core: [item('d', 'dresses')] }))).toEqual([]);
    expect(run(outfit({ core: [item('s', 'outfit_set')] }))).toEqual([]);
    expect(run(outfit({ core: [item('s', 'outfit_set'), item('t', 'tops')] }))).toEqual([]);
  });

  it('flags composition problems', () => {
    expect(run(outfit({ core: [item('t', 'tops')] }))).toEqual(['composition']);
    expect(run(outfit({ core: [item('t', 'tops'), item('t2', 'tops'), item('b', 'bottoms')] }))).toEqual(['composition']);
    expect(run(outfit({ core: [item('s', 'outfit_set'), item('t', 'tops'), item('t2', 'tops')] }))).toEqual(['composition']);
    expect(run(outfit({ core: [item('d', 'dresses'), item('t', 'tops')] }))).toEqual(['composition']);
    expect(run(outfit({ footwear: null }))).toEqual(['composition']);
  });

  it('flags formality outside the band, on footwear too', () => {
    expect(run(outfit({ core: [item('t', 'tops', { formality: 4 }), item('b', 'bottoms', { formality: 4 })] }))).toContain(
      'formality_band',
    );
    expect(run(outfit({ footwear: item('s', 'footwear', { formality: 2 }) }))).toContain('formality_band');
  });

  it('flags formality spread above 1', () => {
    const result = run(
      outfit({ core: [item('t', 'tops', { formality: 2 }), item('b', 'bottoms', { formality: 4 })] }),
      { formality: [2, 4] },
    );
    expect(result).toEqual(['formality_spread']);
  });

  it('flags warmth outside the band on core only', () => {
    expect(run(outfit({ core: [item('t', 'tops', { warmth: 1 }), item('b', 'bottoms')] }))).toEqual(['warmth_band']);
    expect(run(outfit({ footwear: item('s', 'footwear', { warmth: 1 }) }))).toEqual([]);
  });

  it('flags missing outerwear only when an eligible piece exists', () => {
    expect(run(outfit(), { outerwearRequired: true }, true)).toEqual(['outerwear_required']);
    expect(run(outfit(), { outerwearRequired: true }, false)).toEqual([]);
    expect(run(outfit({ outerwear: item('coat', 'outerwear', { warmth: 4 }) }), { outerwearRequired: true }, true)).toEqual([]);
  });

  it('flags non-everyday wear on everyday days, accessories included', () => {
    expect(run(outfit({ core: [item('t', 'tops'), item('g', 'bottoms', { activity: 'athletic' })] }))).toEqual(['activity']);
    expect(run(outfit({ accessories: [item('a', 'accessories', { activity: 'swim' })] }))).toEqual(['activity']);
    expect(
      run(outfit({ core: [item('t', 'tops'), item('g', 'bottoms', { activity: 'athletic' })] }), { activity: 'athletic' }),
    ).toEqual([]);
  });

  it('flags low-coverage core items on modest days', () => {
    expect(run(outfit({ core: [item('t', 'tops', { coverage: 'low' }), item('b', 'bottoms')] }), { modest: true })).toEqual([
      'modesty',
    ]);
    expect(run(outfit({ core: [item('t', 'tops', { coverage: 'low' }), item('b', 'bottoms')] }))).toEqual([]);
  });

  it('returns codes in a fixed order without duplicates', () => {
    const result = run(
      outfit({
        core: [item('t', 'tops', { formality: 5, warmth: 1, coverage: 'low', activity: 'athletic' }), item('t2', 'tops', { formality: 5, warmth: 1 })],
        footwear: null,
      }),
      { modest: true, outerwearRequired: true },
      true,
    );
    expect(result).toEqual(['composition', 'formality_band', 'warmth_band', 'outerwear_required', 'activity', 'modesty']);
  });

  it('agrees with the independent auditor on the same outfit', () => {
    const cases: Array<[Outfit, Partial<DayRequirement>]> = [
      [outfit(), {}],
      [outfit({ footwear: null }), {}],
      [outfit({ core: [item('t', 'tops', { warmth: 1 }), item('b', 'bottoms')] }), {}],
      [outfit({ core: [item('t', 'tops', { coverage: 'low' }), item('b', 'bottoms')] }), { modest: true }],
      [outfit({ core: [item('s', 'outfit_set'), item('t', 'tops')] }), {}],
      [outfit({ outerwear: item('coat', 'outerwear', { warmth: 4 }) }), { outerwearRequired: true }],
      [outfit({ outerwear: item('run', 'outerwear', { warmth: 4, activity: 'athletic' }) }), { outerwearRequired: true }],
      [outfit({ accessories: [item('bag', 'accessories')] }), {}],
      [outfit({ accessories: [item('gymbag', 'accessories', { activity: 'athletic' })] }), {}],
      [
        outfit({
          outerwear: item('coat', 'outerwear', { warmth: 4 }),
          accessories: [item('bag', 'accessories', { formality: 1 })],
        }),
        { outerwearRequired: true },
      ],
    ];
    for (const [o, reqPart] of cases) {
      const req = { ...REQ, ...reqPart };
      const all = [...o.core, ...(o.footwear ? [o.footwear] : []), ...(o.outerwear ? [o.outerwear] : []), ...o.accessories];
      const catalog = new Map(all.map(i => [i.id, i]));
      const audited = auditOutfit({ itemIds: all.map(i => i.id), requirement: req, catalog, userGender: null }).map(v => v.code);
      const eligibleOuterwearExists = eligibleOuterwear([...catalog.values()], req).length > 0;
      expect([...new Set(audited)].sort()).toEqual([...violatedRules(o, req, { eligibleOuterwearExists })].sort());
    }
    // Missing outerwear: both agree only athletic-everyday-ineligible outerwear is an honest gap.
    const owned = outfit();
    for (const wardrobeCoat of [item('coat', 'outerwear', { warmth: 4 }), item('run', 'outerwear', { warmth: 4, activity: 'athletic' })]) {
      const req = { ...REQ, outerwearRequired: true };
      const all = [...owned.core, owned.footwear!];
      const catalog = new Map([...all, wardrobeCoat].map(i => [i.id, i]));
      const audited = auditOutfit({ itemIds: all.map(i => i.id), requirement: req, catalog, userGender: null }).map(v => v.code);
      const eligibleOuterwearExists = eligibleOuterwear([...catalog.values()], req).length > 0;
      expect([...new Set(audited)].sort()).toEqual([...violatedRules(owned, req, { eligibleOuterwearExists })].sort());
    }
  });
});

describe('eligibleOuterwear', () => {
  const coat = item('coat', 'outerwear', { warmth: 4, formality: 3 });
  const linenBlazer = item('linen', 'outerwear', { warmth: 2, formality: 4 });
  const formalCoat = item('formal', 'outerwear', { warmth: 5, formality: 5 });
  const top = item('top', 'tops', { warmth: 5 });

  it('excludes a linen blazer (warmth 2) on a 3-5 day', () => {
    const ids = eligibleOuterwear([coat, linenBlazer, top], { ...REQ, warmth: [3, 5] }).map(i => i.id);
    expect(ids).toEqual(['coat']);
  });

  it('excludes non-everyday outerwear on an everyday day only', () => {
    const runningJacket = item('run', 'outerwear', { warmth: 4, activity: 'athletic' });
    expect(eligibleOuterwear([runningJacket, coat], REQ).map(i => i.id)).toEqual(['coat']);
    expect(eligibleOuterwear([runningJacket], { ...REQ, activity: 'athletic' }).map(i => i.id)).toEqual(['run']);
  });

  it('limits formality to the band plus or minus one', () => {
    expect(eligibleOuterwear([formalCoat], { ...REQ, formality: [3, 3] })).toEqual([]);
    expect(eligibleOuterwear([formalCoat], { ...REQ, formality: [4, 4] }).map(i => i.id)).toEqual(['formal']);
  });
});

describe('toEngineItems', () => {
  const saved = (over: Partial<SavedWardrobeItem> & { id: string; name: string }): SavedWardrobeItem =>
    ({
      membership_id: `m-${over.id}`,
      is_favorite: false,
      image_url: 'img.jpg',
      source_type: 'user_upload',
      category_type: 'tops',
      gender_target: 'unisex',
      ...over,
    }) as SavedWardrobeItem;

  const wardrobe = [
    saved({ id: 'm1', name: 'Mens shirt', gender_target: 'male' }),
    saved({ id: 'f1', name: 'Womens blouse', gender_target: 'female' }),
    saved({ id: 'u1', name: 'Plain tee' }),
  ];

  it('drops opposite-gender items for a male user and keeps everything for null', () => {
    expect(toEngineItems(wardrobe, 'male').map(i => i.id).sort()).toEqual(['m1', 'u1']);
    expect(toEngineItems(wardrobe, 'female').map(i => i.id).sort()).toEqual(['f1', 'u1']);
    expect(toEngineItems(wardrobe, null)).toHaveLength(3);
  });

  it('derives image, brand, bag and heel flags', () => {
    const [flat] = toEngineItems([saved({ id: 'a', name: 'Tee', flat_lay_url: 'flat.jpg', brand: 'B1', brand_override: 'B2' })], null);
    expect(flat.image).toBe('flat.jpg');
    expect(flat.brand).toBe('B2');
    const [bag] = toEngineItems([saved({ id: 'b', name: 'Leather Tote Bag', category_type: 'accessories' })], null);
    expect(bag.isBag).toBe(true);
    const [heel] = toEngineItems([saved({ id: 'h', name: 'Black Stiletto Pumps', category_type: 'footwear' })], null);
    expect(heel.isHeel).toBe(true);
    const [flatShoe] = toEngineItems([saved({ id: 'c', name: 'Canvas Sneakers', category_type: 'footwear' })], null);
    expect(flatShoe.isHeel).toBe(false);
  });

  it('maps stored styles to ontology ids and drops unknown ones', () => {
    const [it1] = toEngineItems(
      [saved({ id: 's', name: 'Tee', style_attributes: { categorization: { styles: ['minimalist', 'zzzz-not-a-style'] } } })],
      null,
    );
    expect(it1.styles).toEqual([resolveStyleId('minimalist')]);
    expect(it1.styles[0]).toBeTruthy();
  });
});
