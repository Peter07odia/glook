import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import SaveDateSheet from '../components/SaveDateSheet';
import { usePlannerStore } from '../../../lib/store/plannerStore';

jest.mock('../../../services/plannedOutfitService', () => ({ plannedOutfitService: {} }));
jest.mock('lucide-react-native', () => {
  const React = require('react');
  return Object.fromEntries(['X', 'ChevronLeft', 'ChevronRight'].map(name => [name, () => React.createElement('Icon')]));
});

let tree: ReactTestRenderer;
const select = jest.fn();
const button = (label: string) => tree.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === label)!;
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 10, 16, 12));
  select.mockClear();
  usePlannerStore.setState({ days: {}, isHydrating: false });
});
afterEach(() => { act(() => tree?.unmount()); jest.useRealTimers(); });
const render = () => act(() => { tree = create(<SaveDateSheet visible onClose={() => {}} onSelect={select} />); });
it('selects beyond seven days and across the year boundary', () => {
  render();
  act(() => button('2026-11-30').props.onPress());
  expect(select).toHaveBeenLastCalledWith('2026-11-30');
  act(() => button('Next month').props.onPress());
  act(() => button('Next month').props.onPress());
  act(() => button('2027-01-15').props.onPress());
  expect(select).toHaveBeenLastCalledWith('2027-01-15');
});
it('blocks occupied and past dates while allowing free dates', () => {
  usePlannerStore.setState({ days: { '2026-11-16': { date: '2026-11-16', outfit: { name: 'Existing', items: [{ id: 'top' } as any], createdAt: 1 } } } });
  render();
  expect(button('2026-11-16, already planned').props.disabled).toBe(true);
  act(() => button('2026-11-16, already planned').props.onPress());
  act(() => button('2026-11-15').props.onPress());
  expect(select).not.toHaveBeenCalled();
  act(() => button('2026-11-17').props.onPress());
  expect(select).toHaveBeenCalledWith('2026-11-17');
});
it('rechecks availability if a date becomes occupied after rendering', () => {
  render();
  const stalePress = button('2026-11-20').props.onPress;
  act(() => usePlannerStore.setState({ days: { '2026-11-20': { date: '2026-11-20', outfit: { name: 'New plan', items: [{ id: 'top' } as any], createdAt: 1 } } } }));
  act(() => stalePress());
  expect(select).not.toHaveBeenCalled();
});
