import React from 'react';
import { Image, TouchableOpacity } from 'react-native';
import { SearchEmptyState } from '../EmptyStates';

const { act, create } = require('react-test-renderer');
jest.mock('lucide-react-native', () => ({
  Search: 'SearchIcon', Heart: 'HeartIcon', Clock: 'ClockIcon',
  Sparkles: 'SparklesIcon', RefreshCw: 'RefreshIcon',
}));

const labels = (tree: any) => tree.root.findAllByType(TouchableOpacity).map((node: any) => node.props.accessibilityLabel);

describe('Search landing', () => {
  let tree: any;
  afterEach(() => { if (tree) act(() => tree.unmount()); });

  it('shows explore chips and no Recents section when there is no history', () => {
    const onSearch = jest.fn();
    act(() => { tree = create(React.createElement(SearchEmptyState, { onTrendingSearch: onSearch })); });
    expect(labels(tree)).toEqual([
      'Search for Sneakers', 'Search for Jackets', 'Search for Jeans',
      'Search for Knitwear', 'Search for Bags', 'Search for Sunglasses',
    ]);
    act(() => tree.root.findAllByType(TouchableOpacity)[0].props.onPress());
    expect(onSearch).toHaveBeenCalledWith('Sneakers');
    const output = JSON.stringify(tree.toJSON());
    expect(output).toContain('Explore');
    expect(output).not.toContain('Recents');
  });

  it('shows recents as pills with a Clear action and resubmits the selected query', () => {
    const onSearch = jest.fn();
    const onClear = jest.fn();
    act(() => { tree = create(React.createElement(SearchEmptyState, {
      recentSearches: ['Black loafers', 'Blue jeans'],
      chips: [{ label: 'Bags', query: 'Bags', image: 'https://img.example/bag.jpg' }],
      onTrendingSearch: onSearch,
      onClearRecents: onClear,
    })); });
    expect(labels(tree)).toEqual([
      'Clear recent searches', 'Search for Black loafers', 'Search for Blue jeans', 'Search for Bags',
    ]);
    const buttons = tree.root.findAllByType(TouchableOpacity);
    act(() => buttons[1].props.onPress());
    expect(onSearch).toHaveBeenCalledWith('Black loafers');
    act(() => buttons[0].props.onPress());
    expect(onClear).toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain('Recents');
    expect(tree.root.findAllByType(Image)[0].props.source).toEqual({ uri: 'https://img.example/bag.jpg' });
  });

  it('keeps the landing free of camera hint copy', () => {
    act(() => { tree = create(React.createElement(SearchEmptyState)); });
    expect(JSON.stringify(tree.toJSON())).not.toContain('Tap the camera');
  });
});
