/**
 * The chat conversation for planning one calendar day. The date is fixed by
 * the calendar, so Gem asks what the day is for, reacts and asks about the
 * vibe, proposes a direction (written by the model, see dayDirection.ts), and
 * plans only once the user agrees. Every step also takes typed words. Pure.
 */
import type {
  WeekdayKey,
  WeeklyDressCode,
  WeeklyEventType,
  WeeklyPlanningContext,
  WeeklySpecialPreference,
  WeeklyTravelType,
} from '../planner/types';

export type DayOccasion = WeeklyEventType | 'day-off' | 'work' | 'travel' | 'surprise-me';

export type DayContextStep =
  | 'occasion'
  | 'vibe'
  | 'tell-me'
  | 'dress-code'
  | 'travel-type'
  | 'propose'
  | 'proposal'
  | 'ready';

export interface DayContextSession {
  /** YYYY-MM-DD, from the calendar. */
  date: string;
  step: DayContextStep;
  context: WeeklyPlanningContext;
  occasion?: DayOccasion;
  /** The vibe the user picked, as words ("dressy, evening-ready"). */
  vibe?: string;
  /** What the user typed about the day, passed to the stylist as-is. */
  note?: string;
  /** The direction Gem proposed for the day. */
  proposal?: string;
  /** The wardrobe pieces Gem's direction names; the planner builds the day around them. */
  proposalItemIds?: string[];
  /** Asking about the vibe again after "Something different". */
  again?: boolean;
}

export interface DayContextPill {
  id: string;
  label: string;
}

export interface DayContextView {
  question: string;
  pills: DayContextPill[];
  /** Waiting for Gem to write a direction (the screen calls the model, then withProposal). */
  needsProposal: boolean;
  /** The user agreed; plan the day. */
  ready: boolean;
}

interface Vibe {
  id: string;
  label: string;
  formality: [number, number];
  look: string;
  special?: WeeklySpecialPreference;
}

interface OccasionScript {
  label: string;
  /** Gem's reaction and question, with the day's name filled in. */
  ask: (day: string) => string;
  vibes: Vibe[];
}

const v = (id: string, label: string, formality: [number, number], look: string, special?: WeeklySpecialPreference): Vibe =>
  ({ id, label, formality, look, ...(special ? { special } : {}) });

