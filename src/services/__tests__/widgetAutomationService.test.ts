import AsyncStorage from '@react-native-async-storage/async-storage';

const mockGetPermissionsAsync = jest.fn();
const mockRequestPermissionsAsync = jest.fn();
const mockGetExpoPushTokenAsync = jest.fn();
const mockInvoke = jest.fn();
const mockSetDailyFitWidgetConfiguration = jest.fn();
const mockGetDailyFitWidgetConfiguration = jest.fn();
const mockSetDailyFitWidgetSnapshot = jest.fn();
const mockSetDailyFitWidgetWeather = jest.fn();
const mockReloadDailyFitWidget = jest.fn();
const mockGetWeeklyForecast = jest.fn();
const mockBuildDailyWeatherSnapshot = jest.fn();

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: mockGetPermissionsAsync,
  requestPermissionsAsync: mockRequestPermissionsAsync,
  getExpoPushTokenAsync: mockGetExpoPushTokenAsync,
}));

jest.mock('expo-constants', () => ({
  expoConfig: { extra: { eas: { projectId: 'test-project-id' } } },
  easConfig: null,
}));

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => 'test-widget-device-id'),
}));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: mockInvoke },
  },
}));

jest.mock('../widgetBridge', () => ({
  getDailyFitWidgetConfiguration: mockGetDailyFitWidgetConfiguration,
  setDailyFitWidgetConfiguration: mockSetDailyFitWidgetConfiguration,
  setDailyFitWidgetSnapshot: mockSetDailyFitWidgetSnapshot,
  setDailyFitWidgetWeather: mockSetDailyFitWidgetWeather,
  reloadDailyFitWidget: mockReloadDailyFitWidget,
}));

jest.mock('../weatherService', () => ({
  weatherService: { getWeeklyForecast: mockGetWeeklyForecast },
}));

jest.mock('../widgetWeather', () => ({
  buildDailyWeatherSnapshot: mockBuildDailyWeatherSnapshot,
}));

