import {
  createWeeklyContextSession,
  getWeeklyContextView,
  removeWeeklyContextSelection,
  selectWeeklyContextPill,
} from '../weeklyPlanningContext';

describe('weekly planning context', () => {
  it('requires a dress code after workdays before Plan now is available', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'workdays');
    session = selectWeeklyContextPill(session, 'mon-fri');

    expect(getWeeklyContextView(session).question).toMatch(/dress code/i);
    expect(getWeeklyContextView(session).canPlan).toBe(false);

    session = selectWeeklyContextPill(session, 'business-professional');
    const confirmation = getWeeklyContextView(session);
    expect(session.step).toBe('confirm');
    expect(confirmation.canPlan).toBe(true);
    expect(confirmation.pills).toEqual([]);
    expect(confirmation.actions.map(action => action.id)).toEqual(['plan-now', 'keep-planning']);
  });

  it('requires an assigned day for an event', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'events');
    session = selectWeeklyContextPill(session, 'presentation');

    expect(getWeeklyContextView(session).canPlan).toBe(false);
    session = selectWeeklyContextPill(session, 'wed');
    expect(getWeeklyContextView(session).canPlan).toBe(true);
    expect(session.context.events).toEqual([{ type: 'presentation', days: ['wed'] }]);
  });

  it('keeps Plan now available while the user continues adding context', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'surprise-me');
    expect(session.step).toBe('confirm');
    session = selectWeeklyContextPill(session, 'keep-planning');
    expect(session.step).toBe('topics');
    expect(getWeeklyContextView(session).actions).toEqual([]);
    expect(getWeeklyContextView(session).pills.map(pill => pill.id)).toContain('something-special');
    session = selectWeeklyContextPill(session, 'something-special');

    expect(getWeeklyContextView(session).canPlan).toBe(true);
  });

  it('never mixes confirmation actions with dependent choice pills', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'events');

    const eventChoices = getWeeklyContextView(session);
    expect(eventChoices.pills.length).toBeGreaterThan(0);
    expect(eventChoices.actions).toEqual([]);

    session = selectWeeklyContextPill(session, 'dinner');
    session = selectWeeklyContextPill(session, 'fri');
    const confirmation = getWeeklyContextView(session);
    expect(confirmation.pills).toEqual([]);
    expect(confirmation.actions).toHaveLength(2);
  });

  it('supports removable selected context pills', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'dress-code');
    session = selectWeeklyContextPill(session, 'smart-casual');
    session = removeWeeklyContextSelection(session, 'dressCode');

    expect(session.context.dressCode).toBeUndefined();
    expect(getWeeklyContextView(session).canPlan).toBe(false);
  });

  it('supports choosing individual workdays before asking for dress code', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'workdays');
    session = selectWeeklyContextPill(session, 'choose-days');
    session = selectWeeklyContextPill(session, 'tue');
    session = selectWeeklyContextPill(session, 'thu');
    session = selectWeeklyContextPill(session, 'done-days');

    expect(session.context.workdays).toEqual(['tue', 'thu']);
    expect(getWeeklyContextView(session).question).toMatch(/dress code/i);
  });

  it('treats No work as a complete context block', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'workdays');
    session = selectWeeklyContextPill(session, 'no-work');

    expect(session.context.noWork).toBe(true);
    expect(getWeeklyContextView(session).canPlan).toBe(true);
  });

  it('assigns travel to a selected day', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'travel');
    session = selectWeeklyContextPill(session, 'flight-day');
    session = selectWeeklyContextPill(session, 'sat');

    expect(session.context.travel).toEqual([{ type: 'flight-day', days: ['sat'] }]);
  });

  it.each(['casual', 'smart-casual', 'business-casual', 'business-professional', 'formal', 'uniform', 'surprise-me'])(
    'accepts the %s dress-code branch',
    dressCode => {
      let session = createWeeklyContextSession();
      session = selectWeeklyContextPill(session, 'dress-code');
      session = selectWeeklyContextPill(session, dressCode);
      expect(session.context.dressCode).toBe(dressCode);
      expect(getWeeklyContextView(session).canPlan).toBe(true);
    },
  );
});
