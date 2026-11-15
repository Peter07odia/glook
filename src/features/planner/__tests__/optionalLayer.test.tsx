import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';
import { OutfitCollage } from '../components/OutfitCollage';
import { addOptionalLayer } from '../optionalLayer';
import { normalizePlannedOutfit } from '../plannerSnapshot';
import type { OutfitItem, PlannedOutfit } from '../types';

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const Icon = () => React.createElement('MockIcon');
  return { Plus: Icon, Check: Icon, RefreshCw: Icon, Pin: Icon };
});

const piece = (id: string, name: string, category: OutfitItem['category']): OutfitItem => ({
  id,
  name,
  image: `https://img/${id}.jpg`,
  source: 'wardrobe',
  wardrobeItemId: id,
  category,
  ownershipSource: 'owned',
});

const moto = piece('moto', 'Black Leather Moto Jacket', 'outerwear');
const outfit: PlannedOutfit = {
  name: 'Monday look',
  items: [piece('dress', 'Grey Knit Maxi Dress', 'dresses'), piece('boots', 'Black Ankle Boots', 'footwear'), piece('bag', 'Tan Tote Bag', 'accessories')],
  createdAt: 1,
  optionalLayer: moto,
};

describe('addOptionalLayer', () => {
  it('moves the layer into the outfit before the accessories and clears the offer', () => {
    const merged = addOptionalLayer(outfit);
    expect(merged.items.map(i => i.id)).toEqual(['dress', 'boots', 'moto', 'bag']);
    expect(merged.optionalLayer).toBeUndefined();
    expect(outfit.optionalLayer).toBe(moto); // not mutated
  });

  it('is a no-op without an optional layer, and keeps an old entry with outerwear as it is', () => {
    const old: PlannedOutfit = { ...outfit, optionalLayer: undefined, items: [...outfit.items, moto] };
    expect(addOptionalLayer(old)).toBe(old);
  });
});

describe('saved planner entries', () => {
  it('an old entry with outerwear keeps it and gains no optional layer', () => {
    const old: PlannedOutfit = { name: 'Old', createdAt: 1, items: [...outfit.items, moto] };
    const loaded = normalizePlannedOutfit(old);
    expect(loaded.items.map(i => i.id)).toContain('moto');
    expect('optionalLayer' in loaded).toBe(false);
  });

  it('a saved entry keeps its optional layer offer', () => {
    expect(normalizePlannedOutfit(outfit).optionalLayer?.id).toBe('moto');
  });
});

describe('OutfitCollage optional layer line', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));
  const texts = () => tree.root.findAllByType(Text).map(t => [t.props.children].flat().join(''));
  const addButton = () =>
    tree.root.findAllByType(TouchableOpacity).find(n => n.props.accessibilityLabel === 'Add the optional layer: Black Leather Moto Jacket');

  it('shows the line under the pieces with an Add button that adds the layer', () => {
    const onAddOptionalLayer = jest.fn();
    act(() => {
      tree = create(<OutfitCollage outfit={outfit} dateLabel="2026-11-16" onAddOptionalLayer={onAddOptionalLayer} />);
    });
    expect(texts()).toContain("Optional layer: the jacket — if it's chilly");
    act(() => addButton()!.props.onPress());
    expect(onAddOptionalLayer).toHaveBeenCalledTimes(1);
  });

  it('shows the line without a button when no handler is given, and nothing without a layer', () => {
    act(() => {
      tree = create(<OutfitCollage outfit={outfit} dateLabel="2026-11-16" />);
    });
    expect(texts()).toContain("Optional layer: the jacket — if it's chilly");
    expect(addButton()).toBeUndefined();
    act(() => tree.update(<OutfitCollage outfit={{ ...outfit, optionalLayer: undefined }} dateLabel="2026-11-16" />));
    expect(texts().some(t => t.startsWith('Optional layer'))).toBe(false);
  });
});
