import {
  acceptDirection,
  applyDayContextText,
  createDayContextSession,
  dayPlanPreferenceText,
  getDayContextView,
  selectDayContextPill,
  withProposal,
} from '../dayPlanningContext';

// 2026-11-17 is a Tuesday.
const DATE = '2026-11-17';
const start = () => createDayContextSession(DATE);

describe('day planning conversation', () => {
  it('asks about the exact date it was opened for, never which day', () => {
    const view = getDayContextView(start());
    expect(view.question).toBe('What’s Tuesday, November 17 for?');
    expect(view.pills.map(p => p.label)).toEqual(expect.arrayContaining(['Work', 'Day off', 'Dinner', 'Date night', 'Surprise me']));
    expect(view.ready).toBe(false);
    expect(view.needsProposal).toBe(false);
  });

  it('dinner does not rush to plan: it reacts and asks about the vibe', () => {
    const dinner = selectDayContextPill(start(), 'dinner');
    const view = getDayContextView(dinner);
    expect(view.ready).toBe(false);
    expect(view.needsProposal).toBe(false);
    expect(view.question).toMatch(/dinner/i);
    expect(view.question).toMatch(/\?$/);
    expect(view.pills.map(p => p.label)).toEqual(expect.arrayContaining(['Cosy & casual', 'Dressy', 'Let me tell you']));
    expect(dinner.context.events).toEqual([{ type: 'dinner', days: ['tue'] }]);
  });

  it('a vibe sets the day style, then the stylist proposes a direction before planning', () => {
    const dressy = selectDayContextPill(selectDayContextPill(start(), 'dinner'), 'dressy');
    expect(dressy.context.dayStyle?.formality).toEqual([4, 5]);
    expect(dressy.context.dayStyle?.look).toMatch(/dressy/);
    expect(getDayContextView(dressy).needsProposal).toBe(true);
    expect(getDayContextView(dressy).ready).toBe(false);

    const proposed = withProposal(dressy, 'Love it. I’m thinking your satin midi with heels. Sound good?');
    const view = getDayContextView(proposed);
    expect(view.question).toBe('Love it. I’m thinking your satin midi with heels. Sound good?');
    expect(view.pills.map(p => p.label)).toEqual(['Yes, style me', 'Something different']);
    expect(view.ready).toBe(false);

    const accepted = acceptDirection(proposed);
    expect(getDayContextView(accepted).ready).toBe(true);

    const withPieces = withProposal(dressy, 'Your red maxi with the shearling coat?', ['red-maxi', 'shearling']);
    expect(withPieces.proposalItemIds).toEqual(['red-maxi', 'shearling']);
    expect(selectDayContextPill(withPieces, 'different').proposalItemIds).toBeUndefined();
  });

  it('"Something different" goes back to the vibe question, kindly', () => {
    const proposed = withProposal(selectDayContextPill(selectDayContextPill(start(), 'dinner'), 'dressy'), 'Satin midi?');
    const again = selectDayContextPill(proposed, 'different');
    const view = getDayContextView(again);
    expect(view.question).toMatch(/no problem/i);
    expect(view.pills.map(p => p.label)).toEqual(expect.arrayContaining(['Cosy & casual', 'Smart']));
  });

  it('"Let me tell you" waits for typed words, which lead to a proposal', () => {
    const tell = selectDayContextPill(selectDayContextPill(start(), 'dinner'), 'tell-me');
    expect(getDayContextView(tell).pills).toEqual([]);
    const typed = applyDayContextText(tell, 'my in-laws, somewhere nice');
    expect(typed.note).toBe('my in-laws, somewhere nice');
    expect(typed.context.events).toEqual([{ type: 'dinner', days: ['tue'] }]);
    expect(getDayContextView(typed).needsProposal).toBe(true);
  });

  it('typing at the first question picks up the occasion and leads to a proposal', () => {
    const typed = applyDayContextText(start(), 'Dinner with my in-laws, somewhere nice');
    expect(typed.context.events).toEqual([{ type: 'dinner', days: ['tue'] }]);
    expect(getDayContextView(typed).needsProposal).toBe(true);
    const free = applyDayContextText(start(), 'brunch then a gallery');
    expect(free.context.noWork).toBe(true);
    expect(getDayContextView(free).needsProposal).toBe(true);
  });

  it('typing after a proposal adjusts it and asks again', () => {
    const proposed = withProposal(selectDayContextPill(start(), 'surprise-me'), 'A cosy knit?');
    const typed = applyDayContextText(proposed, 'more colour please');
    expect(typed.note).toBe('more colour please');
    expect(getDayContextView(typed).needsProposal).toBe(true);
  });

  it('work asks for the dress code warmly, then proposes', () => {
    const work = selectDayContextPill(start(), 'work');
    expect(getDayContextView(work).question).toMatch(/dress code/i);
    const done = selectDayContextPill(work, 'business-casual');
    expect(done.context.workdays).toEqual(['tue']);
    expect(done.context.dressCode).toBe('business-casual');
    expect(getDayContextView(done).needsProposal).toBe(true);
  });

  it('travel asks what kind of trip, then proposes', () => {
    const beach = selectDayContextPill(selectDayContextPill(start(), 'travel'), 'beach');
    expect(beach.context.travel).toEqual([{ type: 'beach', days: ['tue'] }]);
    expect(getDayContextView(beach).needsProposal).toBe(true);
  });

  it('the planner hears the user’s words and the agreed direction', () => {
    const tell = selectDayContextPill(selectDayContextPill(start(), 'dinner'), 'tell-me');
    const agreed = acceptDirection(withProposal(applyDayContextText(tell, 'my in-laws'), 'A soft knit dress with boots. Sound good?'));
    const text = dayPlanPreferenceText(agreed);
    expect(text).toMatch(/my in-laws/);
    expect(text).toMatch(/A soft knit dress with boots/);
  });
});
