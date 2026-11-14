import { finishOutfit } from '../engine/finish';
import { gapRationale, templatedRationale } from '../engine/rationale';
import type { Candidate } from '../engine/candidates';
import type { EngineItem } from '../engine/engineItem';
import type { StylistPrefs } from '../engine/scoring';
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
  id: string,
  category: WardrobeCategory,
  attrs: Partial<StylistAttributes> = {},
  extra: Partial<EngineItem> = {},
): EngineItem => ({
  id,
  name: id,
  category,
  attrs: { ...ATTRS, ...attrs },
  styles: [],
  isBag: false,
  isHeel: false,
  ...extra,
});

const PREFS: StylistPrefs = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() };

const req = (over: Partial<DayRequirement> = {}): DayRequirement => ({
  date: '2026-11-18',
  formality: [3, 3],
  warmth: [2, 4],
  outerwearRequired: false,
  activity: 'everyday',
  modest: false,
  comfortFirst: false,
  label: 'Interview, 41°F',
  ...over,
});

const top = item('top', 'tops');
const bottom = item('bottom', 'bottoms');
const shoes = item('shoes', 'footwear');
const candidate: Candidate = {
  core: [top, bottom],
  footwear: shoes,
  score: 10,
  notes: [],
  signature: 'bottom|top',
};

describe('finishOutfit', () => {
  const coat = item('coat', 'outerwear', { warmth: 4 });
  const bagNear = item('bag-near', 'accessories', {}, { isBag: true });

  it('adds outerwear on a required day and none on a warm day', () => {
    const cold = finishOutfit(candidate, [top, bottom, shoes, coat], req({ outerwearRequired: true }), PREFS);
    expect(cold.outerwear?.id).toBe('coat');
    expect(cold.footwear).toBe(shoes);
    expect(cold.core).toBe(candidate.core);
    const warm = finishOutfit(candidate, [top, bottom, shoes, coat], req(), PREFS);
    expect(warm.outerwear).toBeUndefined();
  });

  it('adds no outerwear when none is eligible', () => {
    const weak = item('weak', 'outerwear', { warmth: 1 });
    const out = finishOutfit(candidate, [weak], req({ outerwearRequired: true }), PREFS);
    expect(out.outerwear).toBeUndefined();
  });

  it('picks outerwear closest in formality, then warmer, then id', () => {
    const far = item('a-far', 'outerwear', { warmth: 5, formality: 4 });
    const near = item('z-near', 'outerwear', { warmth: 3, formality: 3 });
    const nearWarmer = item('y-near-warm', 'outerwear', { warmth: 4, formality: 3 });
    const r = req({ outerwearRequired: true, warmth: [2, 3] });
    expect(finishOutfit(candidate, [far, near], r, PREFS).outerwear?.id).toBe('z-near');
    expect(finishOutfit(candidate, [far, near, nearWarmer], r, PREFS).outerwear?.id).toBe('y-near-warm');
  });

  it('adds at most one bag, closest formality, ties by id; ignores far bags', () => {
    const bagTie = item('a-bag', 'accessories', {}, { isBag: true });
    const bagFar = item('bag-far', 'accessories', { formality: 5 }, { isBag: true });
    const out = finishOutfit(candidate, [bagNear, bagTie, bagFar], req(), PREFS);
    expect(out.accessories.map(a => a.id)).toEqual(['a-bag']);
    const none = finishOutfit(candidate, [bagFar], req(), PREFS);
    expect(none.accessories).toEqual([]);
  });

  it('never adds athletic outerwear or a gym bag on an everyday day', () => {
    const runningJacket = item('running-jacket', 'outerwear', { warmth: 4, activity: 'athletic' });
    const gymBag = item('gym-bag', 'accessories', { activity: 'athletic' }, { isBag: true });
    const casual = finishOutfit(candidate, [runningJacket, gymBag], req({ outerwearRequired: true }), PREFS);
    expect(casual.outerwear).toBeUndefined();
    expect(casual.accessories).toEqual([]);
    const gym = finishOutfit(candidate, [runningJacket, gymBag], req({ outerwearRequired: true, activity: 'athletic' }), PREFS);
    expect(gym.outerwear?.id).toBe('running-jacket');
    expect(gym.accessories.map(a => a.id)).toEqual(['gym-bag']);
  });

  it('picks only among bags at the smallest formality distance, then rotates by uses, then id', () => {
    const clutch = item('clutch', 'accessories', { formality: 4 }, { isBag: true });
    const tote = item('tote', 'accessories', {}, { isBag: true });
    const shoulder = item('shoulder', 'accessories', {}, { isBag: true });
    const usedBags = new Map([['tote', 2]]);
    // The closer tote wins over a fresh but dressier clutch.
    expect(finishOutfit(candidate, [tote, clutch], req(), PREFS, { usedBags }).accessories.map(a => a.id)).toEqual(['tote']);
    expect(finishOutfit(candidate, [tote, shoulder, clutch], req(), PREFS, { usedBags }).accessories.map(a => a.id)).toEqual([
      'shoulder',
    ]);
    // A bag one level off is still used when it is the closest.
    expect(finishOutfit(candidate, [clutch], req(), PREFS).accessories.map(a => a.id)).toEqual(['clutch']);
    expect(finishOutfit(candidate, [tote, clutch], req(), PREFS).accessories.map(a => a.id)).toEqual(['tote']);
    const even = new Map([['tote', 1], ['clutch', 1]]);
    expect(finishOutfit(candidate, [tote, clutch], req(), PREFS, { usedBags: even }).accessories.map(a => a.id)).toEqual(['tote']);
  });

  it('a graphic tee and jeans on a day off never get an evening clutch', () => {
    const tee = item('tee', 'tops', { formality: 2, patternScale: 'bold' });
    const jeans = item('jeans', 'bottoms', { formality: 2, formalityMax: 5 });
    const casual: Candidate = { core: [tee, jeans], footwear: item('sneaker', 'footwear', { formality: 2 }), score: 1, notes: [], signature: 'jeans|tee' };
    const clutch = item('clutch', 'accessories', { formality: 3, formalityMax: 5 }, { isBag: true });
    const evening = item('evening-clutch', 'accessories', { formality: 5 }, { isBag: true });
    const shoulder = item('shoulder', 'accessories', { formality: 2, formalityMax: 5 }, { isBag: true });
    const dayOff = req({ formality: [2, 3] });
    const usedBags = new Map([['shoulder', 5]]);
    expect(finishOutfit(casual, [clutch, evening, shoulder], dayOff, PREFS, { usedBags }).accessories.map(a => a.id)).toEqual([
      'shoulder',
    ]);
    expect(finishOutfit(casual, [evening], dayOff, PREFS).accessories).toEqual([]);
  });

  it('rotates outerwear among pieces within one level, never to a far piece', () => {
    const trench = item('trench', 'outerwear', { warmth: 4 });
    const denim = item('denim', 'outerwear', { warmth: 3, formality: 2 });
    const fur = item('fur', 'outerwear', { warmth: 5, formality: 5 });
    const r = req({ outerwearRequired: true, warmth: [2, 4], formality: [3, 4] });
    const usedOuterwear = new Map([['trench', 1]]);
    expect(finishOutfit(candidate, [trench, denim, fur], r, PREFS, { usedOuterwear }).outerwear?.id).toBe('denim');
    expect(finishOutfit(candidate, [trench, denim, fur], r, PREFS).outerwear?.id).toBe('trench');
    const heavy = new Map([['trench', 3], ['denim', 3]]);
    expect(finishOutfit(candidate, [trench, denim, fur], r, PREFS, { usedOuterwear: heavy }).outerwear?.id).toBe('trench');
  });

  it('only fills gaps: keeps the outerwear and bag already in the candidate', () => {
    const trench = item('trench', 'outerwear', { warmth: 4 });
    const tote = item('tote', 'accessories', {}, { isBag: true });
    const assembled: Candidate = { ...candidate, outerwear: trench, bag: tote };
    const out = finishOutfit(assembled, [coat, bagNear, trench, tote], req({ outerwearRequired: true }), PREFS, {
      usedBags: new Map([['tote', 5]]),
      usedOuterwear: new Map([['trench', 5]]),
    });
    expect(out.outerwear?.id).toBe('trench');
    expect(out.accessories.map(a => a.id)).toEqual(['tote']);
    // A candidate without them still gets them filled in.
    const filled = finishOutfit(candidate, [coat, bagNear], req({ outerwearRequired: true }), PREFS);
    expect(filled.outerwear?.id).toBe('coat');
    expect(filled.accessories.map(a => a.id)).toEqual(['bag-near']);
  });

  it('does not add non-bag accessories', () => {
    const scarf = item('scarf', 'accessories');
    expect(finishOutfit(candidate, [scarf], req(), PREFS).accessories).toEqual([]);
  });
});

