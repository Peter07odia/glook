import { countPlannedInMonth } from '../plannedCount';
import type { PlannerDaySummary } from '../types';

const summary = (date: string, status: PlannerDaySummary['status'] = 'planned'): PlannerDaySummary => ({
  date,
  status,
  itemCount: status === 'planned' ? 3 : 0,
});

const summaries = Object.fromEntries(
  [
    summary('2026-10-31'),
    summary('2026-11-01'),
    summary('2026-11-16'),
    summary('2026-11-17', 'empty'),
    summary('2026-11-30'),
    summary('2026-12-01'),
  ].map(s => [s.date, s]),
);

describe('countPlannedInMonth', () => {
  it('counts only planned days inside the visible month', () => {
    expect(countPlannedInMonth(summaries, '2026-11-01')).toBe(3);
  });

  it('reads the month from any date key in it', () => {
    expect(countPlannedInMonth(summaries, '2026-11-13')).toBe(3);
    expect(countPlannedInMonth(summaries, '2026-12-05')).toBe(1);
  });

  it('is zero for a month with nothing planned', () => {
    expect(countPlannedInMonth(summaries, '2027-01-01')).toBe(0);
    expect(countPlannedInMonth({}, '2026-11-01')).toBe(0);
  });
});
