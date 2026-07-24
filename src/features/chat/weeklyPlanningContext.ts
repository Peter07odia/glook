import type {
  WeekdayKey,
  WeeklyDressCode,
  WeeklyEventType,
  WeeklyPlanningContext,
  WeeklySpecialPreference,
  WeeklyTravelType,
} from '../planner/types';

export type WeeklyContextStep =
  | 'topics'
  | 'confirm'
  | 'workdays'
  | 'workday-days'
  | 'dress-code'
  | 'event-type'
  | 'event-day'
  | 'event-look'
  | 'travel-type'
  | 'travel-day'
  | 'special';

export interface WeeklyContextSession {
  context: WeeklyPlanningContext;
  step: WeeklyContextStep;
  pendingEvent?: WeeklyEventType;
  pendingEventDays?: WeekdayKey[];
  pendingTravel?: WeeklyTravelType;
}

export interface WeeklyContextPill {
  id: string;
  label: string;
  kind?: 'choice' | 'action';
}

export interface WeeklyContextView {
  question: string;
  pills: WeeklyContextPill[];
  actions: WeeklyContextPill[];
  canPlan: boolean;
}

export interface WeeklyContextSelection {
  key: 'workdays' | 'dressCode' | 'events' | 'travel' | 'special' | 'surpriseMe';
  label: string;
  index?: number;
}

const weekdays: WeeklyContextPill[] = [
  ['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'],
  ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun'],
].map(([id, label]) => ({ id, label }));

const topicPills: WeeklyContextPill[] = [
  ['workdays', 'Workdays'],
  ['dress-code', 'Dress code'],
  ['events', 'Events'],
  ['travel', 'Travel'],
  ['something-special', 'Something special'],
  ['surprise-me', 'Surprise me'],
].map(([id, label]) => ({ id, label }));

const choice = (id: string, label: string): WeeklyContextPill => ({ id, label });

export function createWeeklyContextSession(): WeeklyContextSession {
  return {
    step: 'topics',
    context: { events: [], travel: [], special: [] },
  };
}

function hasCompleteContext(session: WeeklyContextSession): boolean {
  const { context } = session;
  if (context.workdays?.length && !context.dressCode) return false;
  return Boolean(
    context.surpriseMe
    || context.noWork
    || context.dressCode
    || context.workdays?.length
    || context.events.length
    || context.travel.length
    || context.special.length
  );
}

export function getWeeklyContextView(session: WeeklyContextSession): WeeklyContextView {
  const canPlan = hasCompleteContext(session);
  if (session.step === 'confirm' && canPlan) {
    return {
      question: 'Ready to plan your week, or add more details?',
      pills: [],
      actions: [
        { id: 'plan-now', label: 'Plan now', kind: 'action' },
        { id: 'keep-planning', label: 'Keep planning', kind: 'action' },
      ],
      canPlan: true,
    };
  }
  let question = 'What does your week look like? Workdays, dress code, events, travel or anything special?';
  let pills = topicPills;

  switch (session.step) {
    case 'workdays':
      question = 'Which days are workdays?';
      pills = [
        choice('mon-fri', 'Mon-Fri'),
        choice('weekends', 'Weekends'),
        choice('choose-days', 'Choose days'),
        choice('no-work', 'No work'),
      ];
      break;
    case 'workday-days':
      question = 'Choose your workdays.';
      pills = [
        ...weekdays,
        ...(session.context.workdays?.length ? [choice('done-days', 'Done')] : []),
      ];
      break;
    case 'dress-code':
      question = 'What dress code should I plan for?';
      pills = [
        choice('casual', 'Casual'),
        choice('smart-casual', 'Smart casual'),
        choice('business-casual', 'Business casual'),
        choice('business-professional', 'Business professional'),
        choice('formal', 'Formal'),
        choice('uniform', 'Uniform'),
        choice('surprise-me', 'Surprise me'),
      ];
      break;
    case 'event-type':
      question = 'What event should I plan for?';
      pills = [
        choice('meeting', 'Meeting'), choice('presentation', 'Presentation'),
        choice('interview', 'Interview'), choice('dinner', 'Dinner'),
        choice('date-night', 'Date night'), choice('wedding-party', 'Wedding/party'),
        choice('worship', 'Worship'), choice('errands', 'Errands'),
      ];
      break;
    case 'event-day':
      question = 'Which day is the event?';
      pills = weekdays;
      break;
    case 'event-look':
      question = 'What kind of look do you want?';
      pills = [
        choice('elegant', 'Elegant'), choice('romantic', 'Romantic'),
        choice('sexy', 'Sexy'), choice('casual', 'Casual'),
        choice('statement', 'Statement'), choice('minimal', 'Minimal'),
        choice('surprise-me', 'Surprise me'),
      ];
      break;
    case 'travel-type':
      question = 'What kind of travel should I plan for?';
      pills = [
        choice('business-trip', 'Business trip'), choice('flight-day', 'Flight day'),
        choice('road-trip', 'Road trip'), choice('beach', 'Beach'),
        choice('city-break', 'City break'), choice('outdoors', 'Outdoors'),
      ];
      break;
    case 'travel-day':
      question = 'Which day is the travel plan?';
      pills = weekdays;
      break;
    case 'special':
      question = 'What should I prioritize?';
      pills = [
        choice('comfort-first', 'Comfort first'), choice('modest', 'Modest'),
        choice('minimal', 'Minimal'), choice('statement-looks', 'Statement looks'),
        choice('surprise-me', 'Surprise me'),
      ];
      break;
  }

  return {
    question,
    pills,
    actions: [],
    canPlan,
  };
}

