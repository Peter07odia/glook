import type { WeeklyForecast } from '../weatherService';
import {
  buildDailyWeatherContextByDate,
  buildDailyWeatherSnapshot,
  weatherSymbolName,
} from '../widgetWeather';

const forecast: WeeklyForecast = {
  location: 'Toronto, Ontario',
  fetchedAt: 1782619200000,
  days: [
    {
      date: '2026-06-28',
      dayName: 'Sunday',
      tempHighF: 64,
      tempLowF: 52,
      tempHighC: 18,
      tempLowC: 11,
      condition: 'Light rain',
      chanceOfRain: 75,
      icon: 'https://cdn.weatherapi.com/weather/64x64/day/296.png',
    },
  ],
};

describe('widget weather', () => {
  it('builds a structured snapshot from the exact forecast date', () => {
    expect(buildDailyWeatherSnapshot(forecast, '2026-06-28')).toEqual({
      date: '2026-06-28',
      condition: 'Light rain',
      tempHighF: 64,
      tempLowF: 52,
      tempHighC: 18,
      tempLowC: 11,
      chanceOfRain: 75,
      iconUrl: 'https://cdn.weatherapi.com/weather/64x64/day/296.png',
      symbolName: 'cloud.rain.fill',
      fetchedAt: 1782619200000,
    });
    expect(buildDailyWeatherSnapshot(forecast, '2026-06-29')).toBeNull();
  });

  it('builds separate planner context for each forecast date', () => {
    expect(buildDailyWeatherContextByDate(forecast)).toEqual({
      '2026-06-28': '64 F/52 F Light rain (75% rain)',
    });
  });

  it.each([
    ['Sunny', 'sun.max.fill'],
    ['Partly cloudy', 'cloud.sun.fill'],
    ['Overcast', 'cloud.fill'],
    ['Heavy rain', 'cloud.rain.fill'],
    ['Thunderstorms', 'cloud.bolt.rain.fill'],
    ['Blizzard', 'snowflake'],
    ['Cold', 'thermometer.snowflake'],
    ['Hot', 'thermometer.sun.fill'],
    ['Fog', 'cloud.fog.fill'],
    ['Windy', 'wind'],
    ['Unknown', 'cloud.sun.fill'],
  ])('maps %s to %s', (condition, symbolName) => {
    expect(weatherSymbolName(condition)).toBe(symbolName);
  });
});
