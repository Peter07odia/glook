import AsyncStorage from '@react-native-async-storage/async-storage';

const mockGetPermissionsAsync = jest.fn();
const mockRequestPermissionsAsync = jest.fn();
const mockGetExpoPushTokenAsync = jest.fn();
const mockSetNotificationChannelAsync = jest.fn();
const mockInvoke = jest.fn();

jest.mock('expo-notifications', () => ({
  AndroidImportance: { MAX: 'MAX' },
  getPermissionsAsync: mockGetPermissionsAsync,
  requestPermissionsAsync: mockRequestPermissionsAsync,
  getExpoPushTokenAsync: mockGetExpoPushTokenAsync,
  setNotificationChannelAsync: mockSetNotificationChannelAsync,
}));

jest.mock('expo-constants', () => ({
  expoConfig: { extra: { eas: { projectId: 'test-project-id' } } },
  easConfig: null,
}));

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => 'app-device-id'),
}));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: mockInvoke },
  },
}));

describe('pushNotificationService', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    mockGetPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockRequestPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[app]' });
    mockInvoke.mockResolvedValue({ data: { success: true }, error: null });
  });

  it('registers the authenticated device push token app-wide', async () => {
    const { pushNotificationService } = require('../pushNotificationService');

    await expect(pushNotificationService.syncForAuthenticatedUser('user-1')).resolves.toEqual({
      deviceId: 'app-device-id',
      expoPushToken: 'ExponentPushToken[app]',
      permissionsGranted: true,
      registered: true,
    });

    expect(mockGetExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'test-project-id' });
    expect(mockInvoke).toHaveBeenCalledWith('push-register-device', {
      body: {
        deviceId: 'app-device-id',
        platform: 'ios',
        expoPushToken: 'ExponentPushToken[app]',
      },
    });
  });

  it('migrates the existing widget device id to the app push device id', async () => {
    await AsyncStorage.setItem('daily-widget-device-id', 'legacy-widget-device-id');
    const { pushNotificationService } = require('../pushNotificationService');

    await pushNotificationService.syncForAuthenticatedUser('user-1');

    await expect(AsyncStorage.getItem('app-push-device-id')).resolves.toBe('legacy-widget-device-id');
    expect(mockInvoke).toHaveBeenCalledWith('push-register-device', {
      body: expect.objectContaining({ deviceId: 'legacy-widget-device-id' }),
    });
  });

  it('does not call the backend when permission is denied', async () => {
    mockGetPermissionsAsync.mockResolvedValue({ status: 'denied' });
    mockRequestPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const { pushNotificationService } = require('../pushNotificationService');

    await expect(pushNotificationService.syncForAuthenticatedUser('user-1')).resolves.toEqual({
      deviceId: 'app-device-id',
      expoPushToken: null,
      permissionsGranted: false,
      registered: false,
    });

    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('keeps auth sync alive when Expo token creation fails', async () => {
    mockGetExpoPushTokenAsync.mockRejectedValue(
      new Error('no valid "aps-environment" entitlement string found for application'),
    );
    const { pushNotificationService } = require('../pushNotificationService');

    await expect(pushNotificationService.syncForAuthenticatedUser('user-1')).resolves.toEqual({
      deviceId: 'app-device-id',
      expoPushToken: null,
      permissionsGranted: true,
      registered: false,
    });

    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('keeps auth sync alive when backend registration throws', async () => {
    mockInvoke.mockRejectedValue(new Error('network unavailable'));
    const { pushNotificationService } = require('../pushNotificationService');

    await expect(pushNotificationService.syncForAuthenticatedUser('user-1')).resolves.toEqual({
      deviceId: 'app-device-id',
      expoPushToken: 'ExponentPushToken[app]',
      permissionsGranted: true,
      registered: false,
    });
  });

  it('disables the stored app push device without requesting notification permissions', async () => {
    await AsyncStorage.setItem('app-push-device-id', 'stored-device-id');
    const { pushNotificationService } = require('../pushNotificationService');

    await expect(pushNotificationService.disableForCurrentUser()).resolves.toBe(true);

    expect(mockInvoke).toHaveBeenCalledWith('push-unregister-device', {
      body: { deviceId: 'stored-device-id' },
    });
    expect(mockGetPermissionsAsync).not.toHaveBeenCalled();
    expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
  });
});
