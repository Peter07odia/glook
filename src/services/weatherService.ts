/**
 * Weather Service
 * Fetches 7-day forecast from WeatherAPI.com for outfit planning context.
 * Uses expo-location for coordinates, falls back to IP-based geolocation.
 */

import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_KEY = process.env.EXPO_PUBLIC_WEATHER_API_KEY || '';
const BASE_URL = 'https://api.weatherapi.com/v1';
const CACHE_KEY = 'weather_forecast_cache';
const CACHE_TTL = 3 * 60 * 60 * 1000; // 3 hours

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
   * Returns null if weather API key is not configured or location unavailable.
   */
  async getWeeklyForecast(): Promise<WeeklyForecast | null> {
    if (!API_KEY) {
      console.warn('WeatherAPI key not configured — skipping weather');
      return null;
    }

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
      const location = await this.getLocation();
      if (!location) return null;

      const url = `${BASE_URL}/forecast.json?key=${API_KEY}&q=${location}&days=7&aqi=no&alerts=no`;

      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
      });

      if (!response.ok) {
        console.error('WeatherAPI error:', response.status, await response.text());
        return null;
      }

      const data = await response.json();
      const forecast = this.parseResponse(data);

      // Cache result
      try {
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({
          forecast,
          fetchedAt: Date.now()
        }));
      } catch {}

      return forecast;
    } catch (error) {
      console.error('Weather fetch failed:', error);
      return null;
    }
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
   * Get location string for WeatherAPI query.
   * Tries GPS coordinates first, falls back to "auto:ip".
   */
  private async getLocation(): Promise<string | null> {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Low
        });
        return `${loc.coords.latitude},${loc.coords.longitude}`;
      }
    } catch {
      // Location permission denied or unavailable
    }

    // Fallback: IP-based geolocation (WeatherAPI supports this)
    return 'auto:ip';
  }

  private async getCached(): Promise<WeeklyForecast | null> {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (!raw) return null;

      const cache: WeatherCache = JSON.parse(raw);
      if (Date.now() - cache.fetchedAt > CACHE_TTL) {
        await AsyncStorage.removeItem(CACHE_KEY);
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
