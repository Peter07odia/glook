import React from 'react';
import { Alert, Image, Modal } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const mockManipulateAsync = jest.fn();

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: (...args: unknown[]) => mockManipulateAsync(...args),
  SaveFormat: { JPEG: 'jpeg' },
}));

jest.mock('react-native-gesture-handler', () => {
  const chainable = () =>
    new Proxy(
      {},
      {
        get: (target, prop) =>
          prop === 'toString' ? () => 'gesture' : () => chainable(),
      }
    );
  return {
    GestureHandlerRootView: require('react-native').View,
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    Gesture: {
      Pinch: chainable,
      Pan: chainable,
      Simultaneous: (...gestures: unknown[]) => gestures,
      Exclusive: (...gestures: unknown[]) => gestures,
    },
  };
});

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (initial: unknown) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withSpring: (value: unknown) => value,
    runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
  };
});

import { PhotoCropScreen } from '../PhotoCropScreen';

describe('PhotoCropScreen', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    mockManipulateAsync.mockReset();
    mockManipulateAsync.mockResolvedValue({ uri: 'file://cropped.jpg' });
    // 600x800 source: same 3:4 aspect as the crop window.
    jest
      .spyOn(Image, 'getSize')
      .mockImplementation((_uri, onSuccess) => onSuccess(600, 800));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function render(props: Partial<React.ComponentProps<typeof PhotoCropScreen>> = {}) {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <PhotoCropScreen
          visible
          imageUri="file://picked.jpg"
          onCancel={jest.fn()}
          onConfirm={jest.fn()}
          {...props}
        />
      );
    });
    return renderer;
  }

  it('crops the untouched image to its full 3:4 frame and confirms with the new uri', async () => {
    const onConfirm = jest.fn();
    const renderer = render({ onConfirm });

    await act(async () => {
      await renderer.root
        .find(node => node.props.accessibilityLabel === 'Use this photo')
        .props.onPress();
    });

    expect(mockManipulateAsync).toHaveBeenCalledWith(
      'file://picked.jpg',
      [{ crop: { originX: 0, originY: 0, width: 600, height: 800 } }],
      expect.objectContaining({ format: 'jpeg' })
    );
    expect(onConfirm).toHaveBeenCalledWith('file://cropped.jpg');
  });

  it('renders as an in-place overlay instead of opening a nested native modal', () => {
    const renderer = render();

    expect(renderer.root.findAllByType(Modal)).toHaveLength(0);
    expect(renderer.root.findByProps({ testID: 'photo-crop-modal' })).toBeTruthy();
  });

  it('exposes independent edge and corner handles for free-form cropping', () => {
    const renderer = render();

    const labels = renderer.root
      .findAll(node => node.props.accessibilityRole === 'adjustable')
      .map(node => node.props.accessibilityLabel);

    expect(new Set(labels).size).toBe(8);
  });

  it('does not render the overlay while hidden', () => {
    const renderer = render({ visible: false });

    expect(renderer.root.findAll(node => node.props.testID === 'photo-crop-modal')).toHaveLength(0);
  });

  it('cancels without touching the image', () => {
    const onCancel = jest.fn();
    const renderer = render({ onCancel });

    act(() => {
      renderer.root
        .find(node => node.props.accessibilityLabel === 'Cancel cropping')
        .props.onPress();
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(mockManipulateAsync).not.toHaveBeenCalled();
  });

  it('falls back to the original photo if the crop operation fails', async () => {
    const onConfirm = jest.fn();
    mockManipulateAsync.mockRejectedValue(new Error('manipulator crashed'));
    const renderer = render({ onConfirm });

    await act(async () => {
      await renderer.root
        .find(node => node.props.accessibilityLabel === 'Use this photo')
        .props.onPress();
    });

    expect(onConfirm).toHaveBeenCalledWith('file://picked.jpg');
  });

  it('keeps Finder selection open on crop failure instead of searching the original outfit', async () => {
    const onConfirm = jest.fn(); jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockManipulateAsync.mockRejectedValueOnce(new Error('crop failed'));
    const renderer = render({ requireCrop: true, confirmLabel: 'Find similar', onConfirm });
    await act(async () => { await renderer.root.find(node => node.props.accessibilityLabel === 'Find similar').props.onPress(); });
    expect(Alert.alert).toHaveBeenCalled(); expect(onConfirm).not.toHaveBeenCalled();
  });
});
