import {
  applyWeeklyContextText,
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
    expect(getWeeklyContextView(session).question).toMatch(/kind of look/i);
    session = selectWeeklyContextPill(session, 'statement');
    expect(getWeeklyContextView(session).canPlan).toBe(true);
    expect(session.context.events).toEqual([
      { type: 'presentation', days: ['wed'], lookPreference: 'statement' },
    ]);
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
    expect(getWeeklyContextView(session).actions).toEqual([]);
    session = selectWeeklyContextPill(session, 'elegant');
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

  it('routes typed date-night context through day and look questions before confirmation', () => {
    let result = applyWeeklyContextText(createWeeklyContextSession(), 'Date night');
    expect(result.handled).toBe(true);
    expect(result.session.step).toBe('event-day');
    expect(getWeeklyContextView(result.session).question).toMatch(/which day/i);

    result = applyWeeklyContextText(result.session, 'Friday');
    expect(result.session.step).toBe('event-look');
    expect(getWeeklyContextView(result.session).question).toMatch(/kind of look/i);

    result = applyWeeklyContextText(result.session, 'Elegant and romantic');
    expect(result.session.step).toBe('confirm');
    expect(result.session.context.events).toEqual([
      { type: 'date-night', days: ['fri'], lookPreference: 'elegant and romantic' },
    ]);
    expect(getWeeklyContextView(result.session).actions.map(action => action.id))
      .toEqual(['plan-now', 'keep-planning']);
  });

  it('extracts a complete typed event and goes directly to Plan now or Keep planning', () => {
    const result = applyWeeklyContextText(
      createWeeklyContextSession(),
      'Date night Friday, elegant',
    );

    expect(result.handled).toBe(true);
    expect(result.session.step).toBe('confirm');
    expect(result.session.context.events).toEqual([
      { type: 'date-night', days: ['fri'], lookPreference: 'elegant' },
    ]);
  });

  it('treats an unknown typed use case as a custom occasion instead of search intent', () => {
    const result = applyWeeklyContextText(createWeeklyContextSession(), 'Gallery opening');

    expect(result.handled).toBe(true);
    expect(result.session.step).toBe('event-day');
    expect(result.session.pendingEvent).toBe('gallery opening');
  });

  it('does not turn uncertain replies into custom occasions', () => {
    for (const text of ["I don't know", 'not sure', 'help', 'whatever you think?']) {
      const result = applyWeeklyContextText(createWeeklyContextSession(), text);
      expect(result.handled).toBe(true);
      expect(result.session.step).toBe('topics');
      expect(result.session.pendingEvent).toBeUndefined();
      expect(result.session.context.events).toEqual([]);
    }
  });

  it('does not turn questions or long sentences into custom occasions', () => {
    for (const text of ['what should I do this week?', 'can you just pick something nice for me please']) {
      const result = applyWeeklyContextText(createWeeklyContextSession(), text);
      expect(result.session.step).toBe('topics');
      expect(result.session.pendingEvent).toBeUndefined();
    }
  });

  it('still accepts a typed custom occasion while on the event question', () => {
    let session = createWeeklyContextSession();
    session = selectWeeklyContextPill(session, 'events');
    const result = applyWeeklyContextText(session, 'graduation ceremony');

    expect(result.session.step).toBe('event-day');
    expect(result.session.pendingEvent).toBe('graduation ceremony');
  });

  it('routes typed workdays through the required dress-code question', () => {
    let result = applyWeeklyContextText(createWeeklyContextSession(), 'I work Monday to Friday');

    expect(result.session.step).toBe('dress-code');
    expect(result.session.context.workdays).toEqual(['mon', 'tue', 'wed', 'thu', 'fri']);

    result = applyWeeklyContextText(result.session, 'Business casual');
    expect(result.session.step).toBe('confirm');
    expect(result.session.context.dressCode).toBe('business-casual');
  });

  it('extracts a complete typed travel plan without treating it as an event', () => {
    const result = applyWeeklyContextText(
      createWeeklyContextSession(),
      'Business trip Tuesday',
    );

    expect(result.session.step).toBe('confirm');
    expect(result.session.context.travel).toEqual([
      { type: 'business-trip', days: ['tue'] },
    ]);
  });

  it('accepts a typed special priority', () => {
    const result = applyWeeklyContextText(createWeeklyContextSession(), 'Comfort first');

    expect(result.session.step).toBe('confirm');
    expect(result.session.context.special).toEqual(['comfort-first']);
  });
});