/** Scripted, instant questions per occasion: warm, one question, tappable answers. */
const SCRIPTS: Partial<Record<DayOccasion, OccasionScript>> = {
  dinner: {
    label: 'dinner',
    ask: () => 'Ooh, dinner! Is it somewhere cosy and casual, or are we dressing up a bit?',
    vibes: [
      v('cosy', 'Cosy & casual', [2, 3], 'cosy, relaxed but put-together'),
      v('smart', 'Smart', [3, 4], 'smart, polished'),
      v('dressy', 'Dressy', [4, 5], 'dressy, elevated, evening-ready'),
    ],
  },
  'date-night': {
    label: 'date night',
    ask: () => 'Fun, a date! What’s the vibe: romantic, sleek, or a little edgy?',
    vibes: [
      v('romantic', 'Romantic', [3, 4], 'romantic, soft, feminine'),
      v('sleek', 'Sleek', [3, 5], 'sleek, minimal, chic'),
      v('edgy', 'Edgy', [3, 4], 'edgy, bold, confident'),
      v('casual', 'Keep it casual', [2, 3], 'casual but cute'),
    ],
  },
  meeting: {
    label: 'meeting',
    ask: () => 'Got it, a meeting. Who’s it with?',
    vibes: [
      v('team', 'My team', [3, 3], 'smart, comfortable'),
      v('clients', 'Clients', [3, 4], 'polished, confident'),
      v('leadership', 'Leadership', [4, 5], 'sharp, authoritative'),
    ],
  },
  presentation: {
    label: 'presentation',
    ask: () => 'You’re presenting, love that! How formal is the room?',
    vibes: [
      v('relaxed', 'Relaxed', [3, 4], 'confident, smart'),
      v('corporate', 'Corporate', [4, 5], 'sharp, polished, commanding'),
      v('creative', 'Creative', [3, 4], 'stylish, creative, confident'),
    ],
  },
  interview: {
    label: 'interview',
    ask: () => 'Big day! Is it a corporate place or somewhere more creative?',
    vibes: [
      v('corporate', 'Corporate', [4, 5], 'classic, sharp, professional'),
      v('creative', 'Creative', [3, 4], 'modern, stylish, polished'),
      v('startup', 'Casual startup', [3, 3], 'smart casual, approachable'),
    ],
  },
  'wedding-party': {
    label: 'celebration',
    ask: () => 'Ooh, a celebration! What kind?',
    vibes: [
      v('wedding', 'Wedding guest', [4, 5], 'elegant, celebratory'),
      v('party', 'Party', [3, 4], 'fun, glam, eye-catching'),
      v('black-tie', 'Black tie', [5, 5], 'formal, glamorous'),
    ],
  },
  worship: {
    label: 'service',
    ask: () => 'Lovely. Is it more traditional or relaxed?',
    vibes: [
      v('traditional', 'Traditional', [4, 4], 'graceful, classic', 'modest'),
      v('relaxed', 'Relaxed', [3, 3], 'neat, comfortable'),
    ],
  },
  errands: {
    label: 'errands',
    ask: () => 'Running around, so comfort’s key! Super comfy, or cute and casual?',
    vibes: [
      v('comfy', 'Super comfy', [2, 2], 'comfy, practical', 'comfort-first'),
      v('cute', 'Cute & casual', [2, 3], 'casual, cute, practical'),
    ],
  },
  'day-off': {
    label: 'day off',
    ask: day => `A day off on ${day}, love that! What are you up to?`,
    vibes: [
      v('relaxing', 'Taking it easy', [2, 2], 'relaxed, comfy', 'comfort-first'),
      v('brunch', 'Brunch or coffee', [2, 3], 'casual, cute, put-together'),
      v('out', 'Out and about', [2, 3], 'easy, stylish, walkable'),
    ],
  },
};

const OCCASION_PILLS: DayContextPill[] = [
  { id: 'work', label: 'Work' },
  { id: 'day-off', label: 'Day off' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'date-night', label: 'Date night' },
  { id: 'meeting', label: 'Meeting' },
  { id: 'presentation', label: 'Presentation' },
  { id: 'interview', label: 'Interview' },
  { id: 'wedding-party', label: 'Wedding or party' },
  { id: 'worship', label: 'Worship' },
  { id: 'errands', label: 'Errands' },
  { id: 'travel', label: 'Travel' },
  { id: 'surprise-me', label: 'Surprise me' },
];

const DRESS_CODE_PILLS: Array<[WeeklyDressCode, string]> = [
  ['casual', 'Casual'],
  ['smart-casual', 'Smart casual'],
  ['business-casual', 'Business casual'],
  ['business-professional', 'Business professional'],
  ['formal', 'Formal'],
];

const TRAVEL_PILLS: Array<[WeeklyTravelType, string]> = [
  ['flight-day', 'Flight day'],
  ['business-trip', 'Business trip'],
  ['road-trip', 'Road trip'],
  ['city-break', 'City break'],
  ['beach', 'Beach'],
  ['outdoors', 'Outdoors'],
];

const TELL_ME: DayContextPill = { id: 'tell-me', label: 'Let me tell you' };
const ACCEPT: DayContextPill = { id: 'accept', label: 'Yes, style me' };
const DIFFERENT: DayContextPill = { id: 'different', label: 'Something different' };

/** Typed words that name an occasion, checked in order. */
const TEXT_EVENTS: Array<[RegExp, WeeklyEventType]> = [
  [/\bdate\b/i, 'date-night'],
  [/\binterview/i, 'interview'],
  [/\bwedding|\bparty\b|\bgala\b/i, 'wedding-party'],
  [/\bpresent(ation|ing)\b|\bpitch\b/i, 'presentation'],
  [/\bmeeting\b/i, 'meeting'],
  [/\bdinner\b/i, 'dinner'],
  [/\bchurch\b|\bmosque\b|\btemple\b|\bworship\b|\bservice\b/i, 'worship'],
  [/\berrands?\b|\bgrocer/i, 'errands'],
];
const TEXT_WORK = /\bwork\b|\boffice\b|\bclient\b|\bjob\b/i;

