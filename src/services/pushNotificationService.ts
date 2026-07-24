import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '../lib/supabase';

const APP_PUSH_DEVICE_ID_KEY = 'app-push-device-id';
const LEGACY_WIDGET_DEVICE_ID_KEY = 'daily-widget-device-id';

export type PushRegistrationResult = {
  deviceId: string;
  expoPushToken: string | null;
  permissionsGranted: boolean;
  registered: boolean;
};

class PushNotificationService {
  async syncForAuthenticatedUser(_userId: string): Promise<PushRegistrationResult> {
    const deviceId = await this.getOrCreateDeviceId();
    const expoPushToken = await this.getExpoPushTokenIfAllowed();

    if (!expoPushToken) {
      return {
        deviceId,
        expoPushToken: null,
        permissionsGranted: await this.hasPermission(),
        registered: false,
      };
    }

    try {
      const { data, error } = await supabase.functions.invoke('push-register-device', {
        body: {
          deviceId,
          platform: Platform.OS,
          expoPushToken,
        },
      });

      if (!error && data?.success !== false) {
        return {
          deviceId,
          expoPushToken,
          permissionsGranted: true,
          registered: true,
        };
      }

      console.warn('Push device registration failed.', {
        message: data?.error || error?.message || 'Unknown push registration error',
      });
    } catch (error) {
      console.warn('Push device registration failed.', {
        message: error instanceof Error ? error.message : String(error),
      });
    }

    return {
      deviceId,
      expoPushToken,
      permissionsGranted: true,
      registered: false,
    };
  }

  async disableForCurrentUser(): Promise<boolean> {
    const deviceId =
      await AsyncStorage.getItem(APP_PUSH_DEVICE_ID_KEY) ||
      await AsyncStorage.getItem(LEGACY_WIDGET_DEVICE_ID_KEY);

    if (!deviceId) {
      return true;
    }

    try {
      const { data, error } = await supabase.functions.invoke('push-unregister-device', {
        body: { deviceId },
      });

      if (!error && data?.success !== false) {
        return true;
      }

      console.warn('Push device unregister failed.', {
        message: data?.error || error?.message || 'Unknown push unregister error',
      });
      return false;
    } catch (error) {
      console.warn('Push device unregister failed.', {
        message: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  async getOrCreateDeviceId(): Promise<string> {
    const existing = await AsyncStorage.getItem(APP_PUSH_DEVICE_ID_KEY);
    if (existing) return existing;

    const legacyWidgetDeviceId = await AsyncStorage.getItem(LEGACY_WIDGET_DEVICE_ID_KEY);
    if (legacyWidgetDeviceId) {
      await AsyncStorage.setItem(APP_PUSH_DEVICE_ID_KEY, legacyWidgetDeviceId);
      return legacyWidgetDeviceId;
    }

    const generated = typeof Crypto.randomUUID === 'function'
      ? Crypto.randomUUID()
      : `app-push-device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await AsyncStorage.setItem(APP_PUSH_DEVICE_ID_KEY, generated);
    return generated;
  }

  async getExpoPushTokenIfAllowed(): Promise<string | null> {
    await this.ensureAndroidChannel();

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
      console.warn('Push notifications unavailable; continuing auth sync without them.', {
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  private async hasPermission(): Promise<boolean> {
    const permissions = await Notifications.getPermissionsAsync();
    return permissions.status === 'granted';
  }

  private async ensureAndroidChannel(): Promise<void> {
    if (Platform.OS !== 'android') return;

    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
    });
  }
}

export const pushNotificationService = new PushNotificationService();
