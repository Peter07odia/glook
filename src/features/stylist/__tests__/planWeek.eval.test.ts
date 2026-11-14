import { auditWeek } from '../audit/auditOutfit';
import { buildDayRequirement } from '../dayRequirements';
import { EVAL_SCENARIOS, weekDates, type EvalScenario } from '../__evals__/scenarios';
import { formatEvalReport, runEval, type PlannerUnderTest } from '../__evals__/runEval';
import { getFixtureWardrobe, type FixtureWardrobe } from '../__evals__/fixtures/wardrobes';
import { MULTI_OCCASION_WARDROBE } from '../__evals__/fixtures/multiOccasionWardrobe';
import { toEngineItems, CORE_CATEGORIES, type EngineItem } from '../engine/engineItem';
import { activityAllowed, effectiveFormality, eligibleOuterwear, violatedRules } from '../engine/hardRules';
import { planDay, planWeek, type PlanWeekInput } from '../engine/planWeek';
import type { ChooserGenerate } from '../engine/chooser';
import { scoreOutfit } from '../engine/scoring';
import { templatedRationale } from '../engine/rationale';
import { bridgeRule, statementRule } from '../engine/styleRules';
import type { SavedWardrobeItem } from '../../../services/searchItemToWardrobeService';
import type { PlannedOutfit, WeeklyPlanDraftDay, WeeklyPlanningContext } from '../../planner/types';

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

describe('planDay with kept pieces (mustIncludeItemIds)', () => {
  const s = scenario('m-office-pro');
  const w = getFixtureWardrobe('male-full');
  const input = () => toInput(s, withTruthAsModel(w), w.userGender);
  const date = weekDates(s.startDate)[0];
  const ids = (outfit: PlannedOutfit) => outfit.items.map(i => i.wardrobeItemId ?? i.id);
  const engineItems = () => toEngineItems(withTruthAsModel(w), w.userGender);

  test('kept core and footwear pieces appear in a different look', async () => {
    const first = await planDay({ ...input(), date, excludeSignatures: [] });
    const bottom = first.outfit.items.find(i => i.category === 'bottoms')!;
    const shoes = first.outfit.items.find(i => i.category === 'footwear')!;
    const keep = [bottom.wardrobeItemId!, shoes.wardrobeItemId!];
    const day = await planDay({
      ...input(),
      date,
      excludeSignatures: [coreSignature(first.outfit)],
      mustIncludeItemIds: keep,
    });
    expect(ids(day.outfit)).toEqual(expect.arrayContaining(keep));
    expect(coreSignature(day.outfit)).not.toBe(coreSignature(first.outfit));
    const req = buildDayRequirement(s.context, date, s.weather[date] ?? null);
    const violations = auditWeek({
      days: [{ date, itemIds: ids(day.outfit), requirement: req }],
      catalog: w.truth,
      userGender: w.userGender,
    });
    expect(violations).toEqual([]);
  });

  test('a kept bag or outer layer is forced into the look', async () => {
    const items = engineItems();
    const bag = items.find(i => i.isBag && activityAllowed(i, buildDayRequirement(s.context, date, s.weather[date] ?? null)));
    const coat = items.find(i => i.category === 'outerwear');
    const keep = [bag?.id, coat?.id].filter((id): id is string => !!id);
    expect(keep.length).toBeGreaterThan(0);
    const day = await planDay({ ...input(), date, excludeSignatures: [], mustIncludeItemIds: keep });
    expect(ids(day.outfit)).toEqual(expect.arrayContaining(keep));
    expect(day.outfit.items.filter(i => i.category === 'outerwear')).toHaveLength(coat ? 1 : 0);
  });

  test('an impossible set of kept pieces returns the kept-pieces rationale', async () => {
    const first = await planDay({ ...input(), date, excludeSignatures: [] });
    const core = first.outfit.items.filter(i => i.category && CORE.has(i.category)).map(i => i.wardrobeItemId!);
    // Keeping every core piece while excluding that same core leaves nothing.
    const day = await planDay({
      ...input(),
      date,
      excludeSignatures: [coreSignature(first.outfit)],
      mustIncludeItemIds: core,
    });
    expect(day.outfit.items).toEqual([]);
    expect(day.outfit.missingSlots).toBeUndefined();
    expect(day.outfit.rationale).toBe('No other look works with the pieces you kept.');
  });

  test('a real wardrobe gap the kept pieces do not cover returns the gap rationale', async () => {
    const noShoes = withTruthAsModel(w).filter(i => engineItems().find(e => e.id === i.id)?.category !== 'footwear');
    const top = engineItems().find(i => i.category === 'tops')!;
    const day = await planDay({ ...input(), wardrobeItems: noShoes, date, excludeSignatures: [], mustIncludeItemIds: [top.id] });
    expect(day.outfit.items).toEqual([]);
    expect(day.outfit.missingSlots).toEqual(['shoes']);
    expect(day.outfit.rationale).toMatch(/^Your wardrobe has /);
  });

  test('when the gap is in the kept slot itself, the kept-pieces rationale stands', async () => {
    // Keep shoes the day cannot use: the shoes slot is covered by the pin, so the pin is the cause.
    const items = engineItems();
    const req = buildDayRequirement(s.context, date, s.weather[date] ?? null);
    const offBand = items.find(i => i.category === 'footwear' && (i.attrs.formalityMax ?? i.attrs.formality) < req.formality[0]);
    if (!offBand) return;
    const onlyThoseShoes = withTruthAsModel(w).filter(i => {
      const e = items.find(x => x.id === i.id);
      return e?.category !== 'footwear' || e.id === offBand.id;
    });
    const day = await planDay({ ...input(), wardrobeItems: onlyThoseShoes, date, excludeSignatures: [], mustIncludeItemIds: [offBand.id] });
    expect(day.outfit.rationale).toBe('No other look works with the pieces you kept.');
  });

  test('no kept pieces behaves exactly as before', async () => {
    const plain = await planDay({ ...input(), date, excludeSignatures: [] });
    const empty = await planDay({ ...input(), date, excludeSignatures: [], mustIncludeItemIds: [] });
    expect(ids(empty.outfit)).toEqual(ids(plain.outfit));
  });
});

