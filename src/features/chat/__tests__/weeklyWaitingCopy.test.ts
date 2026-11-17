import { createWaitingTicker, dayWaitingLine, weeklyWaitingLines } from '../weeklyWaitingCopy';
import type { WeeklyPlanningContext } from '../../planner/types';

const workWeek: WeeklyPlanningContext = {
  workdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
  dressCode: 'business-casual',
  events: [{ type: 'date-night', days: ['fri'] }],
  travel: [],
  special: [],
};

describe('weeklyWaitingLines', () => {
  it('speaks to what the user asked for', () => {
    const lines = weeklyWaitingLines(workWeek);
    expect(lines.some(l => /Monday to Friday/.test(l))).toBe(true);
    expect(lines.some(l => /date night/i.test(l))).toBe(true);
  });

  it('has several distinct lines, starting with the wardrobe', () => {
    const lines = weeklyWaitingLines({ events: [], travel: [], special: [], noWork: true });
    expect(lines[0]).toMatch(/wardrobe/i);
    expect(new Set(lines).size).toBe(lines.length);
    expect(lines.length).toBeGreaterThanOrEqual(5);
  });
});

describe('dayWaitingLine', () => {
  it('names the weekday and its occasion', () => {
    // 2026-11-17 is a Tuesday; 2026-11-20 a Friday.
    expect(dayWaitingLine('2026-11-17', workWeek)).toMatch(/Tuesday/);
    expect(dayWaitingLine('2026-11-17', workWeek)).toMatch(/work|office/i);
    expect(dayWaitingLine('2026-11-20', workWeek)).toMatch(/Friday/);
    expect(dayWaitingLine('2026-11-20', workWeek)).toMatch(/date night/i);
  });

  it('calls a non-work day a day off', () => {
    expect(dayWaitingLine('2026-11-21', workWeek)).toMatch(/Saturday/);
    expect(dayWaitingLine('2026-11-21', workWeek)).toMatch(/day off|weekend/i);
  });
});

describe('createWaitingTicker', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('rotates the lines on an interval and loops', () => {
    const seen: string[] = [];
    const ticker = createWaitingTicker({ lines: ['a', 'b', 'c'], onText: t => seen.push(t), intervalMs: 1000 });
    expect(seen).toEqual(['a']);
    jest.advanceTimersByTime(3000);
    expect(seen).toEqual(['a', 'b', 'c', 'a']);
    ticker.stop();
    jest.advanceTimersByTime(5000);
    expect(seen).toHaveLength(4);
  });

  it('shows a progress line at once and holds it for a full interval', () => {
    const seen: string[] = [];
    const ticker = createWaitingTicker({ lines: ['a', 'b'], onText: t => seen.push(t), intervalMs: 1000 });
    jest.advanceTimersByTime(600);
    ticker.focus('Choosing Tuesday');
    expect(seen.at(-1)).toBe('Choosing Tuesday');
    jest.advanceTimersByTime(900);
    expect(seen.at(-1)).toBe('Choosing Tuesday');
    jest.advanceTimersByTime(200);
    expect(seen.at(-1)).toBe('b');
    ticker.stop();
  });
});