const BY_JS_DAY: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const emptyContext = (): WeeklyPlanningContext => ({ events: [], travel: [], special: [] });

function weekdayOf(date: string): WeekdayKey {
  const [y, m, d] = date.split('-').map(Number);
  return BY_JS_DAY[new Date(y, m - 1, d, 12).getDay()];
}

/** "Tuesday, November 17". */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/** "Tuesday". */
const weekdayName = (date: string) => dayLabel(date).split(',')[0];

/** What the day is for, in a few words, for prompts and copy ("dinner", "a work day"). */
export function occasionWords(session: DayContextSession): string {
  const occasion = session.occasion;
  if (!occasion) return 'the day';
  if (occasion === 'work') return 'a work day';
  if (occasion === 'travel') return 'a travel day';
  if (occasion === 'surprise-me') return 'anything — surprise them';
  return SCRIPTS[occasion]?.label ?? 'the day';
}

export function createDayContextSession(date: string): DayContextSession {
  return { date, step: 'occasion', context: emptyContext() };
}

const vibePills = (occasion?: DayOccasion): DayContextPill[] =>
  [...(occasion ? SCRIPTS[occasion]?.vibes ?? [] : []).map(({ id, label }) => ({ id, label })), TELL_ME];

export function getDayContextView(session: DayContextSession): DayContextView {
  const view = (question: string, pills: DayContextPill[] = [], extra: Partial<DayContextView> = {}): DayContextView =>
    ({ question, pills, needsProposal: false, ready: false, ...extra });
  switch (session.step) {
    case 'vibe': {
      const script = session.occasion ? SCRIPTS[session.occasion] : undefined;
      const ask = session.again
        ? 'No problem! What are you feeling instead?'
        : script?.ask(weekdayName(session.date)) ?? 'Tell me a bit more about the day?';
      return view(ask, vibePills(session.occasion));
    }
    case 'tell-me':
      return view(session.again ? 'No problem! What would you like instead?' : 'Tell me more. Where are you going, and how do you want to feel?');
    case 'dress-code':
      return view(`A work day! What’s the dress code on ${weekdayName(session.date)}?`, DRESS_CODE_PILLS.map(([id, label]) => ({ id, label })));
    case 'travel-type':
      return view('Ooh, travel! What kind of trip?', TRAVEL_PILLS.map(([id, label]) => ({ id, label })));
    case 'propose':
      return view('Let me think about what would work…', [], { needsProposal: true });
    case 'proposal':
      return view(session.proposal ?? 'Want me to style it?', [ACCEPT, DIFFERENT]);
    case 'ready':
      return view(`Styling ${dayLabel(session.date)}…`, [], { ready: true });
    default:
      return view(`What’s ${dayLabel(session.date)} for?`, OCCASION_PILLS);
  }
}

/** The context for an occasion picked or typed: the day's weekday carries it. */
function contextFor(occasion: DayOccasion, day: WeekdayKey): WeeklyPlanningContext {
  if (occasion === 'day-off') return { ...emptyContext(), noWork: true };
  if (occasion === 'surprise-me') return { ...emptyContext(), surpriseMe: true };
  if (occasion === 'work' || occasion === 'travel') return emptyContext();
  return { ...emptyContext(), noWork: true, events: [{ type: occasion, days: [day] }] };
}

const propose = (session: DayContextSession, over: Partial<DayContextSession> = {}): DayContextSession =>
  ({ ...session, ...over, step: 'propose', again: false, proposal: undefined, proposalItemIds: undefined });

