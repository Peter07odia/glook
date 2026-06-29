import type { DailyWeatherSnapshot } from '../features/planner/types';
import type { WeeklyForecast } from './weatherService';

export function buildDailyWeatherContextByDate(
  forecast: WeeklyForecast | null | undefined,
): Record<string, string> | undefined {
  if (!forecast?.days.length) return undefined;
  return Object.fromEntries(forecast.days.map(day => [
    day.date,
    `${day.tempHighF} F/${day.tempLowF} F ${day.condition} (${day.chanceOfRain}% rain)`,
  ]));
}

export function weatherSymbolName(condition: string): string {
  const value = condition.toLowerCase();
  if (/thunder|storm/.test(value)) return 'cloud.bolt.rain.fill';
  if (/snow|blizzard|sleet|ice/.test(value)) return 'snowflake';
  if (/rain|drizzle|shower/.test(value)) return 'cloud.rain.fill';
  if (/fog|mist/.test(value)) return 'cloud.fog.fill';
  if (/wind/.test(value)) return 'wind';
  if (/cold|chilly|freezing/.test(value)) return 'thermometer.snowflake';
  if (/hot|heat/.test(value)) return 'thermometer.sun.fill';
  if (/partly cloudy|partly sunny/.test(value)) return 'cloud.sun.fill';
  if (/overcast|cloudy/.test(value)) return 'cloud.fill';
  if (/sunny|clear/.test(value)) return 'sun.max.fill';
  return 'cloud.sun.fill';
}

export function buildDailyWeatherSnapshot(
  forecast: WeeklyForecast | null | undefined,
  dateKey: string,
): DailyWeatherSnapshot | null {
  const day = forecast?.days.find(candidate => candidate.date === dateKey);
  if (!day || !forecast) return null;

  return {
    date: day.date,
    condition: day.condition,
    tempHighF: day.tempHighF,
    tempLowF: day.tempLowF,
    tempHighC: day.tempHighC,
    tempLowC: day.tempLowC,
    chanceOfRain: day.chanceOfRain,
    iconUrl: day.icon || undefined,
    symbolName: weatherSymbolName(day.condition),
    fetchedAt: forecast.fetchedAt,
  };
}
