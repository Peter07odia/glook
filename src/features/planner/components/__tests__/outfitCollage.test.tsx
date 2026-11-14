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
      { checked: false },
      { checked: true },
      { checked: false },
    ]);
    for (const p of found) {
      expect(p.props.accessibilityRole).toBe('togglebutton');
      // 32pt visual target plus an 8pt hit slop on every side: 48pt to touch.
      const style = [p.props.style].flat(Infinity as 1).reduce((a: any, x: any) => ({ ...a, ...(x || {}) }), {});
      expect(style.width).toBe(32);
      expect(style.height).toBe(32);
      expect(p.props.hitSlop).toEqual({ top: 8, bottom: 8, left: 8, right: 8 });
    }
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

describe('OutfitCollage pins only pieces the planner honours', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  it('pins core, footwear, bags and outerwear; not other accessories', () => {
    const mixed: PlannedOutfit = {
      name: 'Look',
      createdAt: 1,
      items: [
        piece('dress', 'dresses'),
        piece('boots', 'footwear'),
        piece('coat', 'outerwear'),
        { ...piece('tote', 'accessories'), name: 'Black Leather Tote' },
        { ...piece('earrings', 'accessories'), name: 'Gold Hoop Earrings' },
        { ...piece('belt', 'accessories'), name: 'Brown Belt' },
      ],
    };
    act(() => { tree = create(<OutfitCollage outfit={mixed} dateLabel="2026-11-16" onTogglePin={jest.fn()} />); });
    const labels = tree.root.findAllByType(TouchableOpacity)
      .map(n => n.props.accessibilityLabel)
      .filter((l: unknown): l is string => typeof l === 'string' && l.startsWith('Keep this piece'));
    expect(labels).toEqual([
      'Keep this piece: dress name',
      'Keep this piece: boots name',
      'Keep this piece: coat name',
      'Keep this piece: Black Leather Tote',
    ]);
  });
});

describe('OutfitCollage complete-look grid', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  const { ScrollView, FlatList } = require('react-native');
  const flat = (style: unknown): Record<string, unknown> =>
    ([style].flat(Infinity as 1) as unknown[]).reduce<Record<string, unknown>>(
      (acc, s) => ({ ...acc, ...((s as object) || {}) }),
      {},
    );
  const tiles = () => tree.root.findAll(n => n.props.testID === 'outfit-collage-tile' && typeof n.type === 'string');

  const fivePiece: PlannedOutfit = {
    name: 'Cold Monday',
    items: [
      piece('top', 'tops'),
      piece('jeans', 'bottoms'),
      piece('boots', 'footwear'),
      piece('coat', 'outerwear'),
      piece('tote', 'accessories'),
    ],
    createdAt: 1,
    rationale: 'Monday, 41°F: the tote repeats the black of the coat.',
  };

  it('shows all five pieces at once in three columns, with no horizontal scroller', () => {
    const onItemPress = jest.fn();
    act(() => { tree = create(<OutfitCollage outfit={fivePiece} dateLabel="2026-11-16" onItemPress={onItemPress} />); });
    expect(tiles()).toHaveLength(5);
    expect(tree.root.findAllByType(ScrollView)).toHaveLength(0);
    expect(tree.root.findAllByType(FlatList)).toHaveLength(0);
    expect(tiles().map(tile => flat(tile.props.style).width)).toEqual(Array(5).fill('31%'));
    // Gutters only between columns: the third tile of each row has none.
    expect(tiles().map(tile => flat(tile.props.style).marginRight)).toEqual(['2.5%', '2.5%', 0, '2.5%', '2.5%']);
    // Per-item taps and the rationale stay.
    const pressables = tree.root.findAllByType(TouchableOpacity).filter(n => n.props.accessibilityLabel === 'View tote name');
    act(() => pressables[0].props.onPress());
    expect(onItemPress).toHaveBeenCalledWith(fivePiece.items[4], 4);
    expect(tree.root.findAll(n => n.props.children === fivePiece.rationale && typeof n.type === 'string')).toHaveLength(1);
  });

  it('uses two columns for up to four pieces', () => {
    act(() => { tree = create(<OutfitCollage outfit={outfit} dateLabel="2026-11-16" />); });
    expect(tiles()).toHaveLength(3);
    for (const tile of tiles()) expect(flat(tile.props.style).width).toBe('48%');
  });
});
