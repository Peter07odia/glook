/**
 * Weather Service
 * Fetches 7-day forecast from WeatherAPI.com for outfit planning context.
 * Uses expo-location for coordinates, falls back to IP-based geolocation.
 */

import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';

const CACHE_KEY = 'weather_forecast_cache';
const CACHE_TTL = 3 * 60 * 60 * 1000; // 3 hours
const STALE_CACHE_TTL = 24 * 60 * 60 * 1000; // safe fallback for a temporary outage

export interface DayForecast {
  date: string;         // "2026-03-16"
  dayName: string;      // "Monday"
  tempHighF: number;
  tempLowF: number;
  tempHighC: number;
  tempLowC: number;
  condition: string;    // "Sunny", "Partly cloudy", "Rain"
  chanceOfRain: number; // 0-100
  icon: string;         // WeatherAPI icon URL
}

export interface WeeklyForecast {
  location: string;     // "New York, NY"
  days: DayForecast[];
  fetchedAt: number;
}

interface WeatherCache {
  forecast: WeeklyForecast;
  fetchedAt: number;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

class WeatherService {
  private fetchInProgress: Promise<WeeklyForecast | null> | null = null;

  /**
   * Get 7-day forecast. Returns cached data if fresh, otherwise fetches.
   * Returns null if the server weather request is unavailable.
   */
  async getWeeklyForecast(): Promise<WeeklyForecast | null> {
    const cached = await this.getCached();
    if (cached) return cached;

    return this.fetchForecast();
  }

  /**
   * Build a concise weather summary string for injection into Emma's context.
   * e.g. "Mon: 72°F Sunny | Tue: 65°F Rain (80%) | Wed: ..."
   */
  async getWeatherSummary(): Promise<string | null> {
    const forecast = await this.getWeeklyForecast();
    if (!forecast || !forecast.days.length) return null;

    const lines = forecast.days.map(day => {
      const rain = day.chanceOfRain > 30 ? ` (${day.chanceOfRain}% rain)` : '';
      return `${day.dayName.slice(0, 3)}: ${day.tempHighF}°F/${day.tempLowF}°F ${day.condition}${rain}`;
    });

    return `Weather for ${forecast.location}:\n${lines.join(' | ')}`;
  }

  private async fetchForecast(): Promise<WeeklyForecast | null> {
    if (this.fetchInProgress) return this.fetchInProgress;

    this.fetchInProgress = this.doFetch();
    try {
      return await this.fetchInProgress;
    } finally {
      this.fetchInProgress = null;
    }
  }

  private async doFetch(): Promise<WeeklyForecast | null> {
    try {
      const coordinates = await this.getCoordinates();
      let result = await this.invokeWeather(coordinates);

      // A session can expire while the app is open. Refresh it once and retry
      // instead of surfacing an optional weather request as a fatal red screen.
      if (result.error && this.isAuthenticationError(result.error)) {
        const refresh = await supabase.auth.refreshSession();
        if (!refresh.error) {
          result = await this.invokeWeather(coordinates);
        }
      }

      const { data, error } = result;

      if (error) {
        return this.useStaleForecast(`function unavailable: ${error.message}`);
      }

      if (!data?.success || !data.weather) {
        return this.useStaleForecast(`no forecast returned: ${data?.error || 'unknown response'}`);
      }

      const forecast = this.parseResponse(data.weather);

      // Cache result
      try {
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({
          forecast,
          fetchedAt: Date.now()
        }));
      } catch {}

      return forecast;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return this.useStaleForecast(`request failed: ${message}`);
    }
  }

  private invokeWeather(coordinates: { latitude: number; longitude: number } | null) {
    return supabase.functions.invoke('weather-forecast', {
      body: coordinates ?? {},
    });
  }

  private isAuthenticationError(error: unknown): boolean {
    const candidate = error as { message?: string; context?: { status?: number } } | null;
    const status = candidate?.context?.status;
    const message = candidate?.message?.toLowerCase() || '';
    return status === 401
      || message.includes('401')
      || message.includes('unauthorized')
      || message.includes('jwt');
  }

  private async useStaleForecast(reason: string): Promise<WeeklyForecast | null> {
    // Weather improves the plan but is not required to use the planner. Keep
    // this diagnostic quiet in development and fall back to recent saved data.
    console.log(`[Weather] ${reason}`);
    return this.getCached(true);
  }

  private parseResponse(data: any): WeeklyForecast {
    const locationName = data.location
      ? `${data.location.name}, ${data.location.region || data.location.country}`
      : 'Unknown';

    const days: DayForecast[] = (data.forecast?.forecastday || []).map((day: any) => {
      const date = new Date(day.date + 'T12:00:00');
      return {
        date: day.date,
        dayName: DAY_NAMES[date.getDay()],
        tempHighF: Math.round(day.day.maxtemp_f),
        tempLowF: Math.round(day.day.mintemp_f),
        tempHighC: Math.round(day.day.maxtemp_c),
        tempLowC: Math.round(day.day.mintemp_c),
        condition: day.day.condition?.text || 'Unknown',
        chanceOfRain: day.day.daily_chance_of_rain || 0,
        icon: day.day.condition?.icon ? `https:${day.day.condition.icon}` : ''
      };
    });

    return {
      location: locationName,
      days,
      fetchedAt: Date.now()
    };
  }

  /**
   * Get coarse coordinates when permission is granted. When it is denied, the
   * server function uses the request IP as a best-effort location fallback.
   */
  private async getCoordinates(): Promise<{ latitude: number; longitude: number } | null> {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Low
        });
        return {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        };
      }
    } catch {
      // Location permission denied or unavailable
    }

    return null;
  }

  private async getCached(allowStale = false): Promise<WeeklyForecast | null> {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (!raw) return null;

      const cache: WeatherCache = JSON.parse(raw);
      const age = Date.now() - cache.fetchedAt;
      const maximumAge = allowStale ? STALE_CACHE_TTL : CACHE_TTL;
      if (age > maximumAge) {
        return null;
      }

      return cache.forecast;
    } catch {
      return null;
    }
  }

  /** Force refresh — clears cache and re-fetches */
  async refresh(): Promise<WeeklyForecast | null> {
    await AsyncStorage.removeItem(CACHE_KEY).catch(() => {});
    return this.fetchForecast();
  }
}

export const weatherService = new WeatherService();
