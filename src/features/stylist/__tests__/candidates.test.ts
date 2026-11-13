import { generateCandidates } from '../engine/candidates';
import { recipeOf } from '../engine/recipes';
import { violatedRules } from '../engine/hardRules';
import type { EngineItem } from '../engine/engineItem';
import type { StylistPrefs } from '../engine/scoring';
import { buildDayRequirement } from '../dayRequirements';
import { getFixtureWardrobe } from '../__evals__/fixtures/wardrobes';
import type { DayRequirement, StylistAttributes } from '../types';
import type { WardrobeCategory, WeeklyPlanningContext } from '../../planner/types';

const PREFS: StylistPrefs = {
  preferredStyles: [],
  favoriteColors: [],
  avoidColors: [],
  recentlyWornIds: new Set(),
};

const engineItems = (id: Parameters<typeof getFixtureWardrobe>[0]): EngineItem[] =>
  [...getFixtureWardrobe(id).truth.values()].map(s => ({ ...s, styles: [], isBag: false, isHeel: false }));

const ctx = (over: Partial<WeeklyPlanningContext>): WeeklyPlanningContext => ({
  events: [],
  travel: [],
  special: [],
  ...over,
});

const MON = '2026-11-16';
const WED = '2026-11-18';
const COLD = { tempHighF: 45, tempLowF: 35, chanceOfRain: 10, condition: 'Cloudy' };

const interviewDay = () =>
  buildDayRequirement(ctx({ noWork: true, events: [{ type: 'interview', days: ['wed'] }] }), WED, COLD);

describe('generateCandidates', () => {
  const female = engineItems('female-full');

  it('interview day yields candidates that all pass the hard rules', () => {
    const req = interviewDay();
    const { candidates } = generateCandidates(female, req, PREFS);
    expect(candidates.length).toBeGreaterThanOrEqual(1);
    for (const c of candidates) {
      expect(violatedRules({ core: c.core, footwear: c.footwear, accessories: [] }, req, { eligibleOuterwearExists: false })).toEqual([]);
      expect(c.signature).toBe(c.core.map(i => i.id).sort().join('|'));
    }
  });

  it('is deterministic and sorted by score then signature', () => {
    const req = interviewDay();
    const a = generateCandidates(female, req, PREFS);
    const b = generateCandidates(female, req, PREFS);
    expect(a).toEqual(b);
    const c = a.candidates;
    const before = (x: (typeof c)[number], y: (typeof c)[number]) =>
      x.score > y.score ||
      (x.score === y.score &&
        (x.signature < y.signature || (x.signature === y.signature && x.footwear.id < y.footwear.id)));
    for (let i = 1; i < c.length; i++) {
      expect(before(c[i - 1], c[i])).toBe(true);
    }
  });

  it('keeps up to three footwear options per core, each its own candidate, best first', () => {
    const at = (id: string, category: WardrobeCategory, attrs: Partial<StylistAttributes> = {}): EngineItem => ({
      id,
      name: id,
      category,
      attrs: { ...female[0].attrs, formality: 3, warmth: 3, isNeutral: true, patternScale: 'solid', activity: 'everyday', ...attrs },
      styles: [],
      isBag: false,
      isHeel: false,
    });
    const req: DayRequirement = {
      date: MON, formality: [3, 3], warmth: [1, 5], outerwearRequired: false, activity: 'everyday',
      modest: false, comfortFirst: false, label: 'Test',
    };
    const items = [
      at('t', 'tops'),
      at('b', 'bottoms'),
      at('s1', 'footwear'),
      at('s2', 'footwear'),
      // A red shoe resolves as a statement piece, as the heuristics would mark it.
      at('s3', 'footwear', { isNeutral: false, colorFamily: 'red', statement: true }),
      at('s4', 'footwear', { isNeutral: false, colorFamily: 'red', patternScale: 'bold' }),
      at('s5', 'footwear', { formality: 5 }),
    ];
    const { candidates } = generateCandidates(items, req, PREFS);
    expect(candidates.map(c => c.signature)).toEqual(['b|t', 'b|t', 'b|t']);
    expect(candidates.map(c => c.footwear.id)).toEqual(['s1', 's2', 's3']);
    expect(candidates[0].score).toBeGreaterThanOrEqual(candidates[2].score);
  });

  it('tags each candidate with the recipe it satisfies', () => {
    const req = interviewDay();
    const { candidates } = generateCandidates(female, req, PREFS);
    for (const c of candidates) {
      expect(c.recipe).toBe(recipeOf({ core: c.core, footwear: c.footwear, accessories: [] }));
    }
  });

  it('keep limits the result', () => {
    const req = buildDayRequirement(ctx({}), MON, { ...COLD, tempHighF: 68, tempLowF: 55 });
    expect(generateCandidates(female, req, PREFS, { keep: 3 }).candidates).toHaveLength(3);
  });

  it('sparse wardrobe on a formal day: no candidates and a Formal gap', () => {
    const req = buildDayRequirement(ctx({ noWork: true, events: [{ type: 'wedding-party', days: ['wed'] }] }), WED, COLD);
    const r = generateCandidates(engineItems('female-sparse'), req, PREFS);
    expect(r.candidates).toEqual([]);
    expect(r.gaps.length).toBeGreaterThan(0);
    expect(r.gaps.some(g => g.reason.includes('Formal'))).toBe(true);
  });

  it('uniform day returns nothing and no gaps', () => {
    const req = buildDayRequirement(ctx({ workdays: ['mon'], dressCode: 'uniform' }), MON, COLD);
    expect(req.skip).toBe('uniform');
    expect(generateCandidates(female, req, PREFS)).toEqual({ candidates: [], gaps: [] });
  });
});

