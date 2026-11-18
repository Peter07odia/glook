import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import JourneyCard from '../JourneyCard';
import { createJourney, type StylingJourney } from '../model';

jest.mock('../../../planner/components/OutfitCollage', () => ({ OutfitCollage: () => null }));
const { create, act } = require('react-test-renderer');

const state: StylingJourney = {
  ...createJourney('shopping'), step: 'review', optionsRequested: true,
  answers: { budgetMode: 'A total for this trip', amount: '400', currency: 'CAD' },
  plan: { intro: 'Options', directions: [], priorities: [{ id: 'p', title: 'Sandals', query: 'sandals', category: 'footwear', reason: 'For your trip', wardrobeIds: [], searchStatus: 'empty', products: [] }] },
};

function render(s = state, active = true) {
  let root: any;
  act(() => { root = create(<JourneyCard state={s} text="Options" active={active} busy={false} onAnswer={jest.fn()} onAction={jest.fn()} onProduct={jest.fn()} onTryOn={jest.fn()} />); });
  const labels = root.root.findAllByType(Text).map((node: any) => node.props.children).flat().filter((value: unknown) => typeof value === 'string');
  return { root, labels };
}

describe('shopping result controls', () => {
  it('replaces a restored currency question with the amount question', () => {
    const { root, labels } = render({ ...state, step: 'currency', plan: undefined });
    expect(labels).toContain('What is your total budget in CAD?');
    expect(labels).not.toContain('USD');
    expect(labels).not.toContain('CAD');
    act(() => root.unmount());
  });
  it('shows targeted edits instead of asking to show already-loaded options again', () => {
    const { root, labels } = render();
    expect(labels).toContain('Change budget');
    expect(labels).toContain('Change preferences');
    expect(labels).not.toContain('Show options');
    expect(labels.join(' ')).toContain('CAD 400 total');
    expect(labels.join(' ')).not.toContain('CAD 200');
    act(() => root.unmount());
  });
  it('removes obsolete action buttons from previous shopping messages', () => {
    const { root, labels } = render(state, false);
    expect(labels).not.toContain('Change budget');
    expect(root.root.findAllByType(TouchableOpacity)).toHaveLength(0);
    act(() => root.unmount());
  });
  it('offers recovery after a saved search was interrupted', () => {
    const { root, labels } = render({ ...state, optionsLoading: true });
    expect(labels).toContain('Resume options');
    expect(labels).not.toContain('Sandals');
    act(() => root.unmount());
  });
});