export function selectDayContextPill(session: DayContextSession, pillId: string): DayContextSession {
  const day = weekdayOf(session.date);
  switch (session.step) {
    case 'occasion': {
      if (!OCCASION_PILLS.some(p => p.id === pillId)) return session;
      const occasion = pillId as DayOccasion;
      const base = { ...session, occasion, context: contextFor(occasion, day) };
      if (occasion === 'work') return { ...base, step: 'dress-code' };
      if (occasion === 'travel') return { ...base, step: 'travel-type' };
      if (occasion === 'surprise-me') return propose(base);
      return { ...base, step: 'vibe' };
    }
    case 'vibe': {
      if (pillId === TELL_ME.id) return { ...session, step: 'tell-me' };
      const vibe = (session.occasion ? SCRIPTS[session.occasion]?.vibes ?? [] : []).find(x => x.id === pillId);
      if (!vibe) return session;
      const context: WeeklyPlanningContext = {
        ...session.context,
        dayStyle: { formality: vibe.formality, look: vibe.look },
        special: vibe.special ? [vibe.special] : [],
      };
      return propose(session, { context, vibe: vibe.look });
    }
    case 'dress-code': {
      const code = DRESS_CODE_PILLS.find(([id]) => id === pillId)?.[0];
      if (!code) return session;
      return propose(session, { context: { ...emptyContext(), workdays: [day], dressCode: code } });
    }
    case 'travel-type': {
      const trip = TRAVEL_PILLS.find(([id]) => id === pillId)?.[0];
      if (!trip) return session;
      return propose(session, { context: { ...emptyContext(), noWork: true, travel: [{ type: trip, days: [day] }] } });
    }
    case 'proposal': {
      if (pillId === ACCEPT.id) return acceptDirection(session);
      if (pillId === DIFFERENT.id) {
        const hasVibes = Boolean(session.occasion && SCRIPTS[session.occasion]);
        return { ...session, step: hasVibes ? 'vibe' : 'tell-me', again: true, proposal: undefined, proposalItemIds: undefined };
      }
      return session;
    }
    default:
      return session;
  }
}

/** Gem's proposed direction arrived; the user agrees or asks for something different. */
export function withProposal(session: DayContextSession, proposal: string, itemIds: string[] = []): DayContextSession {
  return { ...session, step: 'proposal', proposal, ...(itemIds.length ? { proposalItemIds: itemIds } : {}) };
}

export function acceptDirection(session: DayContextSession): DayContextSession {
  return { ...session, step: 'ready' };
}

/**
 * Typed words at any step: at the first question they can name the occasion;
 * later they add detail. Either way Gem proposes a direction next.
 */
export function applyDayContextText(session: DayContextSession, text: string): DayContextSession {
  const day = weekdayOf(session.date);
  const typed = text.trim();
  const note = [session.note, typed].filter(Boolean).join('. ');
  if (session.step === 'occasion') {
    const event = TEXT_EVENTS.find(([pattern]) => pattern.test(typed))?.[1];
    if (TEXT_WORK.test(typed)) {
      const dressCode: WeeklyDressCode = /\bformal\b/i.test(typed) ? 'business-professional' : 'business-casual';
      return propose(session, {
        occasion: 'work',
        note,
        context: { ...emptyContext(), workdays: [day], dressCode, ...(event ? { events: [{ type: event, days: [day] }] } : {}) },
      });
    }
    const occasion: DayOccasion = event ?? 'day-off';
    return propose(session, { occasion, note, context: contextFor(occasion, day) });
  }
  if (session.step === 'dress-code') {
    const dressCode: WeeklyDressCode = /\bformal\b/i.test(typed) ? 'business-professional' : 'business-casual';
    return propose(session, { note, context: { ...emptyContext(), workdays: [day], dressCode } });
  }
  return propose(session, { note });
}

/** What the planner's stylist hears about the day: the user's words and the direction they agreed to. */
export function dayPlanPreferenceText(session: DayContextSession): string {
  return [
    session.note ? `What the user said about this day: "${session.note}".` : '',
    session.proposal ? `The direction the user agreed to: "${session.proposal}". Follow it where the wardrobe allows.` : '',
  ].filter(Boolean).join(' ');
}
