import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const mockLaunchImageLibraryAsync = jest.fn();
const mockLaunchCameraAsync = jest.fn();

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  requestCameraPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunchImageLibraryAsync(...args),
  launchCameraAsync: (...args: unknown[]) => mockLaunchCameraAsync(...args),
}));

jest.mock('expo-blur', () => {
  const { View } = require('react-native');
  return { BlurView: View };
});

// The crop step has its own suite; here we only care that PhotoUploadScreen
// routes picked photos through it.
const cropScreenProps: Array<Record<string, any>> = [];
jest.mock('../PhotoCropScreen', () => ({
  PhotoCropScreen: (props: Record<string, any>) => {
    cropScreenProps.push(props);
    return null;
  },
}));

import { PhotoUploadScreen } from '../PhotoUploadScreen';

const latestCropProps = () => cropScreenProps[cropScreenProps.length - 1];

describe('PhotoUploadScreen crop wiring', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    cropScreenProps.length = 0;
    mockLaunchImageLibraryAsync.mockReset();
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file://picked.jpg' }],
    });
  });

  function render() {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <PhotoUploadScreen visible onClose={jest.fn()} onPhotosUploaded={jest.fn()} />
      );
    });
    return renderer;
  }

  async function pickFrontPhoto(renderer: ReactTestRenderer) {
    act(() => {
      renderer.root
        .find(node => node.props.accessibilityLabel === 'Add Front View photo')
        .props.onPress();
    });
    await act(async () => {
      await renderer.root
        .find(node => node.props.accessibilityLabel === 'Choose from Gallery')
        .props.onPress();
    });
  }

  it('opens the crop step with the picked photo instead of filling the slot directly', async () => {
    const renderer = render();
    await pickFrontPhoto(renderer);

    expect(latestCropProps().visible).toBe(true);
    expect(latestCropProps().imageUri).toBe('file://picked.jpg');
    // Slot must still be empty until the crop is confirmed.
    expect(
      renderer.root.findAll(node => node.props.testID === 'photo-slot-filled-front')
    ).toHaveLength(0);
  });

  it('fills the slot with the cropped uri on confirm', async () => {
    const renderer = render();
    await pickFrontPhoto(renderer);

    act(() => {
      latestCropProps().onConfirm('file://cropped.jpg');
    });

    const filled = renderer.root.findByProps({ testID: 'photo-slot-filled-front' });
    expect(filled.props.source).toEqual({ uri: 'file://cropped.jpg' });
    expect(latestCropProps().visible).toBe(false);
  });

  it('leaves the slot empty when cropping is cancelled', async () => {
    const renderer = render();
    await pickFrontPhoto(renderer);

    act(() => {
      latestCropProps().onCancel();
    });

    expect(latestCropProps().visible).toBe(false);
    expect(
      renderer.root.findAll(node => node.props.testID === 'photo-slot-filled-front')
    ).toHaveLength(0);
  });
});
