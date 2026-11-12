import { EVAL_SCENARIOS, weekDates } from '../__evals__/scenarios';
import { formatEvalReport, runEval, type PlannerUnderTest } from '../__evals__/runEval';

const firstOf = (items: { id: string; category_type?: string }[], category: string) =>
  items.find(i => i.category_type === category)!.id;

const sameOutfitEveryDay: PlannerUnderTest = async (s, w) =>
  weekDates(s.startDate).map(date => ({
    date,
    itemIds: [firstOf(w.items, 'tops'), firstOf(w.items, 'bottoms'), firstOf(w.items, 'footwear')],
  }));

const emptyPlanner: PlannerUnderTest = async s => weekDates(s.startDate).map(date => ({ date, itemIds: [] }));

test('there are exactly 12 scenarios with unique ids, all starting Monday 2026-11-16', () => {
  expect(EVAL_SCENARIOS).toHaveLength(12);
  expect(new Set(EVAL_SCENARIOS.map(s => s.id)).size).toBe(12);
  expect(EVAL_SCENARIOS.every(s => s.startDate === '2026-11-16')).toBe(true);
});

test('every scenario has a weather entry (or null) for each of its 7 dates', () => {
  for (const s of EVAL_SCENARIOS) {
    expect(Object.keys(s.weather).sort()).toEqual(weekDates(s.startDate));
  }
  const large = EVAL_SCENARIOS.find(s => s.id === 'f-large-no-weather')!;
  expect(Object.values(large.weather).every(v => v === null)).toBe(true);
});

test('weekDates returns 7 consecutive dates', () => {
  expect(weekDates('2026-11-16')).toEqual([
    '2026-11-16',
    '2026-11-17',
    '2026-11-18',
    '2026-11-19',
    '2026-11-20',
    '2026-11-21',
    '2026-11-22',
  ]);
});

test('the same outfit all week is caught as a rotation violation', async () => {
  const report = await runEval(sameOutfitEveryDay);
  expect(report.totalViolations).toBeGreaterThan(0);
  expect(report.byCode.rotation).toBeGreaterThan(0);
});

test('an empty plan has no violations and seven gap days per scenario', async () => {
  const report = await runEval(emptyPlanner);
  expect(report.totalViolations).toBe(0);
  expect(report.scenarios.every(s => s.gapDays === 7 && s.plannedDays === 0)).toBe(true);
});

test('days the planner omits count as gaps', async () => {
  const report = await runEval(async () => [], EVAL_SCENARIOS.slice(0, 1));
  expect(report.scenarios[0]).toMatchObject({ plannedDays: 0, gapDays: 7, violations: [] });
});

test('a planner that throws fails the whole run loudly', async () => {
  await expect(
    runEval(async () => {
      throw new Error('model down');
    }, EVAL_SCENARIOS.slice(0, 1)),
  ).rejects.toThrow('model down');
});

test('formatEvalReport lists every scenario and the total', async () => {
  const report = await runEval(sameOutfitEveryDay);
  const text = formatEvalReport(report);
  for (const s of EVAL_SCENARIOS) expect(text).toContain(s.id);
  expect(text).toContain(`Total violations: ${report.totalViolations}`);
  expect(text).toContain('rotation');
});
