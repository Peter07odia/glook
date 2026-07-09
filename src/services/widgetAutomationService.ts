import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '../lib/supabase';
import {
  getDailyFitWidgetConfiguration,
  reloadDailyFitWidget,
  setDailyFitWidgetConfiguration,
  setDailyFitWidgetSnapshot,
  setDailyFitWidgetWeather,
} from './widgetBridge';
import { weatherService } from './weatherService';
import { buildDailyWeatherSnapshot } from './widgetWeather';

const WIDGET_AUTOMATION_ENABLED_KEY = 'daily-widget-automation-enabled';
const WIDGET_DEVICE_ID_KEY = 'daily-widget-device-id';
const WIDGET_TOKEN_KEY = 'daily-widget-token';
const WIDGET_ENDPOINT_KEY = 'daily-widget-endpoint';
const WIDGET_USER_ID_KEY = 'daily-widget-user-id';

// The Daily Fit widget is a native home-screen widget available on both iOS
// (WidgetKit) and Android (AppWidgetProvider). Web has no home-screen widget.
const isWidgetSupportedPlatform = (): boolean =>
  Platform.OS === 'ios' || Platform.OS === 'android';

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
    return isWidgetSupportedPlatform() && await this.isAutomationEnabled();
  }

  async enableForUser(userId?: string): Promise<WidgetRegistrationResult> {
    if (!isWidgetSupportedPlatform()) {
      throw new Error('Daily widget automation is not available on this platform.');
    }

    const deviceId = await this.getOrCreateDeviceId();
    const expoPushToken = await this.getExpoPushTokenIfAllowed();
    const { data, error } = await supabase.functions.invoke('widget-register-device', {
      body: {
        deviceId,
        platform: Platform.OS,
        expoPushToken,
      },
    });

    if (error || !data?.success || !data?.data?.widgetToken || !data?.data?.widgetEndpoint) {
      throw new Error(data?.error || error?.message || 'Failed to register widget device.');
    }

    const widgetToken = data.data.widgetToken as string;
    const widgetEndpoint = data.data.widgetEndpoint as string;
    const registeredUserId = data.data.userId as string | undefined || userId;
    const storedValues: [string, string][] = [
      [WIDGET_AUTOMATION_ENABLED_KEY, 'true'],
      [WIDGET_TOKEN_KEY, widgetToken],
      [WIDGET_ENDPOINT_KEY, widgetEndpoint],
    ];
    if (registeredUserId) storedValues.push([WIDGET_USER_ID_KEY, registeredUserId]);
    await AsyncStorage.multiSet(storedValues);
    await setDailyFitWidgetConfiguration({
      widgetToken,
      widgetEndpoint,
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || null,
      userId: registeredUserId || null,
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
    await this.clearForSignedOutUser();
  }

  async syncForAuthenticatedUser(userId: string): Promise<void> {
    if (!isWidgetSupportedPlatform()) return;

    const appGroupConfig = await getDailyFitWidgetConfiguration();
    const locallyEnabled = await this.isAutomationEnabled();
    if (!locallyEnabled && !appGroupConfig.isConfigured) return;
    if (!locallyEnabled) {
      await AsyncStorage.setItem(WIDGET_AUTOMATION_ENABLED_KEY, 'true');
    }

    const values = await AsyncStorage.multiGet([
      WIDGET_USER_ID_KEY,
      WIDGET_TOKEN_KEY,
      WIDGET_ENDPOINT_KEY,
    ]);
    const stored = Object.fromEntries(values);
    const needsRegistration =
      stored[WIDGET_USER_ID_KEY] !== userId
      || !stored[WIDGET_TOKEN_KEY]
      || !stored[WIDGET_ENDPOINT_KEY]
      || !appGroupConfig.isConfigured
      || (appGroupConfig.userId !== null && appGroupConfig.userId !== userId);

    if (needsRegistration) {
      await this.clearCachedSnapshot();
      await this.enableForUser(userId);
      return;
    }

    await this.refreshWidget();
  }

  async clearForSignedOutUser(): Promise<void> {
    await AsyncStorage.multiRemove([
      WIDGET_USER_ID_KEY,
      WIDGET_TOKEN_KEY,
      WIDGET_ENDPOINT_KEY,
    ]);
    await setDailyFitWidgetConfiguration({
      widgetToken: null,
      widgetEndpoint: null,
      supabaseUrl: null,
      userId: null,
    });
    await this.clearCachedSnapshot();
    await reloadDailyFitWidget();
  }

  private async clearCachedSnapshot(): Promise<void> {
    await setDailyFitWidgetSnapshot({
      date: localDateKey(new Date()),
      status: 'no_plan',
      outfit: null,
    });
  }

  async refreshWidget(): Promise<void> {
    if (isWidgetSupportedPlatform() && await this.isAutomationEnabled()) {
      try {
        const forecast = await weatherService.getWeeklyForecast();
        const weather = buildDailyWeatherSnapshot(forecast, localDateKey(new Date()));
        if (weather) await setDailyFitWidgetWeather({ ...weather });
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
