import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ActivityIndicator, TouchableOpacity } from 'react-native';
import { DayLookActions, EmptyDayPlanner } from '../DayPlanActions';

const byLabel = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAllByType(TouchableOpacity).filter(n => n.props.accessibilityLabel === label);
const texts = (tree: ReactTestRenderer) =>
  tree.root.findAll(n => typeof n.type === 'string' && typeof n.props.children === 'string').map(n => n.props.children);

describe('EmptyDayPlanner', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  it('offers "Plan this day" instead of the chat hint', () => {
    const onPlan = jest.fn();
    act(() => { tree = create(<EmptyDayPlanner dateLabel="Wednesday, November 18" planning={false} onPlan={onPlan} />); });
    const [button] = byLabel(tree, 'Plan this day');
    expect(texts(tree)).toContain('Plan this day');
    expect(texts(tree).some(t => t.includes('Plan my weekly fits'))).toBe(false);
    act(() => button.props.onPress());
    expect(onPlan).toHaveBeenCalledTimes(1);
  });

  it('shows a loading state while planning and the gap rationale after', () => {
    act(() => { tree = create(<EmptyDayPlanner dateLabel="Wed" planning onPlan={jest.fn()} />); });
    expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(1);
    expect(byLabel(tree, 'Plan this day')[0].props.disabled).toBe(true);
    act(() => {
      tree.update(<EmptyDayPlanner dateLabel="Wed" planning={false} note="Your wardrobe has no shoes for this day." onPlan={jest.fn()} />);
    });
    expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(texts(tree)).toContain('Your wardrobe has no shoes for this day.');
  });
});

describe('DayLookActions', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  it('a draft offers Save to planner, Try another look and discard', () => {
    const onSave = jest.fn();
    const onTryAnother = jest.fn();
    const onDiscard = jest.fn();
    act(() => {
      tree = create(
        <DayLookActions isDraft planning={false} onSave={onSave} onTryAnother={onTryAnother} onDiscard={onDiscard} discardLabel="Keep saved look" />,
      );
    });
    act(() => byLabel(tree, 'Save to planner')[0].props.onPress());
    act(() => byLabel(tree, 'Try another look')[0].props.onPress());
    act(() => byLabel(tree, 'Keep saved look')[0].props.onPress());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onTryAnother).toHaveBeenCalledTimes(1);
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('a saved look offers only Try another look, disabled while planning, with any note', () => {
    act(() => {
      tree = create(<DayLookActions isDraft={false} planning onTryAnother={jest.fn()} note="No other look works with the pieces you kept." />);
    });
    expect(byLabel(tree, 'Save to planner')).toHaveLength(0);
    expect(byLabel(tree, 'Try another look')[0].props.disabled).toBe(true);
    expect(texts(tree)).toContain('No other look works with the pieces you kept.');
  });
});

describe('planning another day', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  it('"Plan this day" is disabled and says so while another day plans', () => {
    const onPlan = jest.fn();
    act(() => { tree = create(<EmptyDayPlanner dateLabel="Wed" planning={false} busyElsewhere onPlan={onPlan} />); });
    const [button] = byLabel(tree, 'Planning another day…');
    expect(button.props.disabled).toBe(true);
    expect(button.props.accessibilityState).toEqual({ disabled: true, busy: false });
    expect(texts(tree)).toContain('Planning another day…');
    expect(byLabel(tree, 'Plan this day')).toHaveLength(0);
  });

  it('"Try another look" is disabled and says so while another day plans', () => {
    act(() => { tree = create(<DayLookActions isDraft={false} planning={false} busyElsewhere onTryAnother={jest.fn()} />); });
    const [button] = byLabel(tree, 'Planning another day…');
    expect(button.props.disabled).toBe(true);
  });
});
