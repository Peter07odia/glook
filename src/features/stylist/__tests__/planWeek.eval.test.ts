import { auditWeek } from '../audit/auditOutfit';
import { buildDayRequirement } from '../dayRequirements';
import { EVAL_SCENARIOS, weekDates, type EvalScenario } from '../__evals__/scenarios';
import { formatEvalReport, runEval, type PlannerUnderTest } from '../__evals__/runEval';
import { getFixtureWardrobe, type FixtureWardrobe } from '../__evals__/fixtures/wardrobes';
import { planDay, planWeek, type PlanWeekInput } from '../engine/planWeek';
import type { ChooserGenerate } from '../engine/chooser';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { PlannedOutfit, WeeklyPlanDraftDay } from '../../planner/types';

const CORE = new Set(['tops', 'bottoms', 'dresses', 'outfit_set']);

const withTruthAsModel = (w: FixtureWardrobe): SavedWardrobeItem[] =>
  w.items.map(i => ({
    ...i,
    style_attributes: {
      ...i.style_attributes,
      categorization: {
        ...i.style_attributes?.categorization,
        stylist: { ...w.truth.get(i.id)!.attrs, confidence: 1 },
      },
    },
  })) as SavedWardrobeItem[];

const toInput = (
  scenario: EvalScenario,
  items: SavedWardrobeItem[],
  userGender: 'male' | 'female' | null,
): PlanWeekInput => ({
  wardrobeItems: items,
  userGender,
  context: scenario.context,
  dates: weekDates(scenario.startDate),
  forecastByDate: scenario.weather,
  prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() },
});

const toEvalDays = (days: WeeklyPlanDraftDay[]) =>
  days.map(d => ({ date: d.date, itemIds: d.outfit.items.map(i => i.wardrobeItemId!) }));

const truthPlanner: PlannerUnderTest = async (s, w) =>
  toEvalDays((await planWeek(toInput(s, withTruthAsModel(w), w.userGender))).days);

const heuristicPlanner: PlannerUnderTest = async (s, w) =>
  toEvalDays((await planWeek(toInput(s, w.items, w.userGender))).days);

const scenario = (id: string) => EVAL_SCENARIOS.find(s => s.id === id)!;

const coreSignature = (outfit: PlannedOutfit) =>
  outfit.items
    .filter(i => i.category && CORE.has(i.category))
    .map(i => i.wardrobeItemId ?? i.id)
    .sort()
    .join('|');

describe('zero-violation gate', () => {
  test('engine with accurate attributes: zero hard-rule violations on all 12 scenarios', async () => {
    const report = await runEval(truthPlanner);
    console.log(`Truth attributes:\n${formatEvalReport(report)}`);
    expect(report.totalViolations).toBe(0);
  });

  test('full wardrobes plan every non-skipped day', async () => {
    const report = await runEval(truthPlanner, [scenario('f-office-cold'), scenario('m-office-pro')]);
    expect(report.scenarios.map(s => s.gapDays)).toEqual([0, 0]);
  });

  test('engine with heuristic-only attributes: report violations', async () => {
    const report = await runEval(heuristicPlanner);
    console.log(`Heuristic attributes:\n${formatEvalReport(report)}`);
    expect(report.totalViolations).toBeLessThanOrEqual(8);
  });
});

describe('planWeek', () => {
  const s = scenario('f-office-cold');
  const w = getFixtureWardrobe('female-full');
  const input = () => toInput(s, withTruthAsModel(w), w.userGender);

  test('returns one day per input date, in order, with the engine guide version', async () => {
    const draft = await planWeek(input());
    expect(draft.guideVersion).toBe('stylist-engine-v1');
    expect(draft.days.map(d => d.date)).toEqual(weekDates(s.startDate));
  });

  test('planned days list owned wardrobe items ordered core, footwear, outerwear, accessories', async () => {
    const draft = await planWeek(input());
    const rank = (c?: string) =>
      c && CORE.has(c) ? 0 : c === 'footwear' ? 1 : c === 'outerwear' ? 2 : 3;
    for (const day of draft.days) {
      const items = day.outfit.items;
      expect(items.length).toBeGreaterThan(0);
      const ranks = items.map(i => rank(i.category));
      expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
      // 35-45°F: outerwear is required and the full wardrobe has a coat.
      expect(items.some(i => i.category === 'outerwear')).toBe(true);
      for (const i of items) {
        expect(i).toMatchObject({ source: 'wardrobe', ownershipSource: 'owned', wardrobeItemId: i.id });
      }
      expect(day.outfit.name).toMatch(/look$/);
      expect(day.outfit.rationale).toEqual(expect.any(String));
      expect(day.outfit.missingSlots).toBeUndefined();
    }
  });

  test('preserved days are returned untouched and count toward rotation', async () => {
    const first = await planWeek(input());
    const kept = first.days[0];
    const preserved = { [kept.date]: { ...kept.outfit, name: 'My saved look' } };
    const draft = await planWeek({ ...input(), preservedOutfits: preserved });
    expect(draft.days[0].outfit).toBe(preserved[kept.date]);
    const sigs = draft.days.map(d => coreSignature(d.outfit));
    expect(new Set(sigs).size).toBe(sigs.length);
  });

  test('uniform days get the uniform placeholder', async () => {
    const draft = await planWeek({
      ...input(),
      context: { ...s.context, dressCode: 'uniform' },
    });
    const monday = draft.days[0].outfit;
    expect(monday).toMatchObject({ name: 'Uniform day', items: [] });
    expect(monday.missingSlots).toBeUndefined();
    expect(monday.rationale).toBeUndefined();
  });

  test('uses model names and rationales when a generator is given', async () => {
    const generate: ChooserGenerate = async () => ({
      days: weekDates(s.startDate).map(date => ({
        date,
        choice: 1,
        name: 'Sharp layers',
        rationale: 'Polished for the office and warm enough for the cold.',
      })),
    });
    const draft = await planWeek({ ...input(), generate });
    expect(draft.days[0].outfit.name).toBe('Sharp layers');
    expect(draft.days[0].outfit.rationale).toBe('Polished for the office and warm enough for the cold.');
  });

  test('a failing generator falls back to the deterministic plan', async () => {
    const generate: ChooserGenerate = async () => {
      throw new Error('model down');
    };
    const withModel = await planWeek({ ...input(), generate });
    const without = await planWeek(input());
    expect(withModel.days.map(d => d.outfit.items.map(i => i.id))).toEqual(
      without.days.map(d => d.outfit.items.map(i => i.id)),
    );
  });

  test('empty wardrobe: seven honest gaps, no throw', async () => {
    const draft = await planWeek({ ...input(), wardrobeItems: [] });
    expect(draft.days).toHaveLength(7);
    for (const day of draft.days) {
      expect(day.outfit.items).toEqual([]);
      expect(day.outfit.missingSlots).toEqual(['top', 'bottoms', 'shoes']);
      expect(day.outfit.rationale).toMatch(/^Your wardrobe has /);
      expect(day.outfit.name).toMatch(/look$/);
    }
  });
});

