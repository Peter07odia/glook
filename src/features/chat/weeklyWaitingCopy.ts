/**
 * Waiting copy for the weekly planner: rotating lines shaped by what the user
 * asked for, and a line for the day the planner is choosing right now.
 * Pure apart from the ticker's timers.
 */
import type { WeekdayKey, WeeklyEventType, WeeklyPlanningContext, WeeklyTravelType } from '../planner/types';

const DAY_NAMES: Record<WeekdayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};
const WEEK_ORDER: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const BY_JS_DAY: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** What a day is for, in a few words ("date night", "interview"). */
const EVENT_WORDS: Record<WeeklyEventType, string> = {
  meeting: 'meeting',
  presentation: 'presentation',
  interview: 'interview',
  dinner: 'dinner',
  'date-night': 'date night',
  'wedding-party': 'wedding',
  worship: 'service',
  errands: 'errands',
};

/** A line about each event, said while the week is planned. */
const EVENT_LINES: Record<WeeklyEventType, string> = {
  meeting: 'Lining up something sharp for your meeting…',
  presentation: 'Finding a look that owns the room for your presentation…',
  interview: 'Picking an interview look that says hire me…',
  dinner: 'Choosing something easy and polished for dinner…',
  'date-night': 'Finding a look for date night that turns heads…',
  'wedding-party': 'Dressing you up for the wedding…',
  worship: 'Choosing something graceful for your service…',
  errands: 'Keeping errand day comfy but cute…',
};

const TRAVEL_LINES: Record<WeeklyTravelType, string> = {
  'business-trip': 'Packing polish for your business trip…',
  'flight-day': 'Planning a comfy flight-day fit…',
  'road-trip': 'Getting road-trip ready…',
  beach: 'Thinking beach days and sunshine…',
  'city-break': 'Styling you for the city break…',
  outdoors: 'Picking layers for the outdoors…',
};

const GENERAL_LINES = [
  'Finding pieces that work together…',
  'Reading the week’s weather…',
  'Matching shoes and bags…',
  'Balancing colours across the week…',
  'Making sure nothing repeats too often…',
  'Looking at every outfit like a stylist would…',
  'Putting the final touches on your week…',
];

/** "Monday to Friday" for a run of days, else "Monday, Wednesday and Friday". */
function dayRange(days: WeekdayKey[]): string {
  const sorted = WEEK_ORDER.filter(d => days.includes(d));
  if (sorted.length === 0) return '';
  const first = WEEK_ORDER.indexOf(sorted[0]);
  const consecutive = sorted.every((d, i) => WEEK_ORDER.indexOf(d) === first + i);
  if (consecutive && sorted.length > 2) return `${DAY_NAMES[sorted[0]]} to ${DAY_NAMES[sorted[sorted.length - 1]]}`;
  const names = sorted.map(d => DAY_NAMES[d]);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The rotating lines for a week plan, first the wardrobe, then the user's week, then general styling. */
export function weeklyWaitingLines(context: WeeklyPlanningContext): string[] {
  const lines = ['Checking your wardrobe…'];
  const workdays = context.noWork ? [] : context.workdays ?? [];
  if (workdays.length) lines.push(`Keeping ${dayRange(workdays)} work-ready…`);
  else lines.push('Planning relaxed days off…');
  for (const event of context.events ?? []) {
    const line = EVENT_LINES[event.type];
    if (line && !lines.includes(line)) lines.push(line);
  }
  for (const trip of context.travel ?? []) {
    const line = TRAVEL_LINES[trip.type];
    if (line && !lines.includes(line)) lines.push(line);
  }
  if (context.special?.includes('statement-looks')) lines.push('Turning the volume up with statement pieces…');
  if (context.special?.includes('comfort-first')) lines.push('Keeping every look comfortable…');
  lines.push(...GENERAL_LINES);
  return lines;
}

/** The line for the day being chosen now, e.g. "Choosing Tuesday’s work look…". */
export function dayWaitingLine(dateKey: string, context: WeeklyPlanningContext): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const weekday = BY_JS_DAY[new Date(y, m - 1, d).getDay()];
  const name = DAY_NAMES[weekday];
  const event = (context.events ?? []).find(e => e.days.includes(weekday));
  if (event) return `Choosing your ${EVENT_WORDS[event.type]} look for ${name}…`;
  const working = !context.noWork && (context.workdays ?? []).includes(weekday);
  if (working) return `Choosing ${name}’s work look…`;
  return weekday === 'sat' || weekday === 'sun' ? `Choosing ${name}’s weekend look…` : `Choosing ${name}’s day-off look…`;
}

export interface WaitingTicker {
  /** Shows a progress line now and holds it for one full interval. */
  focus(text: string): void;
  stop(): void;
}

/** Shows the first line now, then the next every interval, looping; focus() interrupts with a progress line. */
export function createWaitingTicker(opts: {
  lines: string[];
  onText: (text: string) => void;
  intervalMs?: number;
}): WaitingTicker {
  const { lines, onText } = opts;
  const intervalMs = opts.intervalMs ?? 2500;
  let index = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;
  const start = () => {
    timer = setInterval(() => {
      index = (index + 1) % lines.length;
      onText(lines[index]);
    }, intervalMs);
  };
  if (lines.length) {
    onText(lines[0]);
    if (lines.length > 1) start();
  }
  return {
    focus(text) {
      if (stopped) return;
      if (timer) clearInterval(timer);
      onText(text);
      if (lines.length > 1) start();
    },
    stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