export function selectWeeklyContextPill(
  session: WeeklyContextSession,
  pillId: string,
): WeeklyContextSession {
  if (pillId === 'keep-planning') return { ...session, step: 'topics' };
  if (pillId === 'plan-now') return session;

  if (session.step === 'topics') {
    if (pillId === 'workdays') return { ...session, step: 'workdays' };
    if (pillId === 'dress-code') return { ...session, step: 'dress-code' };
    if (pillId === 'events') return { ...session, step: 'event-type' };
    if (pillId === 'travel') return { ...session, step: 'travel-type' };
    if (pillId === 'something-special') return { ...session, step: 'special' };
    if (pillId === 'surprise-me') {
      return { ...session, step: 'confirm', context: { ...session.context, surpriseMe: true } };
    }
  }

  if (session.step === 'workdays') {
    const workdays: WeekdayKey[] = pillId === 'mon-fri'
      ? ['mon', 'tue', 'wed', 'thu', 'fri']
      : pillId === 'weekends'
        ? ['sat', 'sun']
        : [];
    if (pillId === 'choose-days') {
      return { ...session, step: 'workday-days', context: { ...session.context, workdays: [], noWork: false } };
    }
    return {
      ...session,
      step: pillId === 'no-work' ? 'confirm' : 'dress-code',
      context: { ...session.context, workdays, noWork: pillId === 'no-work' },
    };
  }

  if (session.step === 'workday-days') {
    if (pillId === 'done-days') return { ...session, step: 'dress-code' };
    const day = pillId as WeekdayKey;
    const current = session.context.workdays || [];
    const workdays = current.includes(day)
      ? current.filter(value => value !== day)
      : [...current, day];
    return { ...session, context: { ...session.context, workdays } };
  }

  if (session.step === 'dress-code') {
    return {
      ...session,
      step: 'confirm',
      context: { ...session.context, dressCode: pillId as WeeklyDressCode },
    };
  }

  if (session.step === 'event-type') {
    return { ...session, step: 'event-day', pendingEvent: pillId as WeeklyEventType };
  }

  if (session.step === 'event-day' && session.pendingEvent) {
    return {
      ...session,
      step: 'event-look',
      pendingEventDays: [pillId as WeekdayKey],
    };
  }

  if (session.step === 'event-look' && session.pendingEvent && session.pendingEventDays?.length) {
    return completePendingEvent(session, pillId);
  }

  if (session.step === 'travel-type') {
    return { ...session, step: 'travel-day', pendingTravel: pillId as WeeklyTravelType };
  }

  if (session.step === 'travel-day' && session.pendingTravel) {
    return {
      ...session,
      step: 'confirm',
      pendingTravel: undefined,
      context: {
        ...session.context,
        travel: [...session.context.travel, { type: session.pendingTravel, days: [pillId as WeekdayKey] }],
      },
    };
  }

  if (session.step === 'special') {
    const value = pillId as WeeklySpecialPreference;
    return {
      ...session,
      step: 'confirm',
      context: {
        ...session.context,
        special: session.context.special.includes(value)
          ? session.context.special
          : [...session.context.special, value],
      },
    };
  }

  return session;
}