describe('planDay', () => {
  const s = scenario('m-office-pro');
  const w = getFixtureWardrobe('male-full');
  const input = () => toInput(s, withTruthAsModel(w), w.userGender);

  test('planDay excludes the given signature and respects rotation', async () => {
    const draft = await planWeek(input());
    const preservedOutfits = Object.fromEntries(draft.days.map(d => [d.date, d.outfit]));
    const target = draft.days[2];
    const oldSig = coreSignature(target.outfit);

    const day = await planDay({ ...input(), preservedOutfits, date: target.date, excludeSignatures: [oldSig] });
    expect(day.date).toBe(target.date);
    expect(day.outfit.items.length).toBeGreaterThan(0);
    expect(coreSignature(day.outfit)).not.toBe(oldSig);

    const week = draft.days.map(d => (d.date === target.date ? day : d));
    const violations = auditWeek({
      days: week.map(d => ({
        date: d.date,
        itemIds: d.outfit.items.map(i => i.wardrobeItemId!),
        requirement: buildDayRequirement(s.context, d.date, s.weather[d.date] ?? null),
      })),
      catalog: w.truth,
      userGender: w.userGender,
    });
    expect(violations).toEqual([]);
  });

  test('says no other look fits when the only candidate is excluded', async () => {
    const tiny = withTruthAsModel(w).filter(i => ['mf-005', 'mf-019', 'mf-030'].includes(i.id));
    const date = weekDates(s.startDate)[0];
    const kept = await planDay({ ...input(), wardrobeItems: tiny, date, excludeSignatures: [] });
    expect(kept.outfit.items.map(i => i.id).slice(0, 3)).toEqual(['mf-005', 'mf-019', 'mf-030']);

    const day = await planDay({ ...input(), wardrobeItems: tiny, date, excludeSignatures: ['mf-005|mf-019'] });
    expect(day.outfit.items).toEqual([]);
    expect(day.outfit.missingSlots).toBeUndefined();
    expect(day.outfit.rationale).toBe('No other look fits this day from your wardrobe.');
    expect(day.outfit.name).toBe('Business professional workday look');
  });

  test('returns the wardrobe gap day when the day has no candidates at all', async () => {
    const day = await planDay({ ...input(), wardrobeItems: [], date: weekDates(s.startDate)[0], excludeSignatures: [] });
    expect(day.outfit.items).toEqual([]);
    expect(day.outfit.missingSlots).toEqual(['top', 'bottoms', 'shoes']);
    expect(day.outfit.rationale).toMatch(/^Your wardrobe has /);
  });
});

describe('rotation gaps', () => {
  const s = scenario('m-office-pro');
  const w = getFixtureWardrobe('male-full');

  test('one bottom over five workdays: days 3-5 say the pieces are already planned twice', async () => {
    const ids = ['mf-005', 'mf-006', 'mf-011', 'mf-019', 'mf-030', 'mf-025'];
    const items = withTruthAsModel(w).filter(i => ids.includes(i.id));
    const draft = await planWeek(toInput(s, items, w.userGender));
    const [mon, tue, wed, thu, fri, sat] = draft.days;

    for (const d of [mon, tue]) expect(d.outfit.items.map(i => i.id)).toContain('mf-019');
    for (const d of [wed, thu, fri]) {
      expect(d.outfit.items).toEqual([]);
      expect(d.outfit.name).toBe(d === wed ? 'Interview look' : 'Business professional workday look');
      expect(d.outfit.rationale).toBe(
        'The pieces that suit this day are already planned twice this week. Add more pieces or tap Find to complete it.',
      );
      expect(d.outfit.missingSlots).toBeUndefined();
    }
    // The weekend has no candidates at all: the wardrobe-gap path still applies.
    expect(sat.outfit.missingSlots).toBeDefined();
    expect(sat.outfit.rationale).toMatch(/^Your wardrobe has /);

    const violations = auditWeek({
      days: draft.days.map(d => ({
        date: d.date,
        itemIds: d.outfit.items.map(i => i.wardrobeItemId!),
        requirement: buildDayRequirement(s.context, d.date, s.weather[d.date] ?? null),
      })),
      catalog: w.truth,
      userGender: w.userGender,
    });
    expect(violations).toEqual([]);
  });
});
