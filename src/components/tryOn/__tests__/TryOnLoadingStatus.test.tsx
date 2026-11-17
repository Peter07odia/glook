import React from 'react';
import { Image, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TryOnLoadingStatus } from '../TryOnLoadingStatus';

jest.mock('../frostedLoaderNative', () => ({ frostedLoaderNative: null }));
jest.mock('lucide-react-native', () => ({ Shirt: 'IconShirt', Check: 'IconCheck' }));
jest.mock('react-native-reanimated', () => {
  const React = require('react'); const RN = require('react-native');
  return { __esModule: true,
    default: { View: RN.View, Text: RN.Text, createAnimatedComponent: (c: unknown) => c },
    useSharedValue: (value: number) => React.useRef({ value }).current,
    useAnimatedStyle: (f: Function) => f(), useAnimatedProps: (f: Function) => f(),
    withTiming: (v: unknown) => v, withDelay: (_d: number, v: unknown) => v, cancelAnimation: jest.fn(),
    Easing: { cubic: (x: number) => x, in: (f: Function) => f, out: (f: Function) => f, back: () => (x: number) => x },
  };
});

const dress = { name: 'Dress', imageUrl: 'dress.jpg' }, shoes = { name: 'Shoes', imageUrl: 'shoes.jpg' };
describe('compact frosted loading row', () => {
  let tree: ReactTestRenderer;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { act(() => tree?.unmount()); jest.useRealTimers(); });
  it('retains both matched image/message pairs during a transition and removes the old pair afterward', () => {
    act(() => { tree = create(<TryOnLoadingStatus message="Fitting your dress…" activeItem={dress} visible reduceMotion={false} />); });
    act(() => tree.update(<TryOnLoadingStatus message="Matching your shoes…" activeItem={shoes} visible reduceMotion={false} />));
    expect(tree.root.findAllByType(Image).map(image => image.props.source.uri)).toEqual(['shoes.jpg', 'dress.jpg']);
    expect(JSON.stringify(tree.toJSON())).toContain('Fitting your dress…');
    expect(JSON.stringify(tree.toJSON())).toContain('Matching your shoes…');
    act(() => jest.advanceTimersByTime(680));
    expect(tree.root.findAllByType(Image).map(image => image.props.source.uri)).toEqual(['shoes.jpg']);
    expect(JSON.stringify(tree.toJSON())).not.toContain('Fitting your dress…');
  });
  it('uses the success check and a single-line fixed-width percentage at 100', () => {
    act(() => { tree = create(<TryOnLoadingStatus message="Your look is ready" progress={1} done visible reduceMotion />); });
    expect(tree.root.findByType('IconCheck' as any)).toBeTruthy();
    const number = tree.root.findByType(TextInput);
    expect(number.props.defaultValue).toBe('100');
    expect(number.props.editable).toBe(false);
    expect(tree.root.findByProps({ accessibilityRole: 'progressbar' }).props.accessibilityValue.now).toBe(100);
  });
  it('falls back to a clothing icon if a thumbnail fails', () => {
    act(() => { tree = create(<TryOnLoadingStatus message="Fitting your dress…" activeItem={dress} visible reduceMotion />); });
    act(() => tree.root.findByType(Image).props.onError());
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    expect(tree.root.findByType('IconShirt' as any)).toBeTruthy();
  });
  it('settles a hidden or reduced-motion transition without leaving the outgoing image behind', () => {
    act(() => { tree = create(<TryOnLoadingStatus message="Dress" activeItem={dress} visible reduceMotion={false} />); });
    act(() => tree.update(<TryOnLoadingStatus message="Shoes" activeItem={shoes} visible reduceMotion={false} />));
    act(() => tree.update(<TryOnLoadingStatus message="Shoes" activeItem={shoes} visible={false} reduceMotion />));
    expect(tree.root.findAllByType(Image).map(image => image.props.source.uri)).toEqual(['shoes.jpg']);
    expect(jest.getTimerCount()).toBe(0);
  });
});
