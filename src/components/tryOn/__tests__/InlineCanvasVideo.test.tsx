import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  InlineCanvasVideo,
  formatPlaybackTime,
  getRelativeSeekPosition,
} from '../InlineCanvasVideo';

jest.mock('expo-av', () => {
  const React = require('react');
  return {
    ResizeMode: { COVER: 'cover' },
    Video: React.forwardRef((props: Record<string, unknown>, _ref: unknown) =>
      React.createElement('MockVideo', props)),
  };
});

describe('InlineCanvasVideo', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  });

  it('formats playback time and clamps relative seeking', () => {
    expect(formatPlaybackTime(65_000)).toBe('1:05');
    expect(formatPlaybackTime(undefined)).toBe('0:00');
    expect(getRelativeSeekPosition(75_000, 10_000, 80_000)).toBe(80_000);
    expect(getRelativeSeekPosition(5_000, -10_000, 80_000)).toBe(0);
  });

  it('keeps every playback control visible outside the cropped video surface', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<InlineCanvasVideo uri="https://videos/look.mp4" onError={jest.fn()} />);
    });

    const labels = renderer.root
      .findAll(node => typeof node.props.accessibilityLabel === 'string')
      .map(node => node.props.accessibilityLabel);

    expect(labels).toEqual(expect.arrayContaining([
      'Seek video',
      'Rewind 10 seconds',
      'Pause video',
      'Forward 10 seconds',
      'Unmute video',
      'Enter fullscreen',
    ]));

    const video = renderer.root.findByProps({ testID: 'inline-canvas-video-surface' });
    expect(video.props.useNativeControls).toBe(false);
    expect(video.props.shouldPlay).toBe(true);
    expect(video.props.isLooping).toBe(true);
    expect(video.props.isMuted).toBe(true);
  });

  it('hides and restores controls when the video surface is tapped', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<InlineCanvasVideo uri="https://videos/look.mp4" onError={jest.fn()} />);
    });

    const toggle = renderer.root.findByProps({ accessibilityLabel: 'Toggle video controls' });
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Rewind 10 seconds' }).length)
      .toBeGreaterThan(0);

    act(() => toggle.props.onPress());
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Rewind 10 seconds' })).toHaveLength(0);

    act(() => renderer.root.findByProps({ accessibilityLabel: 'Toggle video controls' }).props.onPress());
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Rewind 10 seconds' }).length)
      .toBeGreaterThan(0);
  });
});
