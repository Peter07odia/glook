import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import { OutfitCollage } from '../OutfitCollage';
import type { OutfitItem, PlannedOutfit } from '../../types';

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const Icon = () => React.createElement('MockIcon');
  return { Plus: Icon, Check: Icon, RefreshCw: Icon, Pin: Icon };
});

const piece = (id: string, category: OutfitItem['category']): OutfitItem => ({
  id,
  name: `${id} name`,
  image: `https://img/${id}.jpg`,
  source: 'wardrobe',
  wardrobeItemId: `w-${id}`,
  category,
});

const outfit: PlannedOutfit = {
  name: 'Monday look',
  items: [piece('top', 'tops'), piece('jeans', 'bottoms'), piece('boots', 'footwear')],
  createdAt: 1,
  rationale: 'Day off: the boots carry the jeans.',
};

describe('OutfitCollage "Keep this piece"', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  const pins = () => tree.root.findAllByType(TouchableOpacity).filter(
    n => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Keep this piece'),
  );

  it('shows no pin toggle without onTogglePin', () => {
    act(() => { tree = create(<OutfitCollage outfit={outfit} dateLabel="2026-11-16" />); });
    expect(pins()).toHaveLength(0);
  });

  it('shows a pin toggle on each wardrobe tile, reflecting and toggling the kept state', () => {
    const onTogglePin = jest.fn();
    act(() => {
      tree = create(
        <OutfitCollage outfit={outfit} dateLabel="2026-11-16" pinnedItemIds={['w-jeans']} onTogglePin={onTogglePin} />,
      );
    });
    const found = pins();
    expect(found).toHaveLength(3);
    expect(found.map(p => p.props.accessibilityState)).toEqual([
      { selected: false },
      { selected: true },
      { selected: false },
    ]);
    act(() => found[2].props.onPress());
    expect(onTogglePin).toHaveBeenCalledWith(outfit.items[2], 2);
  });

  it('never offers a pin on a suggestion tile', () => {
    const withSuggestion: PlannedOutfit = {
      ...outfit,
      items: [...outfit.items, { id: 'find-bag', name: 'Black bag', source: 'suggestion' }],
    };
    act(() => {
      tree = create(<OutfitCollage outfit={withSuggestion} dateLabel="2026-11-16" onTogglePin={jest.fn()} />);
    });
    expect(pins()).toHaveLength(3);
  });
});
