/**
 * Which week "Plan my week" plans: the 7 days from the first day with no saved
 * outfit. Days already planned in that window are kept unless the user picks
 * them to replan. Gem says what it found before asking about the week. Pure.
 */

export interface WeekWindow {
  /** The 7 days, YYYY-MM-DD, from the first open day. */
  dates: string[];
  /** Days in the window that already have a saved outfit. */
  planned: string[];
  /** Days in the window with nothing planned. */
  open: string[];
}

export interface WeekWindowSession {
  window: WeekWindow;
  step: 'confirm' | 'choose' | 'done';
  /** Days to plan; a planned day here is replanned. */
  selected: string[];
}

export interface WeekWindowPill {
  id: string;
  label: string;
}

const LOOKAHEAD_DAYS = 120;
const WEEK = 7;

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayAt = (base: Date, offset: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, 12);
const parse = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export function findWeekWindow(plannedDates: ReadonlySet<string>, today: Date = new Date()): WeekWindow {
  let start = 0;
  while (start < LOOKAHEAD_DAYS && plannedDates.has(keyOf(dayAt(today, start)))) start += 1;
  const dates = Array.from({ length: WEEK }, (_, i) => keyOf(dayAt(today, start + i)));
  return {
    dates,
    planned: dates.filter(d => plannedDates.has(d)),
    open: dates.filter(d => !plannedDates.has(d)),
  };
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** "Sunday the 22nd". */
export function longDay(key: string): string {
  const d = parse(key);
  return `${d.toLocaleDateString('en-US', { weekday: 'long' })} the ${ordinal(d.getDate())}`;
}

/** "Mon 23". */
const shortDay = (key: string) => {
  const d = parse(key);
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`;
};

const joinList = (parts: string[]) =>
  parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;

/** Runs of consecutive days as "Monday the 23rd" or "Wednesday the 25th to Sunday the 29th". */
function describeDays(keys: string[]): string {
  const runs: string[][] = [];
  for (const key of keys) {
    const run = runs[runs.length - 1];
    const prev = run?.[run.length - 1];
    if (prev && keyOf(dayAt(parse(prev), 1)) === key) run.push(key);
    else runs.push([key]);
  }
  return joinList(runs.map(r => (r.length === 1 ? longDay(r[0]) : `${longDay(r[0])} to ${longDay(r[r.length - 1])}`)));
}

/**
 * Gem's opening line for a week plan, or null when the whole week from today
 * is open and there is nothing to say.
 */
export function describeWeekWindow(window: WeekWindow, today: Date = new Date()): string | null {
  const startsLater = window.dates[0] !== keyOf(dayAt(today, 0));
  if (!startsLater && window.planned.length === 0) return null;
  const parts: string[] = [];
  if (startsLater) parts.push(`You’re all set through ${longDay(keyOf(dayAt(parse(window.dates[0]), -1)))}`);
  if (window.planned.length) {
    const planned = `${describeDays(window.planned)} ${window.planned.length === 1 ? 'is' : 'are'} already planned`;
    parts.push(startsLater ? `and ${planned}` : planned);
  }
  return `${parts.join(', ')}. Want me to plan ${describeDays(window.open)}?`;
}

export function createWeekWindowSession(window: WeekWindow): WeekWindowSession {
  return { window, step: 'confirm', selected: [...window.open] };
}

export function getWeekWindowView(session: WeekWindowSession): { pills: WeekWindowPill[] } {
  if (session.step === 'confirm') {
    return { pills: [{ id: 'confirm', label: 'Yes, plan those' }, { id: 'choose', label: 'Choose days' }] };
  }
  if (session.step === 'choose') {
    const planned = new Set(session.window.planned);
    const selected = new Set(session.selected);
    const days = session.window.dates.map(d => ({
      id: d,
      label: selected.has(d) ? `✓ ${shortDay(d)}` : planned.has(d) ? `${shortDay(d)} · planned` : shortDay(d),
    }));
    return { pills: [...days, ...(session.selected.length ? [{ id: 'done', label: 'Done' }] : [])] };
  }
  return { pills: [] };
}

export function selectWeekWindowPill(session: WeekWindowSession, pillId: string): WeekWindowSession {
  if (session.step === 'confirm') {
    if (pillId === 'confirm') return { ...session, step: 'done', selected: [...session.window.open] };
    if (pillId === 'choose') return { ...session, step: 'choose' };
    return session;
  }
  if (session.step === 'choose') {
    if (pillId === 'done') return session.selected.length ? { ...session, step: 'done' } : session;
    if (!session.window.dates.includes(pillId)) return session;
    const has = session.selected.includes(pillId);
    const next = has ? session.selected.filter(d => d !== pillId) : [...session.selected, pillId];
    return { ...session, selected: session.window.dates.filter(d => next.includes(d)) };
  }
  return session;
}
