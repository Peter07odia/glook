const mockInvoke = jest.fn();
const mockRefreshSession = jest.fn();
const mockGetItem = jest.fn();
const mockSetItem = jest.fn();
const mockRemoveItem = jest.fn();

jest.mock('expo-location', () => ({
  Accuracy: { Low: 1 },
  requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: 'denied' }),
  getCurrentPositionAsync: jest.fn(),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: any[]) => mockGetItem(...args),
    setItem: (...args: any[]) => mockSetItem(...args),
    removeItem: (...args: any[]) => mockRemoveItem(...args),
  },
}));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: (...args: any[]) => mockInvoke(...args) },
    auth: { refreshSession: (...args: any[]) => mockRefreshSession(...args) },
  },
}));

import { weatherService, type WeeklyForecast } from '../weatherService';

const serverWeather = {
  location: { name: 'Toronto', region: 'Ontario', country: 'Canada' },
  forecast: {
    forecastday: [{
      date: '2026-07-15',
      day: {
        maxtemp_f: 80,
        mintemp_f: 64,
        maxtemp_c: 27,
        mintemp_c: 18,
        condition: { text: 'Sunny', icon: '//cdn.example/sun.png' },
        daily_chance_of_rain: 10,
      },
    }],
  },
};

describe('weatherService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetItem.mockResolvedValue(null);
    mockSetItem.mockResolvedValue(undefined);
    mockRemoveItem.mockResolvedValue(undefined);
    mockRefreshSession.mockResolvedValue({ error: null });
  });

  it('refreshes an expired login once and retries the weather function', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Unauthorized', context: { status: 401 } },
      })
      .mockResolvedValueOnce({
        data: { success: true, weather: serverWeather },
        error: null,
      });

    const result = await weatherService.getWeeklyForecast();

    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledTimes(2);
    expect(result?.location).toBe('Toronto, Ontario');
    expect(result?.days).toHaveLength(1);
  });

  it('uses recent saved weather quietly during a temporary server failure', async () => {
    const staleForecast: WeeklyForecast = {
      location: 'Toronto, Ontario',
      days: [],
      fetchedAt: Date.now() - (4 * 60 * 60 * 1000),
    };
    mockGetItem.mockResolvedValue(JSON.stringify({
      forecast: staleForecast,
      fetchedAt: staleForecast.fetchedAt,
    }));
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'Temporary outage' } });
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const consoleLog = jest.spyOn(console, 'log').mockImplementation(() => {});

    const result = await weatherService.getWeeklyForecast();

    expect(result).toEqual(staleForecast);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
    consoleLog.mockRestore();
  });
});