describe('gap wording', () => {
  const ATTRS: StylistAttributes = {
    formality: 3, warmth: 3, colorFamily: 'black', colorValue: 'dark', isNeutral: true,
    patternScale: 'solid', statement: false, coverage: 'medium', activity: 'everyday',
    effectiveGender: 'unisex', source: 'heuristic',
  };
  const it_ = (id: string, category: WardrobeCategory, attrs: Partial<StylistAttributes> = {}): EngineItem => ({
    id, name: id, category, attrs: { ...ATTRS, ...attrs }, styles: [], isBag: false, isHeel: false,
  });
  const REQ = (over: Partial<DayRequirement>): DayRequirement => ({
    date: MON, formality: [3, 3], warmth: [1, 5], outerwearRequired: false, activity: 'everyday',
    modest: false, comfortFirst: false, label: 'Test', ...over,
  });

  it('names missing shoes and bottoms', () => {
    const r = generateCandidates([it_('t', 'tops')], REQ({}), PREFS);
    expect(r.candidates).toEqual([]);
    expect(r.gaps.map(g => g.reason)).toEqual(['no bottoms at Smart casual', 'no shoes at Smart casual']);
    expect(r.gaps.map(g => g.slot)).toEqual(['bottoms', 'shoes']);
  });

  it('names tops, and the business band', () => {
    const r = generateCandidates([it_('b', 'bottoms', { formality: 4 }), it_('s', 'footwear', { formality: 4 })], REQ({ formality: [4, 5] }), PREFS);
    expect(r.gaps.map(g => g.reason)).toEqual(['no tops at Business to Formal']);
  });

  it('says warm enough / light enough when warmth is the blocker', () => {
    const items = [it_('t', 'tops', { warmth: 1 }), it_('b', 'bottoms'), it_('s', 'footwear')];
    const cold = generateCandidates(items, REQ({ warmth: [4, 5] }), PREFS);
    expect(cold.gaps.map(g => g.reason)).toContain('no tops warm enough at Smart casual');
    const hot = generateCandidates([it_('t', 'tops', { warmth: 5 }), it_('b', 'bottoms'), it_('s', 'footwear')], REQ({ warmth: [1, 2] }), PREFS);
    expect(hot.gaps.map(g => g.reason)).toContain('no tops light enough at Smart casual');
  });

  it('reports outfit gap when every slot has items but nothing pairs', () => {
    const items = [it_('t', 'tops', { formality: 3 }), it_('b', 'bottoms', { formality: 3 }), it_('s', 'footwear', { formality: 5 })];
    const r = generateCandidates(items, REQ({ formality: [3, 5] }), PREFS);
    expect(r.gaps).toEqual([{ slot: 'outfit', reason: 'nothing that pairs at Smart casual to Formal' }]);
  });
});
