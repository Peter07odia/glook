import React from 'react';
import { Alert, Image, Text, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

jest.mock('../../../../assets/photo-guide/women-good.jpg', () => 'women-good.jpg');
jest.mock('../../../../assets/photo-guide/men-good.jpg', () => 'men-good.jpg');
jest.mock('../../../../assets/photo-guide/women-dont-mirror.jpg', () => 'women-dont-mirror.jpg');
jest.mock('../../../../assets/photo-guide/men-dont-mirror.jpg', () => 'men-dont-mirror.jpg');

const mockLaunchImageLibraryAsync = jest.fn();
const mockLaunchCameraAsync = jest.fn();
const mockRequestMediaLibraryPermissionsAsync = jest.fn();
const mockRequestCameraPermissionsAsync = jest.fn();
const swipeBackProps: Array<Record<string, any>> = [];

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: (...args: unknown[]) =>
    mockRequestMediaLibraryPermissionsAsync(...args),
  requestCameraPermissionsAsync: (...args: unknown[]) =>
    mockRequestCameraPermissionsAsync(...args),
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunchImageLibraryAsync(...args),
  launchCameraAsync: (...args: unknown[]) => mockLaunchCameraAsync(...args),
}));

jest.mock('expo-blur', () => {
  const { View } = require('react-native');
  return { BlurView: View };
});

jest.mock('../../navigation/EdgeSwipeBack', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, any>) => {
      swipeBackProps.push(props);
      return ReactModule.createElement(View, null, props.children);
    },
  };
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
import { checkPhotoSize } from '../photoGuide';

const latestCropProps = () => cropScreenProps[cropScreenProps.length - 1];
const latestSwipeBackProps = () => swipeBackProps[swipeBackProps.length - 1];