describe('templatedRationale', () => {
  const plain = { core: [top, bottom], footwear: shoes, accessories: [] };
  const layered = { ...plain, outerwear: item('coat', 'outerwear') };

  it('uses the first two notes', () => {
    expect(templatedRationale(plain, req(), ['fits the elegant look', 'matches your style', 'consistent dressiness'])).toBe(
      'Interview, 41°F: fits the elegant look and matches your style.',
    );
  });
  it('joins a fragment second note with a semicolon, a full clause with "and"', () => {
    expect(templatedRationale(plain, req(), ['the tote repeats the black of the jacket', 'a quiet neutral look'])).toBe(
      'Interview, 41°F: the tote repeats the black of the jacket; a quiet neutral look.',
    );
    expect(
      templatedRationale(plain, req(), ['the tote repeats the black of the jacket', 'the fitted top balances the relaxed jeans']),
    ).toBe('Interview, 41°F: the tote repeats the black of the jacket and the fitted top balances the relaxed jeans.');
  });
  it('uses one note alone', () => {
    expect(templatedRationale(plain, req(), ['matches your style'])).toBe('Interview, 41°F: matches your style.');
  });
  it('falls back to the label when notes are empty', () => {
    expect(templatedRationale(plain, req(), [])).toBe('Interview, 41°F.');
  });
  it('appends the cold sentence when the day needed outerwear', () => {
    const cold = req({ outerwearRequired: true });
    expect(templatedRationale(layered, cold, ['matches your style'])).toBe(
      'Interview, 41°F: matches your style. Layered for the cold.',
    );
    expect(templatedRationale(layered, cold, [])).toBe('Interview, 41°F. Layered for the cold.');
  });
  it('an optional layer on a mild day gets no cold sentence', () => {
    expect(templatedRationale(layered, req(), ['matches your style'])).toBe('Interview, 41°F: matches your style.');
  });
});

describe('gapRationale', () => {
  it('joins reasons', () => {
    expect(
      gapRationale([
        { slot: 'shoes', reason: 'no shoes at Business to Formal' },
        { slot: 'top', reason: 'no top at Business' },
      ]),
    ).toBe('Your wardrobe has no shoes at Business to Formal; no top at Business for this day. Add pieces or tap Find to complete it.');
  });
  it('handles an empty list', () => {
    expect(gapRationale([])).toBe('Your wardrobe has no complete outfit for this day. Add pieces or tap Find to complete it.');
  });
});