export function removeWeeklyContextSelection(
  session: WeeklyContextSession,
  key: 'workdays' | 'dressCode' | 'events' | 'travel' | 'special' | 'surpriseMe',
  index?: number,
): WeeklyContextSession {
  const context = { ...session.context };
  if ((key === 'events' || key === 'travel') && index !== undefined) {
    context[key] = context[key].filter((_, itemIndex) => itemIndex !== index) as never;
  } else if (key === 'events' || key === 'travel' || key === 'special') context[key] = [] as never;
  else delete context[key];
  if (key === 'workdays') delete context.noWork;
  const next = { ...session, context };
  return hasCompleteContext(next) ? next : { ...next, step: 'topics' };
}

export function getWeeklyContextSelections(session: WeeklyContextSession): WeeklyContextSelection[] {
  const selections: WeeklyContextSelection[] = [];
  const { context } = session;
  if (context.noWork) selections.push({ key: 'workdays', label: 'No workdays' });
  else if (context.workdays?.length) selections.push({ key: 'workdays', label: `Work: ${context.workdays.join(', ')}` });
  if (context.dressCode) selections.push({ key: 'dressCode', label: `Dress code: ${context.dressCode.replace(/-/g, ' ')}` });
  for (const [index, event] of context.events.entries()) {
    const look = event.lookPreference ? `, ${event.lookPreference.replace(/-/g, ' ')}` : '';
    selections.push({ key: 'events', index, label: `${event.type.replace(/-/g, ' ')}: ${event.days.join(', ')}${look}` });
  }
  for (const [index, travel] of context.travel.entries()) {
    selections.push({ key: 'travel', index, label: `${travel.type.replace(/-/g, ' ')}: ${travel.days.join(', ')}` });
  }
  if (context.special.length) selections.push({ key: 'special', label: context.special.map(value => value.replace(/-/g, ' ')).join(', ') });
  if (context.surpriseMe) selections.push({ key: 'surpriseMe', label: 'Surprise me' });
  return selections;
}

export function formatWeeklyPlanningContext(context: WeeklyPlanningContext): string {
  const parts: string[] = [];
  if (context.workdays?.length) parts.push(`Workdays: ${context.workdays.join(', ')}`);
  if (context.noWork) parts.push('Workdays: none');
  if (context.dressCode) parts.push(`Dress code: ${context.dressCode}`);
  for (const event of context.events) {
    parts.push(`Event: ${event.type} on ${event.days.join(', ')}${event.lookPreference ? `; desired look: ${event.lookPreference}` : ''}`);
  }
  for (const trip of context.travel) parts.push(`Travel: ${trip.type} on ${trip.days.join(', ')}`);
  if (context.special.length) parts.push(`Priorities: ${context.special.join(', ')}`);
  if (context.surpriseMe) parts.push('Stylist may choose suitable context');
  return parts.join('\n');
}

export interface WeeklyContextTextResult {
  handled: boolean;
  session: WeeklyContextSession;
}

const weekdayAliases: Array<{ day: WeekdayKey; aliases: string[] }> = [
  { day: 'mon', aliases: ['monday', 'mon'] },
  { day: 'tue', aliases: ['tuesday', 'tue', 'tues'] },
  { day: 'wed', aliases: ['wednesday', 'wed'] },
  { day: 'thu', aliases: ['thursday', 'thu', 'thurs'] },
  { day: 'fri', aliases: ['friday', 'fri'] },
  { day: 'sat', aliases: ['saturday', 'sat'] },
  { day: 'sun', aliases: ['sunday', 'sun'] },
];

const eventAliases: Array<{ type: WeeklyEventType; aliases: string[] }> = [
  { type: 'date-night', aliases: ['date night', 'date'] },
  { type: 'wedding-party', aliases: ['wedding', 'party'] },
  { type: 'presentation', aliases: ['presentation'] },
  { type: 'interview', aliases: ['interview'] },
  { type: 'meeting', aliases: ['meeting'] },
  { type: 'dinner', aliases: ['dinner'] },
  { type: 'worship', aliases: ['worship', 'church'] },
  { type: 'errands', aliases: ['errands'] },
];