describe('rotation gaps', () => {
  const s = scenario('m-office-pro');
  const w = getFixtureWardrobe('male-full');

  test('one bottom over five workdays: it is worn three times (the bottoms cap), then days say the pieces are used up', async () => {
    const ids = ['mf-005', 'mf-006', 'mf-011', 'mf-019', 'mf-030', 'mf-025'];
    const items = withTruthAsModel(w).filter(i => ids.includes(i.id));
    const draft = await planWeek(toInput(s, items, w.userGender));
    const [mon, tue, wed, thu, fri, sat] = draft.days;

    for (const d of [mon, tue, wed]) expect(d.outfit.items.map(i => i.id)).toContain('mf-019');
    for (const d of [thu, fri]) {
      expect(d.outfit.items).toEqual([]);
      expect(d.outfit.name).toBe('Business professional workday look');
      expect(d.outfit.rationale).toBe(
        'The pieces that suit this day are already planned as often as a week allows. Add more pieces or tap Find to complete it.',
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

describe('multi-occasion wardrobe: day-off week', () => {
  const dates = weekDates('2026-11-16');
  const context = { events: [], travel: [], special: [], noWork: true };
  const weather = { tempHighF: 63, tempLowF: 52, chanceOfRain: 10, condition: 'Partly cloudy' };
  const forecastByDate = Object.fromEntries(dates.map(d => [d, weather]));
  const items = toEngineItems(MULTI_OCCASION_WARDROBE, 'female');
  const byId = new Map(items.map(i => [i.id, i]));

  test('plans a varied, rule-clean week from versatile and untagged items', async () => {
    const draft = await planWeek({
      wardrobeItems: MULTI_OCCASION_WARDROBE,
      userGender: 'female',
      context,
      dates,
      forecastByDate,
      prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() },
    });

    const planned = draft.days.filter(d => d.outfit.items.length > 0);
    const outfits = planned.map(d => {
      const its = d.outfit.items.map(i => byId.get(i.wardrobeItemId!)!);
      return {
        date: d.date,
        items: its,
        core: its.filter(i => CORE_CATEGORIES.has(i.category)),
        footwear: its.find(i => i.category === 'footwear') ?? null,
        outerwear: its.find(i => i.category === 'outerwear'),
        accessories: its.filter(i => i.category === 'accessories'),
      };
    });

    console.log(
      `Day-off week (multi-occasion wardrobe):\n${draft.days
        .map(d => `${d.date}: ${d.outfit.items.map(i => i.name).join(' + ') || `(empty) ${d.outfit.rationale ?? ''}`}`)
        .join('\n')}`,
    );

    // (a) every planned day passes the engine's hard rules
    for (const o of outfits) {
      const req = buildDayRequirement(context, o.date, weather);
      const eligibleOuterwearExists = eligibleOuterwear(items, req).length > 0;
      expect({ date: o.date, violated: violatedRules(o, req, { eligibleOuterwearExists }) }).toEqual({
        date: o.date,
        violated: [],
      });
    }
    // and the independent auditor (on the resolved attributes) finds nothing, rotation included
    const audited = auditWeek({
      days: draft.days.map(d => ({
        date: d.date,
        itemIds: d.outfit.items.map(i => i.wardrobeItemId!),
        requirement: buildDayRequirement(context, d.date, weather),
      })),
      catalog: byId,
      userGender: 'female',
    });
    expect(audited).toEqual([]);

    // (b) at least 6 planned days
    expect(planned.length).toBeGreaterThanOrEqual(6);

    // (c) at least 4 distinct shoes, none more than twice
    const count = (ids: string[]) => ids.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map<string, number>());
    const shoes = count(outfits.map(o => o.footwear!.id));
    expect(shoes.size).toBeGreaterThanOrEqual(4);
    expect(Math.max(...shoes.values())).toBeLessThanOrEqual(2);

    // (d) at least 3 distinct tops and 3 distinct bottoms or dresses
    const used = (pred: (i: EngineItem) => boolean) => new Set(outfits.flatMap(o => o.core.filter(pred).map(i => i.id)));
    expect(used(i => i.category === 'tops').size).toBeGreaterThanOrEqual(3);
    expect(used(i => i.category === 'bottoms' || i.category === 'dresses').size).toBeGreaterThanOrEqual(3);

    // (e) bags rotate: on days with 3+ bags at distance 0 from the outfit, no bag more than 3 times
    const req = buildDayRequirement(context, dates[0], weather);
    const level = (i: EngineItem) => effectiveFormality(i.attrs, req.formality);
    const allBags = items.filter(i => i.isBag && activityAllowed(i, req));
    const exactBags = (o: (typeof outfits)[number]) => {
      const target = o.core.reduce((sum, i) => sum + level(i), 0) / o.core.length;
      return allBags.filter(b => level(b) === target);
    };
    const roomy = outfits.filter(o => exactBags(o).length >= 3);
    expect(roomy.length).toBeGreaterThanOrEqual(3);
    const bags = count(roomy.flatMap(o => o.accessories.filter(a => a.isBag).map(a => a.id)));
    expect(Math.max(0, ...bags.values())).toBeLessThanOrEqual(3);

    // no graphic tee is paired with an evening bag (low end 4 or more)
    for (const o of outfits) {
      if (!o.core.some(i => /graphic tee/i.test(i.name))) continue;
      expect({ date: o.date, eveningBags: o.accessories.filter(a => a.isBag && a.attrs.formality >= 4).map(a => a.name) }).toEqual({
        date: o.date,
        eveningBags: [],
      });
    }
  });
});

describe('style eval: multi-occasion wardrobe', () => {
  const items = toEngineItems(MULTI_OCCASION_WARDROBE, 'female');
  const byName = (name: string) => {
    const found = items.find(i => i.name === name);
    if (!found) throw new Error(`fixture item missing: ${name}`);
    return found;
  };
  const byId = new Map(items.map(i => [i.id, i]));
  const prefs = { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set<string>() };
  const mild = { tempHighF: 63, tempLowF: 52, chanceOfRain: 10, condition: 'Partly cloudy' };
  const dates = weekDates('2026-11-16');
  const forecastByDate = Object.fromEntries(dates.map(d => [d, mild]));

  test('styled vs random: a curated coordinated look outscores a valid but random one', () => {
    const req = buildDayRequirement({ events: [], travel: [], special: [], noWork: true }, dates[0], mild);
    // Tonal warm neutrals, a suede echo between boots and bag, a long layer over a long dress.
    const styled = {
      core: [byName('Camel Knit Midi Dress')],
      footwear: byName('Brown Suede Knee Boots'),
      outerwear: byName('Camel Trench Coat'),
      accessories: [byName('Tan Suede Shoulder Bag')],
    };
    // Valid on the same day, but nothing repeats: two statements, four colours, light runners.
    const random = {
      core: [byName('Ivory Lace Blouse'), byName('Black Leather Mini Skirt')],
      footwear: byName('Grey Runner Sneakers'),
      accessories: [byName('Tan Suede Shoulder Bag')],
    };
    for (const outfit of [styled, random]) {
      expect(violatedRules(outfit, req, { eligibleOuterwearExists: false })).toEqual([]);
    }
    const a = scoreOutfit(styled, req, prefs);
    const b = scoreOutfit(random, req, prefs);
    console.log(`Styled ${a.score}: ${a.notes.join('; ')}\nRandom ${b.score}: ${b.notes.join('; ')}`);
    expect(a.score).toBeGreaterThan(b.score + 30);
    expect(bridgeRule(styled, req).points).toBeGreaterThan(0);
    expect(bridgeRule(random, req).points).toBeLessThan(0);
  });

  test.each([
    // An untagged tank's colour is a default: no colour note from it.
    [['Ribbed Tank Top', 'Notched Mini Skirt'], 'Red Pointed Pumps', null, 'Brown Leather Crossbody Bag',
      'Day off, 58°F: the red pumps keep the mini skirt light; one focal point, the red pumps.'],
    // Gold buttons on a polo are not a metal bridge; a fragment joins with "; ".
    [['Cream Cropped Knit Polo', 'Dark Wash Straight Jeans'], 'Nude Slingback Pumps', null, 'Tan Suede Shoulder Bag',
      'Day off, 58°F: the shoulder bag repeats the warm tone of the polo; a quiet neutral look.'],
    // Leather pumps do not "echo the leather" of a leather skirt.
    [['White Poplin Shirt', 'Black Leather Mini Skirt'], 'Black Pointed Pumps', null, 'Black Canvas Tote',
      'Day off, 58°F: the tote repeats the black of the mini skirt and the relaxed shirt balances the fitted mini skirt.'],
    [['Camel Knit Midi Dress'], 'Brown Suede Knee Boots', 'Camel Trench Coat', 'Tan Suede Shoulder Bag',
      'Day off, 58°F: the shoulder bag echoes the suede of the knee boots and the fitted midi dress balances the relaxed trench coat.'],
  ] as const)('rationale for %j is pinned', (core, shoe, outer, bag, expected) => {
    const req = buildDayRequirement({ events: [], travel: [], special: [], noWork: true }, dates[0], mild);
    const outfit = {
      core: core.map(byName),
      footwear: byName(shoe),
      ...(outer ? { outerwear: byName(outer) } : {}),
      accessories: [byName(bag)],
    };
    expect(templatedRationale(outfit, req, scoreOutfit(outfit, req, prefs).notes)).toBe(expected);
  });

  const weekReport = (title: string, days: WeeklyPlanDraftDay[]) =>
    `${title}:\n${days
      .map(d => {
        const names = d.outfit.items.map(i => i.name).join(' + ');
        return `${d.date}: ${names || '(empty)'}\n    ${d.outfit.rationale ?? ''}`;
      })
      .join('\n')}`;

  const outfitsOf = (days: WeeklyPlanDraftDay[]) =>
    days
      .filter(d => d.outfit.items.length > 0)
      .map(d => {
        const its = d.outfit.items.map(i => byId.get(i.wardrobeItemId!)!);
        return {
          date: d.date,
          core: its.filter(i => CORE_CATEGORIES.has(i.category)),
          footwear: its.find(i => i.category === 'footwear') ?? null,
          outerwear: its.find(i => i.category === 'outerwear'),
          accessories: its.filter(i => i.category === 'accessories'),
        };
      });

  test('day-off week: every planned look has a bridge and at most one statement', async () => {
    const context = { events: [], travel: [], special: [], noWork: true };
    const draft = await planWeek({ wardrobeItems: MULTI_OCCASION_WARDROBE, userGender: 'female', context, dates, forecastByDate, prefs });
    console.log(weekReport('Day-off week, styled (multi-occasion wardrobe)', draft.days));
    const outfits = outfitsOf(draft.days);
    expect(outfits.length).toBeGreaterThanOrEqual(6);
    for (const o of outfits) {
      const req = buildDayRequirement(context, o.date, mild);
      expect({ date: o.date, bridge: bridgeRule(o, req).points > 0 }).toEqual({ date: o.date, bridge: true });
      expect({ date: o.date, statement: statementRule(o, req).points >= 0 }).toEqual({ date: o.date, statement: true });
    }
  });

  test('office week: rule-clean and printed with rationales', async () => {
    const context: WeeklyPlanningContext = {
      events: [],
      travel: [],
      special: [],
      workdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
      dressCode: 'business-casual',
    };
    const draft = await planWeek({ wardrobeItems: MULTI_OCCASION_WARDROBE, userGender: 'female', context, dates, forecastByDate, prefs });
    console.log(weekReport('Office week, business casual (multi-occasion wardrobe)', draft.days));
    const audited = auditWeek({
      days: draft.days.map(d => ({
        date: d.date,
        itemIds: d.outfit.items.map(i => i.wardrobeItemId!),
        requirement: buildDayRequirement(context, d.date, mild),
      })),
      catalog: byId,
      userGender: 'female',
    });
    expect(audited).toEqual([]);
    expect(outfitsOf(draft.days).length).toBeGreaterThanOrEqual(5);
  });
});

