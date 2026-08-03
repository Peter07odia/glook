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