const dressCodeAliases: Array<{ type: WeeklyDressCode; aliases: string[] }> = [
  { type: 'business-professional', aliases: ['business professional'] },
  { type: 'business-casual', aliases: ['business casual'] },
  { type: 'smart-casual', aliases: ['smart casual'] },
  { type: 'casual', aliases: ['casual'] },
  { type: 'formal', aliases: ['formal'] },
  { type: 'uniform', aliases: ['uniform'] },
  { type: 'surprise-me', aliases: ['surprise me'] },
];

const travelAliases: Array<{ type: WeeklyTravelType; aliases: string[] }> = [
  { type: 'business-trip', aliases: ['business trip'] },
  { type: 'flight-day', aliases: ['flight day', 'flying'] },
  { type: 'road-trip', aliases: ['road trip'] },
  { type: 'city-break', aliases: ['city break'] },
  { type: 'beach', aliases: ['beach'] },
  { type: 'outdoors', aliases: ['outdoors', 'hiking'] },
];

const specialAliases: Array<{ type: WeeklySpecialPreference; aliases: string[] }> = [
  { type: 'comfort-first', aliases: ['comfort first', 'comfortable'] },
  { type: 'statement-looks', aliases: ['statement looks', 'statement'] },
  { type: 'modest', aliases: ['modest'] },
  { type: 'minimal', aliases: ['minimal'] },
  { type: 'surprise-me', aliases: ['surprise me'] },
];

