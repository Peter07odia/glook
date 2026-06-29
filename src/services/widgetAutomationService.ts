import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '../lib/supabase';
import {
  reloadDailyFitWidget,
  setDailyFitWidgetConfiguration,
  setDailyFitWidgetWeather,
} from './widgetBridge';
import { weatherService } from './weatherService';
import { buildDailyWeatherSnapshot } from './widgetWeather';

const WIDGET_AUTOMATION_ENABLED_KEY = 'daily-widget-automation-enabled';
const WIDGET_DEVICE_ID_KEY = 'daily-widget-device-id';
const WIDGET_TOKEN_KEY = 'daily-widget-token';
const WIDGET_ENDPOINT_KEY = 'daily-widget-endpoint';

type WidgetRegistrationResult = {
  widgetToken: string;
  widgetEndpoint: string;
  notificationsEnabled: boolean;
};

class WidgetAutomationService {
  async isAutomationEnabled(): Promise<boolean> {
    const value = await AsyncStorage.getItem(WIDGET_AUTOMATION_ENABLED_KEY);
    return value === 'true';
  }

  async getWidgetTryOnEnabledDefault(): Promise<boolean> {
    return Platform.OS === 'ios' && await this.isAutomationEnabled();
  }

  async enableForUser(): Promise<WidgetRegistrationResult> {
    if (Platform.OS !== 'ios') {
      throw new Error('Daily widget automation is only available on iOS.');
    }

    const deviceId = await this.getOrCreateDeviceId();
    const expoPushToken = await this.getExpoPushTokenIfAllowed();
    const { data, error } = await supabase.functions.invoke('widget-register-device', {
      body: {
        deviceId,
        platform: 'ios',
        expoPushToken,
      },
    });

    if (error || !data?.success || !data?.data?.widgetToken || !data?.data?.widgetEndpoint) {
      throw new Error(data?.error || error?.message || 'Failed to register widget device.');
    }

    const widgetToken = data.data.widgetToken as string;
    const widgetEndpoint = data.data.widgetEndpoint as string;
    await AsyncStorage.multiSet([
      [WIDGET_AUTOMATION_ENABLED_KEY, 'true'],
      [WIDGET_TOKEN_KEY, widgetToken],
      [WIDGET_ENDPOINT_KEY, widgetEndpoint],
    ]);
    await setDailyFitWidgetConfiguration({
      widgetToken,
      widgetEndpoint,
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || null,
    });
    await this.refreshWidget();

    return {
      widgetToken,
      widgetEndpoint,
      notificationsEnabled: Boolean(expoPushToken),
    };
  }

  async disable(): Promise<void> {
    await AsyncStorage.setItem(WIDGET_AUTOMATION_ENABLED_KEY, 'false');
    await reloadDailyFitWidget();
  }

  async refreshWidget(): Promise<void> {
    if (Platform.OS === 'ios' && await this.isAutomationEnabled()) {
      try {
        const forecast = await weatherService.getWeeklyForecast();
        const weather = buildDailyWeatherSnapshot(forecast, localDateKey(new Date()));
        if (weather) await setDailyFitWidgetWeather(weather);
      } catch (error) {
        console.warn('Widget weather refresh failed; keeping the last forecast.', {
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    await reloadDailyFitWidget();
  }

  private async getOrCreateDeviceId(): Promise<string> {
    const existing = await AsyncStorage.getItem(WIDGET_DEVICE_ID_KEY);
    if (existing) return existing;

    const generated = typeof Crypto.randomUUID === 'function'
      ? Crypto.randomUUID()
      : `widget-device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await AsyncStorage.setItem(WIDGET_DEVICE_ID_KEY, generated);
    return generated;
  }

  private async getExpoPushTokenIfAllowed(): Promise<string | null> {
    const existingPermissions = await Notifications.getPermissionsAsync();
    let finalStatus = existingPermissions.status;

    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ||
      Constants.easConfig?.projectId;
    try {
      const tokenResponse = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined
      );
      return tokenResponse.data;
    } catch (error) {
      console.warn('Push notifications unavailable; continuing widget setup without them.', {
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }
}

const localDateKey = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const widgetAutomationService = new WidgetAutomationService();
