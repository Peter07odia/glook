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
  | 'travel-type'
  | 'travel-day'
  | 'special';

export interface WeeklyContextSession {
  context: WeeklyPlanningContext;
  step: WeeklyContextStep;
  pendingEvent?: WeeklyEventType;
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
      step: 'confirm',
      pendingEvent: undefined,
      context: {
        ...session.context,
        events: [...session.context.events, { type: session.pendingEvent, days: [pillId as WeekdayKey] }],
      },
    };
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
    selections.push({ key: 'events', index, label: `${event.type.replace(/-/g, ' ')}: ${event.days.join(', ')}` });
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
  for (const event of context.events) parts.push(`Event: ${event.type} on ${event.days.join(', ')}`);
  for (const trip of context.travel) parts.push(`Travel: ${trip.type} on ${trip.days.join(', ')}`);
  if (context.special.length) parts.push(`Priorities: ${context.special.join(', ')}`);
  if (context.surpriseMe) parts.push('Stylist may choose suitable context');
  return parts.join('\n');
}
