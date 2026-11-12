import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { CompactLoadingAnimation } from '../CompactLoadingAnimation';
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

describe('CompactLoadingAnimation', () => {
  let tree: ReactTestRenderer;
  const lottie = () => tree.root.findByType('MockLottie' as any);

  const render = async (element: React.ReactElement, reduceMotion = false) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduceMotion);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() } as any);
    await act(async () => { tree = create(element); });
  };

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    if (tree) act(() => tree.unmount());
    jest.restoreAllMocks();
  });

  it('plays the try-on intro once, then loops the same dot animation', async () => {
    await render(<CompactLoadingAnimation progress={0.3} />);
    expect(mockPlay).toHaveBeenLastCalledWith(0, 30);
    act(() => lottie().props.onAnimationFinish(false));
    expect(mockPlay).toHaveBeenLastCalledWith(30, 150);
    expect(lottie().props.loop).toBe(true);
    expect(lottie().props.source).toEqual(require('../../../../assets/animations/tryon-loading.json'));
  });

  it('holds a still frame when Reduce Motion is on', async () => {
    await render(<CompactLoadingAnimation progress={0.3} />, true);
    expect(lottie().props.progress).toBe(TRY_ON_LOADING_STILL_FRAME);
    expect(lottie().props.loop).toBe(false);
    expect(mockPlay).not.toHaveBeenCalled();
  });

  it('shows the estimated progress as a thin line and reports it to screen readers', async () => {
    await render(<CompactLoadingAnimation progress={0.42} accessibilityLabel="Creating your avatar" />);
    const fill = tree.root.findByProps({ testID: 'compact-loading-animation-fill' });
    expect(fill.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ width: '42%' })]));
    const root = tree.root.findByProps({ testID: 'compact-loading-animation' });
    expect(root.props.accessibilityLabel).toBe('Creating your avatar');
    expect(root.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 42 });
  });

  it('hides the progress line when no estimate is given', async () => {
    await render(<CompactLoadingAnimation />);
    expect(tree.root.findAllByProps({ testID: 'compact-loading-animation-fill' })).toHaveLength(0);
  });
});
