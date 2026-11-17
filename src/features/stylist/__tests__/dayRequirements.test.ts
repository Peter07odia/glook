import { buildDayRequirement } from '../dayRequirements';
import type { WeeklyPlanningContext } from '../../planner/types';

const ctx = (over: Partial<WeeklyPlanningContext> = {}): WeeklyPlanningContext => ({
  events: [],
  travel: [],
  special: [],
  ...over,
});
const wx = (hi: number, lo: number, rain = 0) => ({
  tempHighF: hi,
  tempLowF: lo,
  chanceOfRain: rain,
  condition: 'Clear',
});

// 2026-11-16 is a Monday.
test('non-work day defaults to formality 2-3', () => {
  expect(buildDayRequirement(ctx(), '2026-11-16', null).formality).toEqual([2, 3]);
});

test('workday uses the dress code band', () => {
  const r = buildDayRequirement(
    ctx({ workdays: ['mon'], dressCode: 'business-professional' }),
    '2026-11-16',
    null,
  );
  expect(r.formality).toEqual([4, 5]);
});

test('a day not in workdays ignores the dress code', () => {
  const r = buildDayRequirement(ctx({ workdays: ['tue'], dressCode: 'formal' }), '2026-11-16', null);
  expect(r.formality).toEqual([2, 3]);
});

test('event overrides dress code; travel overrides event', () => {
  const base: Partial<WeeklyPlanningContext> = {
    workdays: ['mon'],
    dressCode: 'casual',
    events: [{ type: 'interview', days: ['mon'], lookPreference: 'minimal' }],
  };
  const withEvent = buildDayRequirement(ctx(base), '2026-11-16', null);
  expect(withEvent.formality).toEqual([4, 5]);
  expect(withEvent.look).toBe('minimal');
  const withTravel = buildDayRequirement(
    ctx({ ...base, travel: [{ type: 'beach', days: ['mon'] }] }),
    '2026-11-16',
    null,
  );
  expect(withTravel.formality).toEqual([1, 2]);
  expect(withTravel.activity).toBe('swim');
});

test('outdoors travel is athletic; other days are everyday', () => {
  expect(
    buildDayRequirement(ctx({ travel: [{ type: 'outdoors', days: ['mon'] }] }), '2026-11-16', null).activity,
  ).toBe('athletic');
  expect(buildDayRequirement(ctx(), '2026-11-16', null).activity).toBe('everyday');
});

test('uniform workday is skipped', () => {
  expect(
    buildDayRequirement(ctx({ workdays: ['mon'], dressCode: 'uniform' }), '2026-11-16', null).skip,
  ).toBe('uniform');
});

test('noWork overrides workdays', () => {
  const r = buildDayRequirement(
    ctx({ noWork: true, workdays: ['mon'], dressCode: 'formal' }),
    '2026-11-16',
    null,
  );
  expect(r.formality).toEqual([2, 3]);
});

test.each([
  [85, 75, [1, 2], false],
  [72, 60, [1, 3], false],
  [60, 52, [2, 4], false],
  [58, 44, [2, 4], true],
  [45, 35, [3, 5], true],
  [30, 20, [4, 5], true],
])('warmth band for %i/%i F', (hi, lo, band, outer) => {
  const r = buildDayRequirement(ctx(), '2026-11-16', wx(hi as number, lo as number));
  expect(r.warmth).toEqual(band);
  expect(r.outerwearRequired).toBe(outer);
});

test('rain at 60% requires outerwear even when warm', () => {
  expect(buildDayRequirement(ctx(), '2026-11-16', wx(75, 68, 60)).outerwearRequired).toBe(true);
});

test('no forecast: warmth 1-5, no outerwear requirement', () => {
  const r = buildDayRequirement(ctx(), '2026-11-16', null);
  expect(r.warmth).toEqual([1, 5]);
  expect(r.outerwearRequired).toBe(false);
});

test('modest and comfort-first flags come from special', () => {
  const r = buildDayRequirement(ctx({ special: ['modest', 'comfort-first'] }), '2026-11-16', null);
  expect([r.modest, r.comfortFirst]).toEqual([true, true]);
});

test('label names the governing context and the mean temperature', () => {
  const r = buildDayRequirement(
    ctx({ events: [{ type: 'interview', days: ['mon'] }] }),
    '2026-11-16',
    wx(46, 36),
  );
  expect(r.label).toBe('Interview, 41°F');
  expect(r.date).toBe('2026-11-16');
});

test('a single-day vibe sets the formality and the desired look', () => {
  const dressyDinner = ctx({
    noWork: true,
    events: [{ type: 'dinner', days: ['mon'] }],
    dayStyle: { formality: [4, 5], look: 'dressy, evening-ready' },
  });
  const r = buildDayRequirement(dressyDinner, '2026-11-16', null);
  expect(r.formality).toEqual([4, 5]);
  expect(r.look).toBe('dressy, evening-ready');
});

test('an event look preference beats the day vibe look, but the vibe still sets formality', () => {
  const r = buildDayRequirement(ctx({
    events: [{ type: 'dinner', days: ['mon'], lookPreference: 'all black' }],
    dayStyle: { formality: [2, 3], look: 'cosy' },
  }), '2026-11-16', null);
  expect(r.formality).toEqual([2, 3]);
  expect(r.look).toBe('all black');
});
