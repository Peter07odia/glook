import { getUpcomingWeekDates, parseWeeklyPlan, getOrderedPlanDayNames, isWeeklyPlanResponse } from '../weeklyPlanParser';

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