describe('widgetAutomationService', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    mockGetPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockGetDailyFitWidgetConfiguration.mockResolvedValue({
      isConfigured: true,
      userId: 'current-user',
    });
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[test]' });
    mockGetWeeklyForecast.mockResolvedValue({ days: [] });
    mockBuildDailyWeatherSnapshot.mockReturnValue({
      date: '2026-06-28',
      condition: 'Sunny',
      tempHighC: 22,
      symbolName: 'sun.max.fill',
    });
    mockInvoke.mockResolvedValue({
      data: {
        success: true,
        data: {
          widgetToken: 'widget-token',
          widgetEndpoint: 'https://example.supabase.co/functions/v1/widget-daily-look',
        },
      },
      error: null,
    });
  });

  it('registers and refreshes the widget when push token creation fails', async () => {
    mockGetExpoPushTokenAsync.mockRejectedValue(
      new Error('no valid "aps-environment" entitlement string found for application'),
    );
    const { widgetAutomationService } = require('../widgetAutomationService');

    await expect(widgetAutomationService.enableForUser()).resolves.toEqual({
      widgetToken: 'widget-token',
      widgetEndpoint: 'https://example.supabase.co/functions/v1/widget-daily-look',
      notificationsEnabled: false,
    });
    expect(mockInvoke).toHaveBeenCalledWith('widget-register-device', {
      body: {
        deviceId: 'test-widget-device-id',
        platform: 'ios',
        expoPushToken: null,
      },
    });
    expect(mockSetDailyFitWidgetConfiguration).toHaveBeenCalled();
    expect(mockSetDailyFitWidgetWeather).toHaveBeenCalledWith(expect.objectContaining({
      condition: 'Sunny',
      symbolName: 'sun.max.fill',
    }));
    expect(mockReloadDailyFitWidget).toHaveBeenCalled();
  });

  it('re-registers the widget when the authenticated user changes', async () => {
    await AsyncStorage.multiSet([
      ['daily-widget-automation-enabled', 'true'],
      ['daily-widget-user-id', 'previous-user'],
      ['daily-widget-token', 'previous-token'],
    ]);
    const { widgetAutomationService } = require('../widgetAutomationService');

    await widgetAutomationService.syncForAuthenticatedUser('current-user');

    expect(mockInvoke).toHaveBeenCalledWith('widget-register-device', expect.objectContaining({
      body: expect.objectContaining({ deviceId: 'test-widget-device-id' }),
    }));
    await expect(AsyncStorage.getItem('daily-widget-user-id')).resolves.toBe('current-user');
    expect(mockSetDailyFitWidgetConfiguration).toHaveBeenCalledWith(expect.objectContaining({
      widgetToken: 'widget-token',
    }));
    expect(mockSetDailyFitWidgetSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      status: 'no_plan',
      outfit: null,
    }));
  });

  it('only refreshes when the widget is already bound to the authenticated user', async () => {
    await AsyncStorage.multiSet([
      ['daily-widget-automation-enabled', 'true'],
      ['daily-widget-user-id', 'current-user'],
      ['daily-widget-token', 'widget-token'],
      ['daily-widget-endpoint', 'https://example.supabase.co/functions/v1/widget-daily-look'],
    ]);
    const { widgetAutomationService } = require('../widgetAutomationService');

    await widgetAutomationService.syncForAuthenticatedUser('current-user');

    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockReloadDailyFitWidget).toHaveBeenCalled();
  });

  it('clears account-bound widget state on sign-out without removing the global opt-in', async () => {
    await AsyncStorage.multiSet([
      ['daily-widget-automation-enabled', 'true'],
      ['daily-widget-user-id', 'current-user'],
      ['daily-widget-token', 'widget-token'],
      ['daily-widget-endpoint', 'https://example.supabase.co/functions/v1/widget-daily-look'],
    ]);
    const { widgetAutomationService } = require('../widgetAutomationService');

    await widgetAutomationService.clearForSignedOutUser();

    await expect(AsyncStorage.getItem('daily-widget-automation-enabled')).resolves.toBe('true');
    await expect(AsyncStorage.getItem('daily-widget-user-id')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('daily-widget-token')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('daily-widget-endpoint')).resolves.toBeNull();
    expect(mockSetDailyFitWidgetConfiguration).toHaveBeenCalledWith({
      widgetToken: null,
      widgetEndpoint: null,
      supabaseUrl: null,
      userId: null,
    });
    expect(mockSetDailyFitWidgetSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      status: 'no_plan',
      outfit: null,
    }));
    expect(mockReloadDailyFitWidget).toHaveBeenCalled();
  });

  it('recovers a previous opt-in from App Group storage after an app reinstall', async () => {
    mockGetDailyFitWidgetConfiguration.mockResolvedValue({
      isConfigured: true,
      userId: 'previous-user',
    });
    const { widgetAutomationService } = require('../widgetAutomationService');

    await widgetAutomationService.syncForAuthenticatedUser('current-user');

    await expect(AsyncStorage.getItem('daily-widget-automation-enabled')).resolves.toBe('true');
    expect(mockInvoke).toHaveBeenCalledWith('widget-register-device', expect.any(Object));
    await expect(AsyncStorage.getItem('daily-widget-user-id')).resolves.toBe('current-user');
  });

  it('does not enable widget automation when neither local nor App Group opt-in exists', async () => {
    mockGetDailyFitWidgetConfiguration.mockResolvedValue({
      isConfigured: false,
      userId: null,
    });
    const { widgetAutomationService } = require('../widgetAutomationService');

    await widgetAutomationService.syncForAuthenticatedUser('current-user');

    expect(mockInvoke).not.toHaveBeenCalled();
    await expect(AsyncStorage.getItem('daily-widget-automation-enabled')).resolves.toBeNull();
  });
});
