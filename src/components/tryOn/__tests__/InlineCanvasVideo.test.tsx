import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { InlineCanvasVideo } from '../InlineCanvasVideo';

jest.mock('expo-av', () => {
  const React = require('react');
  return {
    ResizeMode: { CONTAIN: 'contain' },
    Video: React.forwardRef((props: Record<string, unknown>, _ref: unknown) =>
      React.createElement('MockVideo', props)),
  };
});

const renderVideo = (uri = 'https://videos/look.mp4') => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<InlineCanvasVideo uri={uri} onError={jest.fn()} />);
  });
  return renderer;
};

const videoSurface = (renderer: ReactTestRenderer) =>
  renderer.root.findByProps({ testID: 'inline-canvas-video-surface' });

// One pressable appears as several test-renderer nodes, so count each label once.
const labelsOf = (renderer: ReactTestRenderer) => Array.from(new Set(renderer.root
  .findAll(node => typeof node.props.accessibilityLabel === 'string')
  .map(node => node.props.accessibilityLabel)));

describe('InlineCanvasVideo', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  });

  it('shows the whole video, muted and looping, without zooming', () => {
    const video = videoSurface(renderVideo());

    expect(video.props.resizeMode).toBe('contain');
    expect(video.props.useNativeControls).toBe(false);
    expect(video.props.shouldPlay).toBe(true);
    expect(video.props.isLooping).toBe(true);
    expect(video.props.isMuted).toBe(true);
    expect(JSON.stringify(video.props.style)).not.toContain('scale');
  });

  it('removes the seek, sound, and fullscreen controls', () => {
    const labels = labelsOf(renderVideo());

    expect(labels).toEqual(['Pause video']);
  });

  it('pauses on tap and plays again on the next tap', () => {
    const renderer = renderVideo();

    act(() => renderer.root.findByProps({ accessibilityLabel: 'Pause video' }).props.onPress());
    expect(videoSurface(renderer).props.shouldPlay).toBe(false);
    expect(labelsOf(renderer)).toEqual(['Play video']);

    act(() => renderer.root.findByProps({ accessibilityLabel: 'Play video' }).props.onPress());
    expect(videoSurface(renderer).props.shouldPlay).toBe(true);
    expect(labelsOf(renderer)).toEqual(['Pause video']);
  });

  it('starts playing again when a different video loads', () => {
    const renderer = renderVideo();
    act(() => renderer.root.findByProps({ accessibilityLabel: 'Pause video' }).props.onPress());

    act(() => {
      renderer.update(<InlineCanvasVideo uri="https://videos/other.mp4" onError={jest.fn()} />);
    });

    expect(videoSurface(renderer).props.shouldPlay).toBe(true);
  });

  it('reports readiness only when the player can display a frame of the requested video', () => {
    const onReady = jest.fn();
    let renderer!: ReactTestRenderer;
    act(() => { renderer = create(<InlineCanvasVideo uri="ready.mp4" onError={jest.fn()} onReady={onReady} />); });
    expect(onReady).not.toHaveBeenCalled();
    act(() => videoSurface(renderer).props.onReadyForDisplay());
    expect(onReady).toHaveBeenCalledWith('ready.mp4');
  });

  it('closes an open side panel on tap instead of pausing', () => {
    const onTapOverride = jest.fn();
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <InlineCanvasVideo uri="https://videos/look.mp4" onError={jest.fn()} onTapOverride={onTapOverride} />,
      );
    });

    act(() => renderer.root.findByProps({ accessibilityLabel: 'Close panel' }).props.onPress());

    expect(onTapOverride).toHaveBeenCalledTimes(1);
    expect(videoSurface(renderer).props.shouldPlay).toBe(true);
  });
});
