import React from 'react';
import { Animated, Image, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TryOnLoadingStatus } from '../TryOnLoadingStatus';

jest.mock('lucide-react-native', () => ({ Shirt: 'IconShirt' }));

describe('loading photo and phrase carousel', () => {
  let tree: ReactTestRenderer;
  const completions: Array<(result: { finished: boolean }) => void> = [];
  const stops: jest.Mock[] = [];
  const dress = { imageUrl: 'dress.jpg', name: 'Midi dress' };
  const shoes = { imageUrl: 'shoes.jpg', name: 'Slingback pumps' };
  const text = () => tree.root.findAllByType(Text).map(node => node.props.children).join(' ');
  const image = () => tree.root.findByType(Image).props.source.uri;
  beforeEach(() => {
    completions.length = 0;
    stops.length = 0;
    jest.spyOn(Animated, 'parallel').mockImplementation(() => {
      const stop = jest.fn();
      stops.push(stop);
      return { start: callback => { if (callback) completions.push(callback); }, stop, reset: jest.fn() };
    });
  });
  afterEach(() => { act(() => tree?.unmount()); jest.restoreAllMocks(); });

  it('swipes the old photo and old phrase out together before showing the new matching pair', () => {
    act(() => { tree = create(<TryOnLoadingStatus message="Fitting your midi dress…" activeItem={dress} visible reduceMotion={false} />); });
    act(() => tree.update(<TryOnLoadingStatus message="Matching your pumps…" activeItem={shoes} visible reduceMotion={false} />));
    expect(image()).toBe('dress.jpg');
    expect(text()).toBe('Fitting your midi dress…');
    act(() => completions[0]({ finished: true }));
    expect(image()).toBe('shoes.jpg');
    expect(text()).toBe('Matching your pumps…');
    expect(Animated.parallel).toHaveBeenCalledTimes(2);
  });

  it('changes the pair immediately for reduced motion without starting a swipe', () => {
    act(() => { tree = create(<TryOnLoadingStatus message="Fitting your dress…" activeItem={dress} visible reduceMotion />); });
    act(() => tree.update(<TryOnLoadingStatus message="Matching your pumps…" activeItem={shoes} visible reduceMotion />));
    expect(image()).toBe('shoes.jpg');
    expect(text()).toBe('Matching your pumps…');
    expect(completions).toHaveLength(0);
  });

  it('keeps the message readable if a selected clothing photo fails to load', () => {
    act(() => { tree = create(<TryOnLoadingStatus message="Fitting your dress…" activeItem={dress} visible reduceMotion />); });
    act(() => tree.root.findByType(Image).props.onError());
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    expect(tree.root.findByType('IconShirt' as any)).toBeTruthy();
    expect(text()).toBe('Fitting your dress…');
  });

  it('cancels a pending swipe when hidden and restores the latest matching pair', () => {
    act(() => { tree = create(<TryOnLoadingStatus message="Fitting your dress…" activeItem={dress} visible reduceMotion={false} />); });
    act(() => tree.update(<TryOnLoadingStatus message="Matching your pumps…" activeItem={shoes} visible reduceMotion={false} />));
    act(() => tree.update(<TryOnLoadingStatus message="Matching your pumps…" activeItem={shoes} visible={false} reduceMotion={false} />));
    expect(stops[0]).toHaveBeenCalled();
    expect(image()).toBe('shoes.jpg');
    expect(text()).toBe('Matching your pumps…');
    act(() => completions[0]({ finished: true }));
    expect(completions).toHaveLength(1);
  });
});
