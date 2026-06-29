const mockGetPermissionsAsync = jest.fn();
const mockRequestPermissionsAsync = jest.fn();
const mockGetExpoPushTokenAsync = jest.fn();
const mockInvoke = jest.fn();
const mockSetDailyFitWidgetConfiguration = jest.fn();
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
  setDailyFitWidgetConfiguration: mockSetDailyFitWidgetConfiguration,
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
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockGetPermissionsAsync.mockResolvedValue({ status: 'granted' });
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
});
