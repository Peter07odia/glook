import {
  createWeekWindowSession,
  describeWeekWindow,
  findWeekWindow,
  getWeekWindowView,
  selectWeekWindowPill,
} from '../weekWindow';

// 2026-11-16 is a Monday.
const TODAY = new Date(2026, 10, 16, 9);
const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `2026-11-${String(from + i).padStart(2, '0')}`);

describe('findWeekWindow', () => {
  it('starts at the first open day and covers 7 days, keeping planned days out', () => {
    const planned = new Set([...days(16, 22), '2026-11-24']);
    const w = findWeekWindow(planned, TODAY);
    expect(w.dates).toEqual(days(23, 29));
    expect(w.planned).toEqual(['2026-11-24']);
    expect(w.open).toEqual(['2026-11-23', ...days(25, 29)]);
  });

  it('starts today when today is open', () => {
    const w = findWeekWindow(new Set(['2026-11-18']), TODAY);
    expect(w.dates[0]).toBe('2026-11-16');
    expect(w.planned).toEqual(['2026-11-18']);
  });
});

describe('describeWeekWindow', () => {
  it('says what is already planned and which days it will plan', () => {
    const w = findWeekWindow(new Set([...days(16, 22), '2026-11-24']), TODAY);
    expect(describeWeekWindow(w, TODAY)).toBe(
      'You’re all set through Sunday the 22nd, and Tuesday the 24th is already planned. Want me to plan Monday the 23rd and Wednesday the 25th to Sunday the 29th?',
    );
  });

  it('handles several planned days and no earlier run of planned days', () => {
    const w = findWeekWindow(new Set(['2026-11-18', '2026-11-20']), TODAY);
    expect(describeWeekWindow(w, TODAY)).toBe(
      'Wednesday the 18th and Friday the 20th are already planned. Want me to plan Monday the 16th to Tuesday the 17th, Thursday the 19th and Saturday the 21st to Sunday the 22nd?',
    );
  });

  it('is null when the whole week from today is open (no need to ask)', () => {
    expect(describeWeekWindow(findWeekWindow(new Set(), TODAY), TODAY)).toBeNull();
  });

  it('only mentions being set when every day before the window is planned', () => {
    const w = findWeekWindow(new Set(days(16, 22)), TODAY);
    expect(describeWeekWindow(w, TODAY)).toBe('You’re all set through Sunday the 22nd. Want me to plan Monday the 23rd to Sunday the 29th?');
  });
});

describe('week window choices', () => {
  const window = findWeekWindow(new Set([...days(16, 22), '2026-11-24']), TODAY);

  it('"Yes, plan those" plans the open days', () => {
    const done = selectWeekWindowPill(createWeekWindowSession(window), 'confirm');
    expect(done.step).toBe('done');
    expect(done.selected).toEqual(window.open);
  });

  it('"Choose days" lists the 7 days; a planned day can be added to replan it', () => {
    const choose = selectWeekWindowPill(createWeekWindowSession(window), 'choose');
    const view = getWeekWindowView(choose);
    expect(view.pills.map(p => p.label)).toEqual([
      '✓ Mon 23', 'Tue 24 · planned', '✓ Wed 25', '✓ Thu 26', '✓ Fri 27', '✓ Sat 28', '✓ Sun 29', 'Done',
    ]);
    const toggled = selectWeekWindowPill(selectWeekWindowPill(choose, '2026-11-24'), '2026-11-28');
    expect(toggled.selected).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-29']);
    const done = selectWeekWindowPill(toggled, 'done');
    expect(done.step).toBe('done');
  });

  it('cannot finish with no days chosen', () => {
    let s = selectWeekWindowPill(createWeekWindowSession(window), 'choose');
    for (const d of window.open) s = selectWeekWindowPill(s, d);
    expect(getWeekWindowView(s).pills.map(p => p.id)).not.toContain('done');
  });
});
