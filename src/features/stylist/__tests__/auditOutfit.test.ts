import { auditOutfit, auditWeek } from '../audit/auditOutfit';
import type { DayRequirement, StylistAttributes, StylistItem, Violation } from '../types';
import type { WardrobeCategory } from '../../planner/types';

const DEFAULT_ATTRS: StylistAttributes = {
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

const item = (id: string, category: WardrobeCategory, attrs: Partial<StylistAttributes> = {}): StylistItem => ({
  id,
  name: id,
  category,
  attrs: { ...DEFAULT_ATTRS, ...attrs },
});

const ITEMS: StylistItem[] = [
  item('top1', 'tops'),
  item('top3', 'tops'),
  item('top4', 'tops', { formality: 4 }),
  item('teeF1', 'tops', { formality: 2 }),
  item('linenTopW1', 'tops', { warmth: 1 }),
  item('cropTopLow', 'tops', { coverage: 'low' }),
  item('bottom3', 'bottoms'),
  item('bottom4', 'bottoms', { formality: 4 }),
  item('bottom5', 'bottoms'),
  item('gymLeggings', 'bottoms', { activity: 'athletic', formality: 2 }),
  item('skirtF', 'bottoms', { effectiveGender: 'female' }),
  item('dress1', 'dresses'),
  item('suit1', 'outfit_set'),
  item('shoes1', 'footwear'),
  item('shoes3', 'footwear'),
  item('sneakersF2', 'footwear', { formality: 2 }),
  item('coat1', 'outerwear', { warmth: 4 }),
  item('bag1', 'accessories', { formality: 1 }),
];

const catalogOf = (items: StylistItem[]) => new Map(items.map(i => [i.id, i]));
const catalog = catalogOf(ITEMS);
const withoutOuterwear = catalogOf(ITEMS.filter(i => i.category !== 'outerwear'));

const requirement = (over: Partial<DayRequirement> = {}): DayRequirement => ({
  date: '2026-11-16',
  formality: [2, 4],
  warmth: [1, 5],
  outerwearRequired: false,
  activity: 'everyday',
  modest: false,
  comfortFirst: false,
  label: 'Test day',
  ...over,
});

const base = { requirement: requirement(), catalog, userGender: 'female' as const };
const reqFormality = (formality: DayRequirement['formality']) => ({ ...base, requirement: requirement({ formality }) });
const reqWarmth = (warmth: DayRequirement['warmth']) => ({ ...base, requirement: requirement({ warmth }) });
const reqOuterwear = () => ({ ...base, requirement: requirement({ outerwearRequired: true }) });
const reqModest = () => ({ ...base, requirement: requirement({ modest: true }) });

const codes = (violations: Violation[]) => violations.map(v => v.code);

describe('auditOutfit', () => {
  test('valid top + bottom + shoes has no violations', () => {
    expect(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3'], ...base })).toEqual([]);
  });

  test('composition: missing bottom', () => {
    expect(codes(auditOutfit({ itemIds: ['top1', 'shoes1'], ...base }))).toEqual(['composition']);
  });

  test('composition: dress plus top', () => {
    expect(codes(auditOutfit({ itemIds: ['dress1', 'top1', 'shoes1'], ...base }))).toEqual(['composition']);
  });

  test('composition: missing footwear', () => {
    expect(codes(auditOutfit({ itemIds: ['top3', 'bottom3'], ...base }))).toEqual(['composition']);
  });

  test('composition: duplicated core slot', () => {
    expect(codes(auditOutfit({ itemIds: ['top3', 'top1', 'bottom3', 'shoes3'], ...base }))).toEqual(['composition']);
  });

  test('composition: two pairs of footwear', () => {
    expect(codes(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3', 'shoes1'], ...base }))).toEqual(['composition']);
  });

  test('composition: a set may be worn over one top', () => {
    expect(auditOutfit({ itemIds: ['suit1', 'top3', 'shoes3'], ...base })).toEqual([]);
    expect(codes(auditOutfit({ itemIds: ['suit1', 'bottom3', 'shoes3'], ...base }))).toEqual(['composition']);
  });

  test('gender: opposite-gender item for a male user', () => {
    expect(codes(auditOutfit({ itemIds: ['skirtF', 'top1', 'shoes1'], ...base, userGender: 'male' }))).toEqual([
      'gender',
    ]);
  });

  test('gender: never fires for an unset gender', () => {
    expect(codes(auditOutfit({ itemIds: ['skirtF', 'top1', 'shoes1'], ...base, userGender: null }))).toEqual([]);
  });

  test('formality_band: items below the band', () => {
    expect(codes(auditOutfit({ itemIds: ['teeF1', 'bottom3', 'shoes3'], ...reqFormality([4, 5]) }))).toContain(
      'formality_band',
    );
  });

  test('formality_band ignores accessories', () => {
    expect(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3', 'bag1'], ...reqFormality([3, 3]) })).toEqual([]);
  });

  test('formality_spread: sneakers with business pieces', () => {
    expect(codes(auditOutfit({ itemIds: ['top4', 'bottom4', 'sneakersF2'], ...reqFormality([2, 4]) }))).toEqual([
      'formality_spread',
    ]);
  });

  test('warmth_band: linen top on a cold day', () => {
    expect(codes(auditOutfit({ itemIds: ['linenTopW1', 'bottom3', 'shoes3'], ...reqWarmth([3, 5]) }))).toEqual([
      'warmth_band',
    ]);
  });

  test('outerwear_required when eligible outerwear exists', () => {
    expect(codes(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3'], ...reqOuterwear() }))).toEqual([
      'outerwear_required',
    ]);
    expect(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3', 'coat1'], ...reqOuterwear() })).toEqual([]);
  });

  test('outerwear_required is an honest gap when none is owned', () => {
    expect(
      codes(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3'], ...reqOuterwear(), catalog: withoutOuterwear })),
    ).toEqual([]);
  });

  test('athletic outerwear does not count as available on an everyday day', () => {
    const runningJacket = item('runJacket', 'outerwear', { warmth: 4, activity: 'athletic' });
    const onlyAthletic = catalogOf([...ITEMS.filter(i => i.category !== 'outerwear'), runningJacket]);
    expect(
      codes(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3'], ...reqOuterwear(), catalog: onlyAthletic })),
    ).toEqual([]);
    const athleticDay = requirement({ outerwearRequired: true, activity: 'athletic' });
    expect(
      codes(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3'], requirement: athleticDay, catalog: onlyAthletic, userGender: 'female' })),
    ).toEqual(['outerwear_required']);
  });

  test('outerwear far below the day’s dressiness does not count as available', () => {
    const puffer = item('puffer2', 'outerwear', { warmth: 5, formality: 2 });
    const onlyPuffer = catalogOf([...ITEMS.filter(i => i.category !== 'outerwear'), puffer]);
    const formalCold = requirement({ formality: [4, 5], warmth: [3, 5], outerwearRequired: true });
    expect(
      auditOutfit({ itemIds: ['top4', 'bottom4', 'shoes3'], requirement: formalCold, catalog: onlyPuffer, userGender: 'female' }),
    ).toEqual(expect.not.arrayContaining([expect.objectContaining({ code: 'outerwear_required' })]));
    const smartCold = requirement({ formality: [3, 3], warmth: [3, 5], outerwearRequired: true });
    expect(
      codes(auditOutfit({ itemIds: ['top3', 'bottom3', 'shoes3'], requirement: smartCold, catalog: onlyPuffer, userGender: 'female' })),
    ).toEqual(['outerwear_required']);
  });

  test('activity: gym leggings on an everyday day', () => {
    expect(codes(auditOutfit({ itemIds: ['gymLeggings', 'top3', 'shoes3'], ...base }))).toEqual(['activity']);
  });

  test('modesty: low-coverage top on a modest day', () => {
    expect(codes(auditOutfit({ itemIds: ['cropTopLow', 'bottom3', 'shoes3'], ...reqModest() }))).toEqual(['modesty']);
  });

  test('ownership: unknown id is reported, not thrown, then dropped', () => {
    expect(codes(auditOutfit({ itemIds: ['ghost', 'bottom3', 'shoes3'], ...base }))).toEqual([
      'ownership',
      'composition',
    ]);
  });

  test('an empty outfit is an honest gap', () => {
    expect(auditOutfit({ itemIds: [], ...base })).toEqual([]);
  });

  test('a skipped uniform day with no items has no violations', () => {
    expect(auditOutfit({ itemIds: [], ...base, requirement: requirement({ skip: 'uniform' }) })).toEqual([]);
  });
});

describe('auditWeek rotation', () => {
  const dates = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];
  const weekItems = [
    ...ITEMS,
    ...dates.map((_, i) => item(`wTop${i}`, 'tops')),
    ...dates.map((_, i) => item(`wBottom${i}`, 'bottoms')),
  ];
  const weekBase = { catalog: catalogOf(weekItems), userGender: 'female' as const };
  const day = (date: string, itemIds: string[]) => ({ date, itemIds, requirement: requirement({ date }) });

  const threeDaysSameTop = [
    day(dates[0], ['top3', 'bottom3', 'shoes3']),
    day(dates[1], ['top3', 'bottom4', 'shoes3']),
    day(dates[2], ['top3', 'bottom5', 'shoes3']),
  ].map(d => ({ ...d, requirement: requirement({ date: d.date, formality: [2, 4] }) }));
  const twoIdenticalOutfits = [day(dates[0], ['top3', 'bottom3', 'shoes3']), day(dates[1], ['top3', 'bottom3', 'shoes3'])];
  const sameShoesAllWeek = dates.map((date, i) => day(date, [`wTop${i}`, `wBottom${i}`, 'shoes3']));

  test('a top used three times breaks rotation once', () => {
    expect(codes(auditWeek({ days: threeDaysSameTop, ...weekBase }))).toEqual(['rotation']);
  });

  test('an identical core outfit repeated breaks rotation', () => {
    expect(codes(auditWeek({ days: twoIdenticalOutfits, ...weekBase }))).toEqual(['rotation']);
  });

  test('per-category caps: a bottom three times is fine, four times breaks rotation', () => {
    const bottomDays = (n: number) => dates.slice(0, n).map((date, i) => day(date, [`wTop${i}`, 'wBottom0', 'shoes3']));
    expect(codes(auditWeek({ days: bottomDays(3), ...weekBase }))).toEqual([]);
    expect(codes(auditWeek({ days: bottomDays(4), ...weekBase }))).toEqual(['rotation']);
  });

  test('per-category caps: a dress or a set three times breaks rotation', () => {
    const extra = [...weekItems, item('wDress', 'dresses'), item('wSet', 'outfit_set')];
    const catalog = catalogOf(extra);
    // A lone dress also repeats its signature each day; the cap adds one more on day three.
    const dressDays = dates.slice(0, 3).map(date => day(date, ['wDress', 'shoes3']));
    const dressViolations = auditWeek({ days: dressDays, catalog, userGender: 'female' });
    expect(dressViolations.filter(v => v.detail.includes('used 3 times'))).toHaveLength(1);
    expect(dressViolations.filter(v => v.detail.includes('used 2 times'))).toHaveLength(0);
    const setDays = dates.slice(0, 3).map((date, i) => day(date, ['wSet', `wTop${i}`, 'shoes3']));
    expect(codes(auditWeek({ days: setDays, catalog, userGender: 'female' }))).toEqual(['rotation']);
  });

  test('footwear may repeat all week', () => {
    expect(codes(auditWeek({ days: sameShoesAllWeek, ...weekBase }))).toEqual([]);
  });

  test('per-day violations are included and dated', () => {
    const v = auditWeek({ days: [day(dates[3], ['top1', 'shoes1'])], ...weekBase });
    expect(v).toEqual([expect.objectContaining({ code: 'composition', date: dates[3] })]);
  });
});

describe('formality ranges', () => {
  const ranged = [
    item('jeansR', 'bottoms', { formality: 2, formalityMax: 5 }),
    item('teeR', 'tops', { formality: 2 }),
    item('blouseR', 'tops', { formality: 4 }),
    item('bootsR', 'footwear', { formality: 2, formalityMax: 5 }),
    item('pumpsR', 'footwear', { formality: 3, formalityMax: 5 }),
  ];
  const rangedCatalog = catalogOf(ranged);
  const audit = (itemIds: string[], formality: DayRequirement['formality']) =>
    codes(auditOutfit({ itemIds, requirement: requirement({ formality }), catalog: rangedCatalog, userGender: 'female' }));

  test('a versatile item passes any band its range overlaps', () => {
    expect(audit(['teeR', 'jeansR', 'bootsR'], [2, 3])).toEqual([]);
    expect(audit(['blouseR', 'jeansR', 'pumpsR'], [4, 5])).toEqual([]);
  });

  test('a range that misses the band is still a band violation', () => {
    expect(audit(['teeR', 'jeansR', 'pumpsR'], [1, 2])).toEqual(['formality_band']);
  });

  test('spread uses levels clamped into the band', () => {
    // On a 2-4 day the jeans and boots count as 2, the blouse as 4.
    expect(audit(['blouseR', 'jeansR', 'bootsR'], [2, 4])).toEqual(['formality_spread']);
  });

  test('outerwear with a range overlapping the band plus or minus one counts as eligible', () => {
    const items = [...ranged, item('leatherR', 'outerwear', { warmth: 4, formality: 2, formalityMax: 5 })];
    const v = auditOutfit({
      itemIds: ['blouseR', 'jeansR', 'pumpsR'],
      requirement: requirement({ formality: [5, 5], outerwearRequired: true }),
      catalog: catalogOf(items),
      userGender: 'female',
    });
    expect(codes(v)).toContain('outerwear_required');
  });
});