describe('PhotoUploadScreen', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    cropScreenProps.length = 0;
    swipeBackProps.length = 0;
    mockLaunchImageLibraryAsync.mockReset();
    mockLaunchCameraAsync.mockReset();
    mockRequestMediaLibraryPermissionsAsync.mockReset();
    mockRequestMediaLibraryPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockRequestCameraPermissionsAsync.mockReset();
    mockRequestCameraPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file://picked.jpg', width: 1200, height: 1800 }],
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function render(gender?: string | null, onPhotosUploaded = jest.fn()) {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <PhotoUploadScreen visible gender={gender} onClose={jest.fn()} onPhotosUploaded={onPhotosUploaded} />
      );
    });
    return renderer;
  }

  async function pickFrontPhoto(renderer: ReactTestRenderer, method = 'Choose from Gallery') {
    act(() => {
      renderer.root
        .find(node => node.props.accessibilityLabel === 'Add full-body photo')
        .props.onPress();
    });
    await act(async () => {
      await renderer.root
        .find(node => node.props.accessibilityLabel === method)
        .props.onPress();
    });
  }

  it('opens the crop step with the picked photo instead of filling the slot directly', async () => {
    const renderer = render();
    await pickFrontPhoto(renderer);

    expect(latestCropProps().visible).toBe(true);
    expect(latestCropProps().imageUri).toBe('file://picked.jpg');
    expect(latestSwipeBackProps().enabled).toBe(false);
    // Slot must still be empty until the crop is confirmed.
    expect(
      renderer.root.findAll(node => node.props.testID === 'photo-slot-filled-front')
    ).toHaveLength(0);
  });

  it('submits only the cropped front photo after confirmation', async () => {
    const onPhotosUploaded = jest.fn();
    const renderer = render(undefined, onPhotosUploaded);
    const submit = () => renderer.root.find(node => node.props.title === 'Create Avatar' && typeof node.props.onPress === 'function');
    expect(submit().props.disabled).toBe(true);
    await pickFrontPhoto(renderer);

    act(() => {
      latestCropProps().onConfirm('file://cropped.jpg');
    });

    const filled = renderer.root.findByProps({ testID: 'photo-slot-filled-front' });
    expect(filled.props.source).toEqual({ uri: 'file://cropped.jpg' });
    expect(latestCropProps().visible).toBe(false);
    expect(submit().props.disabled).toBe(false);
    act(() => submit().props.onPress());
    expect(onPhotosUploaded).toHaveBeenCalledWith({ front: 'file://cropped.jpg' });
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

  it('opens the system picker without requesting full photo-library access', async () => {
    mockRequestMediaLibraryPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const renderer = render();

    await pickFrontPhoto(renderer);

    expect(mockRequestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
    expect(mockLaunchImageLibraryAsync).toHaveBeenCalledTimes(1);
  });
  it('shows one add-photo slot and all five examples to avoid without opening the picker', () => {
    const renderer = render();
    const uploadButtons = renderer.root.findAllByType(TouchableOpacity).filter(node => node.props.accessibilityLabel === 'Add full-body photo');
    expect(uploadButtons).toHaveLength(1);
    const labels = renderer.root.findAllByType(Text).map(node => node.props.children);
    for (const title of ['Face Selfie', 'Side View', 'Back View']) expect(labels).not.toContain(title);
    expect(labels).toEqual(expect.arrayContaining(['No mirror selfies', 'Face hidden', 'Baggy clothes', 'Dark or busy background', 'Cropped']));
  });

  it.each([
    ['female', require('../../../../assets/photo-guide/women-good.jpg'), require('../../../../assets/photo-guide/women-dont-mirror.jpg')],
    ['male', require('../../../../assets/photo-guide/men-good.jpg'), require('../../../../assets/photo-guide/men-dont-mirror.jpg')],
  ])('uses the %s profile photo examples', (gender, good, avoid) => {
    const renderer = render(gender);
    const goodImages = renderer.root.findAll(node => node.props.accessibilityLabel?.startsWith('Good example:') && node.props.source);
    expect(goodImages.length).toBeGreaterThan(0);
    for (const image of goodImages) expect(image.props.source).toEqual(good);
    expect(renderer.root.findAll(node => node.props.accessibilityLabel === 'Avoid: mirror selfie' && node.props.source)[0].props.source).toEqual(avoid);
  });

  it('shows both good examples and the women’s avoid examples for an unspecified gender', () => {
    const images = render('unspecified').root.findAllByType(Image);
    const goodSources = images.filter(node => node.props.accessibilityLabel?.startsWith('Good example:')).map(node => node.props.source);
    expect(goodSources).toEqual(expect.arrayContaining(['women-good.jpg', 'men-good.jpg']));
    const mirror = images.find(node => node.props.accessibilityLabel === 'Avoid: mirror selfie');
    expect(mirror?.props.source).toBe('women-dont-mirror.jpg');
  });

  it('uses full picker quality for camera and library', async () => {
    mockLaunchCameraAsync.mockResolvedValue({ canceled: true, assets: null });
    const renderer = render();
    await pickFrontPhoto(renderer, 'Take Photo');
    await pickFrontPhoto(renderer);
    expect(mockLaunchCameraAsync).toHaveBeenCalledWith(expect.objectContaining({ quality: 1 }));
    expect(mockLaunchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({ quality: 1 }));
  });

  it('rejects a photo whose short side is below 1000px before opening crop', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    mockLaunchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file://small.jpg', width: 900, height: 1600 }] });
    await pickFrontPhoto(render());
    expect(alert).toHaveBeenCalledWith('Photo too small', 'This photo is too small for a sharp avatar. Pick a higher-quality photo.');
    expect(latestCropProps().visible).toBe(false);
  });

  it('only crops a landscape photo if the user chooses to use it', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    mockLaunchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file://landscape.jpg', width: 2000, height: 1200 }] });
    const renderer = render();
    await pickFrontPhoto(renderer);
    expect(latestCropProps().visible).toBe(false);
    const [title, , actions] = alert.mock.calls[0];
    expect(title).toBe('A tall, head-to-feet photo works best');
    expect(actions?.map(action => action.text)).toEqual(['Choose another', 'Use anyway']);
    act(() => actions?.[1].onPress?.());
    expect(latestCropProps().imageUri).toBe('file://landscape.jpg');
    expect(latestCropProps().visible).toBe(true);
  });
});

describe('checkPhotoSize', () => {
  it.each([
    [900, 1600, 'too-small'],
    [1200, 1800, 'ok'],
    [2000, 1200, 'landscape'],
    [1000, 1000, 'ok'],
  ])('checks %s × %s as %s', (width, height, expected) => {
    expect(checkPhotoSize(width, height)).toBe(expected);
  });
});
