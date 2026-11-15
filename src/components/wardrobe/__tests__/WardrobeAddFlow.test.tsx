import React from 'react';
import { Alert, Linking } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { WardrobeAddFlow } from '../WardrobeAddFlow';

const mockRequestCameraPermissionsAsync = jest.fn();
const mockRequestMediaLibraryPermissionsAsync = jest.fn();
const mockLaunchCameraAsync = jest.fn();
const mockLaunchImageLibraryAsync = jest.fn();

jest.mock('expo-image-picker', () => ({
  CameraType: { back: 'back', front: 'front' },
  requestCameraPermissionsAsync: (...args: unknown[]) => mockRequestCameraPermissionsAsync(...args),
  requestMediaLibraryPermissionsAsync: (...args: unknown[]) => mockRequestMediaLibraryPermissionsAsync(...args),
  launchCameraAsync: (...args: unknown[]) => mockLaunchCameraAsync(...args),
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunchImageLibraryAsync(...args),
}));

// The edge swipe has its own suite; here it only needs to render its children.
jest.mock('../../navigation/EdgeSwipeBack', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

const photo = (name: string) => ({
  uri: `file://${name}.jpg`,
  fileName: `${name}.jpg`,
  mimeType: 'image/jpeg',
  width: 1000,
  height: 1400,
});

describe('WardrobeAddFlow', () => {
  let renderer: ReactTestRenderer | undefined;
  const onClose = jest.fn();
  const onEnqueue = jest.fn();

  const renderFlow = async () => {
    await act(async () => {
      renderer = create(
        <WardrobeAddFlow visible onClose={onClose} onEnqueue={onEnqueue} />,
      );
    });
  };

  const press = async (accessibilityLabel: string) => {
    const target = renderer!.root.findByProps({ accessibilityLabel });
    await act(async () => {
      await target.props.onPress();
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequestCameraPermissionsAsync.mockResolvedValue({ status: 'granted', canAskAgain: true });
    mockRequestMediaLibraryPermissionsAsync.mockResolvedValue({ status: 'granted', canAskAgain: true });
  });

  afterEach(async () => {
    await act(async () => {
      renderer?.unmount();
    });
    renderer = undefined;
  });

  it('takes a rear-camera photo, previews it, and enqueues after confirmation', async () => {
    mockLaunchCameraAsync.mockResolvedValue({ canceled: false, assets: [photo('camera')] });
    await renderFlow();

    await press('Take Photo');

    expect(mockLaunchCameraAsync).toHaveBeenCalledWith({
      mediaTypes: 'images',
      cameraType: 'back',
      allowsEditing: false,
      quality: 0.85,
    });
    expect(renderer!.root.findByProps({ accessibilityLabel: 'Retake photo' })).toBeTruthy();

    await press('Add camera photo to wardrobe');

    expect(onEnqueue).toHaveBeenCalledWith([photo('camera')], 'camera');
    expect(onClose).toHaveBeenCalled();
  });

  it('enqueues one selected library photo immediately', async () => {
    mockLaunchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [photo('single')] });
    await renderFlow();

    await press('Choose Photo');

    expect(mockLaunchImageLibraryAsync).toHaveBeenCalledWith({
      mediaTypes: 'images',
      allowsEditing: false,
      quality: 0.85,
    });
    expect(mockRequestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
    expect(onEnqueue).toHaveBeenCalledWith([photo('single')], 'library');
    expect(onClose).toHaveBeenCalled();
  });

  it('reviews ordered bulk photos, removes selections, and confirms the remainder', async () => {
    const selected = [photo('one'), photo('two'), photo('three')];
    mockLaunchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: selected });
    await renderFlow();

    await press('Add Multiple');

    expect(mockLaunchImageLibraryAsync).toHaveBeenCalledWith({
      mediaTypes: 'images',
      allowsMultipleSelection: true,
      selectionLimit: 10,
      orderedSelection: true,
      allowsEditing: false,
      quality: 0.85,
    });
    await press('Remove photo 1');
    await press('Add 2 items to wardrobe');

    expect(onEnqueue).toHaveBeenCalledWith([selected[1], selected[2]], 'bulk');
    expect(onClose).toHaveBeenCalled();
  });

  it('does nothing when the picker is canceled', async () => {
    mockLaunchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    await renderFlow();

    await press('Add Multiple');

    expect(onEnqueue).not.toHaveBeenCalled();
  });

  it('offers settings when camera permission cannot be requested again', async () => {
    mockRequestCameraPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: false });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await renderFlow();

    await press('Take Photo');

    expect(alert).toHaveBeenCalledWith(
      'Camera access needed',
      expect.stringContaining('Settings'),
      expect.arrayContaining([
        expect.objectContaining({ text: 'Cancel' }),
        expect.objectContaining({ text: 'Open Settings' }),
      ]),
    );
    const settingsButton = alert.mock.calls[0][2]?.find(button => button.text === 'Open Settings');
    settingsButton?.onPress?.();
    expect(openSettings).toHaveBeenCalled();

    alert.mockRestore();
    openSettings.mockRestore();
  });
});
