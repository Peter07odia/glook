import { getUpcomingWeekDates, parseWeeklyPlan, getOrderedPlanDayNames, isWeeklyPlanResponse, computePlanStartDate } from '../weeklyPlanParser';

describe('getUpcomingWeekDates', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('maps each weekday index to its real next calendar date when run mid-week', () => {
    // Thursday, June 11 2026 (local time)
    jest.setSystemTime(new Date(2026, 5, 11, 10, 0, 0));
    const dates = getUpcomingWeekDates();

    expect(dates[3]).toBe('2026-06-11'); // Thursday = today
    expect(dates[4]).toBe('2026-06-12'); // Friday
    expect(dates[5]).toBe('2026-06-13'); // Saturday
    expect(dates[6]).toBe('2026-06-14'); // Sunday
    expect(dates[0]).toBe('2026-06-15'); // Monday = NEXT Monday, not today
    expect(dates[1]).toBe('2026-06-16'); // Tuesday
    expect(dates[2]).toBe('2026-06-17'); // Wednesday
  });

  it('maps Monday to today when run on a Monday', () => {
    jest.setSystemTime(new Date(2026, 5, 15, 9, 0, 0)); // Monday June 15 2026
    const dates = getUpcomingWeekDates();
    expect(dates[0]).toBe('2026-06-15');
    expect(dates[6]).toBe('2026-06-21');
  });
});

describe('parseWeeklyPlan day anchoring', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('saves a Monday block to the actual next Monday', () => {
    jest.setSystemTime(new Date(2026, 5, 11, 10, 0, 0)); // Thursday
    const text = [
      'Monday: [w:Navy Blazer] [w:White Oxford] [s:Tan chinos]',
      'Tuesday: [w:Black Tee] [s:Grey joggers] [s:White sneakers]',
      'Wednesday: [w:Denim Jacket] [s:Cream knit] [s:Dark jeans]',
    ].join('\n');

    const parsed = parseWeeklyPlan(text);
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.outfits).sort()).toEqual([
      '2026-06-15', // Monday
      '2026-06-16', // Tuesday
      '2026-06-17', // Wednesday
    ]);
  });
});

describe('isWeeklyPlanResponse', () => {
  it('recognizes a 2-day weekend plan', () => {
    const text = [
      'Saturday: [w:Black Tee] [s:Grey joggers] [s:White sneakers]',
      'Sunday: [w:Denim Jacket] [s:Cream knit] [s:Dark jeans]',
    ].join('\n');
    expect(isWeeklyPlanResponse(text)).toBe(true);
  });

  it('does not treat a single-day outfit as a weekly plan', () => {
    const text = 'Saturday: [w:Black Tee] [s:Grey joggers]';
    expect(isWeeklyPlanResponse(text)).toBe(false);
  });
});

describe('getOrderedPlanDayNames', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('starts with today and wraps the week', () => {
    jest.setSystemTime(new Date(2026, 5, 11, 10, 0, 0)); // Thursday
    expect(getOrderedPlanDayNames()).toEqual([
      'Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday',
    ]);
  });
});

describe('computePlanStartDate', () => {
  // Helper: produce a YYYY-MM-DD key in local time
  const key = (y: number, m: number, d: number) =>
    `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  it('returns today when nothing is planned', () => {
    const today = new Date(2026, 5, 13); // Jun 13 2026
    const start = computePlanStartDate(new Set<string>(), today);
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(5);
    expect(start.getDate()).toBe(13);
  });

  it('skips a leading run of planned days', () => {
    const today = new Date(2026, 5, 13);
    const planned = new Set([key(2026, 6, 13), key(2026, 6, 14)]); // Jun 13, 14 planned
    const start = computePlanStartDate(planned, today);
    expect(start.getDate()).toBe(15); // first free date
  });

  it('does not skip a gap after an unplanned day', () => {
    const today = new Date(2026, 5, 13);
    // Jun 13 planned, 14 free, 15 planned → start at 14 (first free), not 16
    const planned = new Set([key(2026, 6, 13), key(2026, 6, 15)]);
    const start = computePlanStartDate(planned, today);
    expect(start.getDate()).toBe(14);
  });

  it('falls back to today when the next two weeks are all planned', () => {
    const today = new Date(2026, 5, 13);
    const planned = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const d = new Date(2026, 5, 13 + i);
      planned.add(key(d.getFullYear(), d.getMonth() + 1, d.getDate()));
    }
    const start = computePlanStartDate(planned, today);
    expect(start.getDate()).toBe(13); // gave up, defaults to today
  });
});

describe('getUpcomingWeekDates with a start date', () => {
  it('maps from the provided start date, not today', () => {
    const start = new Date(2026, 5, 15); // Jun 15 (Monday)
    const dates = getUpcomingWeekDates(start);
    // Jun 15 2026 is a Monday → dayIndex 0
    expect(dates[0]).toBe('2026-06-15');
  });
});

describe('getOrderedPlanDayNames with a start date', () => {
  it('starts the day-name list at the provided start date', () => {
    const start = new Date(2026, 5, 15); // Monday
    expect(getOrderedPlanDayNames(start)[0]).toBe('Monday');
  });
});
