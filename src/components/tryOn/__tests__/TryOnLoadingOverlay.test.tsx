import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Modal, StyleSheet, Text } from 'react-native';
import { TryOnLoadingOverlay, type TryOnLoadingOverlayProps } from '../TryOnLoadingOverlay';
import { TRY_ON_LOADING_STILL_FRAME } from '../tryOnLoadingModel';

const mockPlay = jest.fn();
const mockPause = jest.fn();
jest.mock('lottie-react-native', () => {
  const React = require('react');
  return { __esModule: true, default: React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ play: mockPlay, pause: mockPause }));
    return React.createElement('MockLottie', props);
  }) };
});
jest.mock('lucide-react-native', () => ({ X: 'IconX', Shirt: 'IconShirt' }));

describe('TryOnLoadingOverlay', () => {
  let tree: ReactTestRenderer;
  const props = (): TryOnLoadingOverlayProps => ({
    visible: true, progress: 0.4, state: 'creating', message: 'Fitting your jacket…',
    reduceMotion: false, onMinimize: jest.fn(), onFinish: jest.fn(),
  });
  const lottie = () => tree.root.findByType('MockLottie' as any);
  beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); });
  afterEach(() => { if (tree) act(() => tree.unmount()); jest.useRealTimers(); });

  it('uses intro, seamless looping and finish segments without completing on an estimated bar value', () => {
    const value = props();
    act(() => { tree = create(<TryOnLoadingOverlay {...value} />); });
    expect(mockPlay).toHaveBeenLastCalledWith(0, 30);
    act(() => lottie().props.onAnimationFinish(false));
    expect(lottie().props.loop).toBe(true);
    expect(mockPlay).toHaveBeenLastCalledWith(30, 150);
    act(() => tree.update(<TryOnLoadingOverlay {...value} progress={0.97} />));
    expect(value.onFinish).not.toHaveBeenCalled();
    act(() => tree.update(<TryOnLoadingOverlay {...value} state="done" progress={1} />));
    expect(lottie().props.loop).toBe(false);
    expect(mockPlay).toHaveBeenLastCalledWith(330, 351);
    act(() => { lottie().props.onAnimationFinish(false); lottie().props.onAnimationFinish(false); });
    expect(value.onFinish).toHaveBeenCalledTimes(1);
  });

  it.each([{ state: 'slow' as const, frames: [150, 330] }, { state: 'saving' as const, frames: [150, 330] }])('uses the calmer segment during $state', ({ state, frames }) => {
    act(() => { tree = create(<TryOnLoadingOverlay {...props()} state={state} />); });
    expect(mockPlay).toHaveBeenLastCalledWith(...frames);
  });

  it('hands over an already-ready photo even if the native finish callback is missing', () => {
    const value = props();
    act(() => { tree = create(<TryOnLoadingOverlay {...value} />); });
    act(() => jest.advanceTimersByTime(2000));
    expect(value.onFinish).not.toHaveBeenCalled();
    act(() => tree.update(<TryOnLoadingOverlay {...value} state="done" progress={1} />));
    act(() => jest.advanceTimersByTime(750));
    expect(value.onFinish).toHaveBeenCalledTimes(1);
  });

  it('suspends playback when minimized and restarts the intro when restored', () => {
    const value = props();
    act(() => { tree = create(<TryOnLoadingOverlay {...value} />); });
    act(() => lottie().props.onAnimationFinish(false));
    const playsBeforeMinimizing = mockPlay.mock.calls.length;
    act(() => tree.update(<TryOnLoadingOverlay {...value} visible={false} />));
    expect(mockPlay).toHaveBeenCalledTimes(playsBeforeMinimizing);
    expect(value.onFinish).not.toHaveBeenCalled();
    act(() => tree.update(<TryOnLoadingOverlay {...value} />));
    expect(mockPlay).toHaveBeenLastCalledWith(0, 30);
  });

  it('falls back to a still frame if the animation fails and can still reveal a ready photo', () => {
    const value = props();
    act(() => { tree = create(<TryOnLoadingOverlay {...value} />); });
    act(() => lottie().props.onAnimationFailure());
    expect(lottie().props.progress).toBe(TRY_ON_LOADING_STILL_FRAME);
    expect(lottie().props.loop).toBe(false);
    expect(value.onFinish).not.toHaveBeenCalled();
    act(() => tree.update(<TryOnLoadingOverlay {...value} state="done" progress={1} />));
    expect(value.onFinish).toHaveBeenCalledTimes(1);
  });

  it.each(['reduced motion', 'background'] as const)('holds a still frame for %s', mode => {
    const value = { ...props(), reduceMotion: mode === 'reduced motion', state: mode === 'background' ? 'background' as const : 'creating' as const };
    act(() => { tree = create(<TryOnLoadingOverlay {...value} />); });
    expect(lottie().props.progress).toBe(TRY_ON_LOADING_STILL_FRAME);
    expect(lottie().props.loop).toBe(false);
    expect(mockPlay).not.toHaveBeenCalled();
    expect(mockPause).toHaveBeenCalled();
  });

  it('finishes immediately with reduced motion and keeps minimizing separate from cancellation', () => {
    const value = { ...props(), reduceMotion: true };
    act(() => { tree = create(<TryOnLoadingOverlay {...value} />); });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Minimize try-on progress' }).props.onPress());
    expect(value.onMinimize).toHaveBeenCalledTimes(1);
    expect(value.onFinish).not.toHaveBeenCalled();
    act(() => tree.update(<TryOnLoadingOverlay {...value} state="done" progress={1} />));
    expect(value.onFinish).toHaveBeenCalledTimes(1);
    expect(mockPlay).not.toHaveBeenCalled();
  });

  it('shows the timed percentage and message in the canvas without a modal or extra screen content', () => {
    const value = props();
    act(() => { tree = create(<TryOnLoadingOverlay {...value} />); });
    const visibleText = tree.root.findAllByType(Text).map(node => node.props.children).join(' ');
    expect(tree.root.findAllByType(Modal)).toHaveLength(0);
    expect(tree.root.findByProps({ testID: 'tryon-percentage' }).props.children.join('')).toBe('40%');
    expect(visibleText).toContain('Fitting your jacket…');
    expect(visibleText).not.toMatch(/seconds|GLOOK|YOUR SELECTION|Keep browsing|A LOOK/);
    expect(lottie().props.resizeMode).toBe('cover');
    expect(lottie().props.speed).toBe(1);
  });

  it('shares the caller image frame and displays zero, pending progress, and real completion', () => {
    const value = props();
    const frameStyle = { width: '90%' as const, height: '85%' as const, left: '5%' as const, borderRadius: 28 };
    act(() => { tree = create(<TryOnLoadingOverlay {...value} progress={0} frameStyle={frameStyle} />); });
    expect(StyleSheet.flatten(tree.root.findByProps({ testID: 'tryon-canvas-loading' }).props.style)).toMatchObject({ ...frameStyle, position: 'absolute', overflow: 'hidden' });
    expect(tree.root.findByProps({ testID: 'tryon-percentage' }).props.children.join('')).toBe('0%');
    act(() => tree.update(<TryOnLoadingOverlay {...value} progress={0.9999} />));
    expect(tree.root.findByProps({ testID: 'tryon-percentage' }).props.children.join('')).toBe('99%');
    expect(value.onFinish).not.toHaveBeenCalled();
    act(() => tree.update(<TryOnLoadingOverlay {...value} state="done" progress={1} />));
    expect(tree.root.findByProps({ testID: 'tryon-percentage' }).props.children.join('')).toBe('100%');
  });
});
