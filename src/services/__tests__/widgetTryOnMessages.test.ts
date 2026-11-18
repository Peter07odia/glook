import {
  describeWidgetTryOnSelectionIssue,
  describeWidgetTryOnState,
} from '../widgetTryOnMessages';

describe('widget try-on user messages', () => {
  it('names the planned item whose image is missing during preflight', () => {
    expect(describeWidgetTryOnSelectionIssue({
      items: [],
      canGenerate: false,
      missingSlots: [],
      duplicateSlots: [],
      missingImageItems: ['Leather shoes'],
    })).toEqual({
      title: 'Item image required',
      message: 'Add a usable image for Leather shoes. Open Edit outfit and replace or re-save that item before enabling try-on.',
    });
  });

  it('explains that a matching set and shoes form a complete planner try-on', () => {
    const issue = describeWidgetTryOnState({
      status: 'needs_action',
      errorCode: 'INCOMPLETE_CORE_OUTFIT',
      errorMessage: 'Approved outfit is incomplete.',
    });

    expect(issue?.message).toContain('matching set or dress');
    expect(issue?.message).toContain('include shoes');
  });

  it('uses a safe item name from a missing-image backend message', () => {
    expect(describeWidgetTryOnState({
      status: 'needs_action',
      errorCode: 'MISSING_ITEM_IMAGE',
      errorMessage: 'Green matching set needs an image for widget try-on.',
    })?.message).toContain('Green matching set has no usable image');
  });

  it('does not expose an unknown raw backend error', () => {
    const issue = describeWidgetTryOnState({
      status: 'failed',
      errorCode: 'HTTP_500',
      errorMessage: 'internal provider details',
    });

    expect(issue?.message).not.toContain('internal provider details');
    expect(issue?.title).toBe('Planned try-on could not finish');
  });
});

describe('resolveWidgetTryOnGuidance', () => {
  const { resolveWidgetTryOnGuidance } = require('../widgetTryOnMessages');
  const noJob = { status: null, errorCode: null, errorMessage: null };

  it('explains the off switch when the user arrives from the widget', () => {
    expect(resolveWidgetTryOnGuidance({ state: noJob, toggleOn: false, selectionIssue: null, openedFromWidget: true }))
      .toMatchObject({ title: 'Widget try-on is off for this day', action: 'enable' });
  });

  it('asks for an outfit fix first when the switch is off because the look is incomplete', () => {
    const selectionIssue = { title: 'Complete the outfit first', message: 'Needs shoes.' };
    expect(resolveWidgetTryOnGuidance({ state: noJob, toggleOn: false, selectionIssue, openedFromWidget: true }))
      .toEqual({ ...selectionIssue, action: 'edit' });
  });

  it('stays quiet about an off switch the user chose inside the planner', () => {
    expect(resolveWidgetTryOnGuidance({ state: noJob, toggleOn: false, selectionIssue: null, openedFromWidget: false })).toBeNull();
  });

  it('routes each failure to the place that fixes it', () => {
    const guide = (errorCode: string) => resolveWidgetTryOnGuidance({
      state: { status: 'needs_action', errorCode, errorMessage: null }, toggleOn: true, selectionIssue: null, openedFromWidget: true,
    });
    expect(guide('MISSING_ITEM_IMAGE')?.action).toBe('edit');
    expect(guide('INCOMPLETE_CORE_OUTFIT')?.action).toBe('edit');
    expect(guide('MISSING_PRIMARY_CUSTOM_AVATAR')?.action).toBe('avatar');
    expect(guide('OUTFIT_CHANGED_AFTER_GENERATION')?.action).toBe('update');
    expect(guide('TRYON_DAILY_RATE_LIMIT')).toMatchObject({ title: 'Daily try-on limit reached' });
    expect(guide('TRYON_DAILY_RATE_LIMIT')?.action).toBeUndefined();
  });
});
