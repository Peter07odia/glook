import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { supabase } from '../lib/supabase';
import {
  getDailyFitWidgetConfiguration,
  reloadDailyFitWidget,
  setDailyFitWidgetConfiguration,
  setDailyFitWidgetSnapshot,
  setDailyFitWidgetWeather,
} from './widgetBridge';
import { plannedOutfitService } from './plannedOutfitService';
import { pushNotificationService } from './pushNotificationService';
import { weatherService } from './weatherService';
import { buildDailyWeatherSnapshot } from './widgetWeather';

const WIDGET_AUTOMATION_ENABLED_KEY = 'daily-widget-automation-enabled';
const WIDGET_TRYON_DEFAULT_KEY = 'daily-fit-tryon-default';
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

  /**
   * Widget try-on is on for newly planned days unless the user turned the
   * default off (Daily Fit explainer). Each generated day uses a try-on credit,
   * which the explainer tells them before the first one is spent.
   */
  async getWidgetTryOnEnabledDefault(): Promise<boolean> {
    if (!isWidgetSupportedPlatform()) return false;
    return (await AsyncStorage.getItem(WIDGET_TRYON_DEFAULT_KEY)) !== 'off';
  }

  async setWidgetTryOnDefault(enabled: boolean): Promise<void> {
    await AsyncStorage.setItem(WIDGET_TRYON_DEFAULT_KEY, enabled ? 'on' : 'off');
  }

  async enableForUser(userId?: string): Promise<WidgetRegistrationResult> {
    if (!isWidgetSupportedPlatform()) {
      throw new Error('Daily widget automation is not available on this platform.');
    }

    const deviceId = await pushNotificationService.getOrCreateDeviceId();
    const expoPushToken = await pushNotificationService.getExpoPushTokenIfAllowed();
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
    await this.refreshWidget(registeredUserId);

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
    if (!locallyEnabled && !appGroupConfig.isConfigured) {
      // Automation is opt-in (planner toggle), but a widget the user already
      // placed on the home screen should still reflect today's plan.
      await this.refreshWidget(userId);
      return;
    }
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

    await this.refreshWidget(userId);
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

  async refreshWidget(userId?: string): Promise<void> {
    if (isWidgetSupportedPlatform()) {
      // The iOS widget re-fetches widget-daily-look itself on each timeline
      // refresh, but the Android widget only renders what the app pushes —
      // so pull the day's look (plan + finished try-on) and push it whenever
      // we know who is signed in.
      if (userId) {
        try {
          await plannedOutfitService.syncWidgetDailyLookSnapshot({
            userId,
            dateKey: localDateKey(new Date()),
          });
        } catch (error) {
          console.warn('Widget daily look sync failed; keeping the last snapshot.', {
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
      if (await this.isAutomationEnabled()) {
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
    }
    await reloadDailyFitWidget();
  }

}

const localDateKey = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const widgetAutomationService = new WidgetAutomationService();
