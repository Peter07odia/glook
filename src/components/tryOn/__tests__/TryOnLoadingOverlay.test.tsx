import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Image, Modal, StyleSheet } from 'react-native';
import { TryOnLoadingOverlay, type TryOnLoadingOverlayProps } from '../TryOnLoadingOverlay';

jest.mock('react-native-reanimated', () => {
  const React = require('react'); const RN = require('react-native');
  return {
    __esModule: true,
    default: { View: RN.View },
    useSharedValue: (value: number) => React.useRef({ value }).current,
    useAnimatedStyle: (f: Function) => f(),
    withTiming: (value: number) => value,
    withDelay: (_delay: number, value: unknown) => value,
    cancelAnimation: jest.fn(), runOnJS: (f: Function) => f,
    Easing: { cubic: (x: number) => x, inOut: (f: Function) => f, out: (f: Function) => f },
  };
});
jest.mock('../frostedLoaderNative', () => ({ frostedLoaderNative: { SkiaTryOnLoadingSurface: 'NativeFrost' } }));
jest.mock('../TryOnLoadingStatus', () => ({ TryOnLoadingStatus: 'LoadingRow' }));
jest.mock('lucide-react-native', () => ({ X: 'IconX' }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'Gradient' }));

const base = { uri: 'https://example.com/base.jpg' }, result = { uri: 'https://example.com/result.jpg' };
describe('frosted try-on presentation lifecycle', () => {
  let tree: ReactTestRenderer;
  const props = (): TryOnLoadingOverlayProps => ({ source: base, visible: true, progress: .4, state: 'creating', message: 'Fitting your jacket…', reduceMotion: false, onMinimize: jest.fn(), onFinish: jest.fn() });
  const surface = () => tree.root.findByType('NativeFrost' as any);
  const row = () => tree.root.findByType('LoadingRow' as any);
  function render(value: TryOnLoadingOverlayProps) {
    act(() => { tree = create(<TryOnLoadingOverlay {...value} />); });
    act(() => tree.root.findByProps({ testID: 'tryon-canvas-loading' }).props.onLayout({ nativeEvent: { layout: { width: 360, height: 600 } } }));
  }
  beforeEach(() => { jest.useFakeTimers(); jest.spyOn(Image, 'resolveAssetSource').mockImplementation((source: any) => source); });
  afterEach(() => { act(() => tree?.unmount()); jest.restoreAllMocks(); jest.useRealTimers(); });

  it('freezes the starting photo and waits for the matching result texture before finishing', () => {
    const value = props(); render(value);
    act(() => surface().props.onReady(base.uri));
    act(() => tree.update(<TryOnLoadingOverlay {...value} source={result} resultSource={result} state="done" progress={1} />));
    expect(surface().props.source).toBe(base.uri);
    expect(row().props.done).toBe(false);
    expect(row().props.progress).toBe(.99);
    act(() => jest.advanceTimersByTime(3000));
    expect(value.onFinish).not.toHaveBeenCalled();
    act(() => surface().props.onReady(result.uri));
    expect(row().props.done).toBe(true);
    expect(row().props.message).toBe('Your look is ready');
    act(() => jest.advanceTimersByTime(2800));
    expect(value.onFinish).toHaveBeenCalledTimes(1);
  });

  it('never completes an estimated percentage and keeps minimize separate from cancellation', () => {
    const value = { ...props(), progress: .999 }; render(value);
    act(() => surface().props.onReady(base.uri));
    act(() => jest.advanceTimersByTime(15000));
    expect(value.onFinish).not.toHaveBeenCalled();
    expect(row().props.done).toBe(false);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Minimize try-on progress' }).props.onPress());
    expect(value.onMinimize).toHaveBeenCalledTimes(1);
    expect(value.onFinish).not.toHaveBeenCalled();
  });

  it('uses a short fade for Reduce Motion and stops its fallback callback on unmount', () => {
    const value = { ...props(), state: 'done' as const, progress: 1, reduceMotion: true }; render(value);
    act(() => surface().props.onReady(base.uri));
    expect(surface().props.still).toBe(true);
    act(() => jest.advanceTimersByTime(380));
    expect(value.onFinish).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
    act(() => jest.advanceTimersByTime(5000));
    expect(value.onFinish).toHaveBeenCalledTimes(1);
  });

  it('pauses motion when minimized and does not leave a delayed completion behind', () => {
    const value = props(); render(value);
    act(() => surface().props.onReady(base.uri));
    act(() => tree.update(<TryOnLoadingOverlay {...value} visible={false} />));
    expect(tree.root.findAllByType('NativeFrost' as any)).toHaveLength(0);
    act(() => jest.advanceTimersByTime(10000));
    expect(value.onFinish).not.toHaveBeenCalled();
  });

  it('falls back if the result texture cannot decode, allowing the ready native image to show', () => {
    const value = { ...props(), state: 'done' as const, resultSource: result, progress: 1 }; render(value);
    act(() => jest.advanceTimersByTime(5000));
    expect(tree.root.findAllByType('NativeFrost' as any)).toHaveLength(0);
    act(() => jest.advanceTimersByTime(380));
    expect(value.onFinish).toHaveBeenCalledTimes(1);
  });

  it('uses the same canvas frame for video and reveals it only after the caller marks it ready', () => {
    const value = { ...props(), isVideo: true, frameStyle: { width: '90%' as const, height: '100%' as const, left: '5%' as const, borderRadius: 28 } }; render(value);
    expect(tree.root.findAllByType(Modal)).toHaveLength(0);
    expect(StyleSheet.flatten(tree.root.findByProps({ testID: 'tryon-canvas-loading' }).props.style)).toMatchObject({ ...value.frameStyle, overflow: 'hidden' });
    act(() => surface().props.onReady(base.uri));
    expect(row().props.done).toBe(false);
    act(() => tree.update(<TryOnLoadingOverlay {...value} state="done" progress={1} />));
    expect(row().props.message).toBe('Your video is ready');
    act(() => jest.advanceTimersByTime(2800));
    expect(value.onFinish).toHaveBeenCalledTimes(1);
  });
});