const normalizeText = (value: string) => value
  .toLowerCase()
  .replace(/[^a-z0-9\s-]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const containsPhrase = (text: string, phrase: string) =>
  new RegExp(`(?:^|\\s)${phrase.replace(/\s+/g, '\\s+')}(?:$|\\s)`, 'i').test(text);

const findWeekday = (text: string) => {
  for (const entry of weekdayAliases) {
    const alias = entry.aliases.find(value => containsPhrase(text, value));
    if (alias) return { day: entry.day, alias };
  }
  return null;
};

const findWeekdays = (text: string): WeekdayKey[] => weekdayAliases
  .filter(entry => entry.aliases.some(value => containsPhrase(text, value)))
  .map(entry => entry.day);

const findAlias = <T extends string>(
  text: string,
  entries: Array<{ type: T; aliases: string[] }>,
) => {
  for (const entry of entries) {
    const alias = entry.aliases.find(value => containsPhrase(text, value));
    if (alias) return { type: entry.type, alias };
  }
  return null;
};

const findEvent = (text: string) => {
  for (const entry of eventAliases) {
    const alias = entry.aliases.find(value => containsPhrase(text, value));
    if (alias) return { type: entry.type, alias };
  }
  return null;
};

const extractEventLook = (text: string, eventAlias: string, dayAlias?: string) => {
  let remainder = text.replace(new RegExp(`\\b${eventAlias.replace(/\s+/g, '\\s+')}\\b`, 'i'), ' ');
  if (dayAlias) remainder = remainder.replace(new RegExp(`\\b${dayAlias}\\b`, 'i'), ' ');
  remainder = remainder
    .replace(/\b(on|for|a|an|the|and|i|want|would|like|look|something|style|vibe)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return remainder || null;
};

const completePendingEvent = (
  session: WeeklyContextSession,
  lookPreference: string,
): WeeklyContextSession => ({
  ...session,
  step: 'confirm',
  pendingEvent: undefined,
  pendingEventDays: undefined,
  context: {
    ...session.context,
    events: [
      ...session.context.events,
      {
        type: session.pendingEvent!,
        days: session.pendingEventDays!,
        lookPreference: normalizeText(lookPreference),
      },
    ],
  },
});

export function applyWeeklyContextText(
  session: WeeklyContextSession,
  rawText: string,
): WeeklyContextTextResult {
  const text = normalizeText(rawText);
  if (!text) return { handled: true, session };

  if (session.step === 'confirm') {
    return applyWeeklyContextText({ ...session, step: 'topics' }, rawText);
  }

  if (session.step === 'event-look' && session.pendingEvent && session.pendingEventDays?.length) {
    return { handled: true, session: completePendingEvent(session, text) };
  }

  if (session.step === 'event-day' && session.pendingEvent) {
    const weekday = findWeekday(text);
    if (!weekday) return { handled: true, session };
    return {
      handled: true,
      session: { ...session, step: 'event-look', pendingEventDays: [weekday.day] },
    };
  }

  const dressCode = findAlias(text, dressCodeAliases);
  if (session.step === 'dress-code') {
    if (!dressCode) return { handled: true, session };
    return {
      handled: true,
      session: {
        ...session,
        step: 'confirm',
        context: { ...session.context, dressCode: dressCode.type },
      },
    };
  }

  const travel = findAlias(text, travelAliases);
  if (session.step === 'travel-day' && session.pendingTravel) {
    const weekday = findWeekday(text);
    if (!weekday) return { handled: true, session };
    return {
      handled: true,
      session: {
        ...session,
        step: 'confirm',
        pendingTravel: undefined,
        context: {
          ...session.context,
          travel: [
            ...session.context.travel,
            { type: session.pendingTravel, days: [weekday.day] },
          ],
        },
      },
    };
  }
  if (travel) {
    const weekday = findWeekday(text);
    if (!weekday) {
      return {
        handled: true,
        session: { ...session, step: 'travel-day', pendingTravel: travel.type },
      };
    }
    return {
      handled: true,
      session: {
        ...session,
        step: 'confirm',
        context: {
          ...session.context,
          travel: [...session.context.travel, { type: travel.type, days: [weekday.day] }],
        },
      },
    };
  }

  const special = findAlias(text, specialAliases);
  if (special && (session.step === 'topics' || session.step === 'special')) {
    return {
      handled: true,
      session: {
        ...session,
        step: 'confirm',
        context: {
          ...session.context,
          special: session.context.special.includes(special.type)
            ? session.context.special
            : [...session.context.special, special.type],
        },
      },
    };
  }

  const mentionsWork = containsPhrase(text, 'work')
    || containsPhrase(text, 'workdays')
    || containsPhrase(text, 'office');
  if (mentionsWork && (session.step === 'topics' || session.step === 'workdays')) {
    if (containsPhrase(text, 'no work')) {
      return {
        handled: true,
        session: {
          ...session,
          step: 'confirm',
          context: { ...session.context, workdays: [], noWork: true },
        },
      };
    }
    const isWeekdayRange = /\b(mon(day)?\s*(to|through|-)\s*fri(day)?|weekdays)\b/.test(text);
    const workdays = isWeekdayRange
      ? (['mon', 'tue', 'wed', 'thu', 'fri'] as WeekdayKey[])
      : findWeekdays(text);
    return {
      handled: true,
      session: {
        ...session,
        step: workdays.length ? 'dress-code' : 'workdays',
        context: { ...session.context, workdays, noWork: false },
      },
    };
  }

  if (dressCode && session.step === 'topics') {
    return {
      handled: true,
      session: {
        ...session,
        step: 'confirm',
        context: { ...session.context, dressCode: dressCode.type },
      },
    };
  }

  const event = findEvent(text);
  if (event) {
    const weekday = findWeekday(text);
    const look = extractEventLook(text, event.alias, weekday?.alias);
    let next: WeeklyContextSession = {
      ...session,
      step: weekday ? 'event-look' : 'event-day',
      pendingEvent: event.type,
      pendingEventDays: weekday ? [weekday.day] : undefined,
    };
    if (weekday && look) next = completePendingEvent(next, look);
    return { handled: true, session: next };
  }

  if (session.step === 'event-type') {
    return {
      handled: true,
      session: { ...session, step: 'event-day', pendingEvent: text as WeeklyEventType },
    };
  }

  // At the open "what does your week look like?" step, only treat free text as
  // a custom occasion when it plausibly names one — questions and "I don't
  // know" replies would otherwise become nonsense events like
  // "i dont know: fri".
  if (session.step === 'topics' && isLikelyCustomEvent(rawText, text)) {
    return {
      handled: true,
      session: { ...session, step: 'event-day', pendingEvent: text as WeeklyEventType },
    };
  }

  return { handled: true, session };
}

// normalizeText turns "don't" into "don t", so include those variants too.
const UNCERTAIN_PHRASES = [
  'i dont know', 'i don t know', 'dont know', 'don t know', 'i do not know',
  'not sure', 'no idea', 'idk',
  'help', 'help me', 'anything', 'whatever', 'you choose', 'you decide',
  'up to you', 'surprise', 'nothing', 'none', 'no', 'yes', 'ok', 'okay',
];

function isLikelyCustomEvent(rawText: string, normalized: string): boolean {
  if (rawText.includes('?')) return false;
  if (normalized.split(' ').length > 4) return false;
  return !UNCERTAIN_PHRASES.some(
    phrase => normalized === phrase || containsPhrase(normalized, phrase),
  );
}
