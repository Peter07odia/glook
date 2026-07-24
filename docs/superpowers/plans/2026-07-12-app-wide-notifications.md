# App-Wide Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status update 2026-07-13:** Local implementation, focused verification, and Supabase Edge Function deployment are complete. Remaining open items are native app rebuild and manual real-device verification.

**Goal:** Move Glook push notifications from widget-coupled registration to app-wide registration, add user-facing notification toggles, and notify users when video generation finishes.

**Architecture:** Keep Expo Push as the first implementation because the app already uses `expo-notifications`, `app.config.js` already has the config plugin, and `user_push_tokens` already exists. Register a device-wide Expo push token after authentication through a new client service and a dedicated Supabase Edge Function, store notification preferences in the existing `profiles.notification_preferences` JSON column, and route all server push sends through one shared Edge Function helper.

**Tech Stack:** Expo Notifications, React Native, React Navigation deep links, AsyncStorage, Supabase Auth, Supabase Edge Functions on Deno, Supabase Postgres, Jest.

---

## Scope

**Included in this pass**
- App-wide push token registration after sign-in.
- Settings > Notifications screen with toggles for daily look ready, action-required try-on, and video ready.
- Shared Supabase Edge Function push sender for current backend notification send points.
- Video-ready push from `veo-video-generation` after the generated video URL is saved.
- Foreground notification display handling in `App.tsx`.

**Not included in this pass**
- Price-drop tracking or “Notify me” product buttons.
- Direct APNs/FCM integration.
- Marketing/promotional notification categories.
- Planner reminder scheduling beyond the already-active daily widget scheduler.

## Current Code Map

- `App.tsx` already imports `expo-notifications` and handles notification taps by opening `content.data.url`.
- `src/services/widgetAutomationService.ts` currently owns push permission/token creation even though notifications should be app-wide.
- `src/contexts/AuthContext.tsx` is the active authenticated-user sync point.
- `src/components/screens/ProfileScreen.tsx` currently routes Settings > Notifications to an onboarding-status alert.
- `src/components/ui/SettingsModal.tsx` owns the settings stack UI.
- `supabase/functions/widget-register-device/index.ts` stores push tokens as part of widget registration.
- `supabase/functions/widget-tryon-scheduler/index.ts` and `supabase/functions/gemini-virtual-tryon/index.ts` both contain duplicated `sendExpoPushToUser` functions.
- `supabase/functions/veo-video-generation/index.ts` already saves `result_video_url`; it does not currently send a push when that save succeeds.
- `supabase/migrations/20260626184846_daily_widget_tryon.sql` already creates `public.user_push_tokens`.
- `src/types/database.types.ts` already exposes `profiles.notification_preferences`.

## Task 1: Add App-Wide Push Service

**Files:**
- Create: `src/services/pushNotificationService.ts`
- Create: `src/services/__tests__/pushNotificationService.test.ts`
- Modify: `src/services/widgetAutomationService.ts`
- Modify: `src/services/__tests__/widgetAutomationService.test.ts`

- [x] **Step 1: Write the failing app-wide push service test**

Create `src/services/__tests__/pushNotificationService.test.ts`:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockGetPermissionsAsync = jest.fn();
const mockRequestPermissionsAsync = jest.fn();
const mockGetExpoPushTokenAsync = jest.fn();
const mockSetNotificationChannelAsync = jest.fn();
const mockInvoke = jest.fn();

jest.mock('expo-notifications', () => ({
  AndroidImportance: { MAX: 'MAX' },
  getPermissionsAsync: mockGetPermissionsAsync,
  requestPermissionsAsync: mockRequestPermissionsAsync,
  getExpoPushTokenAsync: mockGetExpoPushTokenAsync,
  setNotificationChannelAsync: mockSetNotificationChannelAsync,
}));

jest.mock('expo-constants', () => ({
  expoConfig: { extra: { eas: { projectId: 'test-project-id' } } },
  easConfig: null,
}));

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => 'app-device-id'),
}));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: mockInvoke },
  },
}));

describe('pushNotificationService', () => {
  beforeEach(async () => {
    jest.resetModules();
    jest.clearAllMocks();
    await AsyncStorage.clear();
    mockGetPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockRequestPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[app]' });
    mockInvoke.mockResolvedValue({ data: { success: true }, error: null });
  });

  it('registers the authenticated device push token app-wide', async () => {
    const { pushNotificationService } = require('../pushNotificationService');

    await expect(pushNotificationService.syncForAuthenticatedUser('user-1')).resolves.toEqual({
      deviceId: 'app-device-id',
      expoPushToken: 'ExponentPushToken[app]',
      permissionsGranted: true,
      registered: true,
    });

    expect(mockGetExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'test-project-id' });
    expect(mockInvoke).toHaveBeenCalledWith('push-register-device', {
      body: {
        deviceId: 'app-device-id',
        platform: 'ios',
        expoPushToken: 'ExponentPushToken[app]',
      },
    });
  });

  it('migrates the existing widget device id to the app push device id', async () => {
    await AsyncStorage.setItem('daily-widget-device-id', 'legacy-widget-device-id');
    const { pushNotificationService } = require('../pushNotificationService');

    await pushNotificationService.syncForAuthenticatedUser('user-1');

    await expect(AsyncStorage.getItem('app-push-device-id')).resolves.toBe('legacy-widget-device-id');
    expect(mockInvoke).toHaveBeenCalledWith('push-register-device', {
      body: expect.objectContaining({ deviceId: 'legacy-widget-device-id' }),
    });
  });

  it('does not call the backend when permission is denied', async () => {
    mockGetPermissionsAsync.mockResolvedValue({ status: 'denied' });
    mockRequestPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const { pushNotificationService } = require('../pushNotificationService');

    await expect(pushNotificationService.syncForAuthenticatedUser('user-1')).resolves.toEqual({
      deviceId: 'app-device-id',
      expoPushToken: null,
      permissionsGranted: false,
      registered: false,
    });

    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('keeps auth sync alive when Expo token creation fails', async () => {
    mockGetExpoPushTokenAsync.mockRejectedValue(
      new Error('no valid "aps-environment" entitlement string found for application'),
    );
    const { pushNotificationService } = require('../pushNotificationService');

    await expect(pushNotificationService.syncForAuthenticatedUser('user-1')).resolves.toEqual({
      deviceId: 'app-device-id',
      expoPushToken: null,
      permissionsGranted: true,
      registered: false,
    });

    expect(mockInvoke).not.toHaveBeenCalled();
  });
});
```

- [x] **Step 2: Run the failing service test**

Run:

```bash
npm test -- --runInBand src/services/__tests__/pushNotificationService.test.ts
```

Expected: FAIL because `src/services/pushNotificationService.ts` does not exist.

- [x] **Step 3: Implement the push service**

Create `src/services/pushNotificationService.ts`:

```ts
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

    const { data, error } = await supabase.functions.invoke('push-register-device', {
      body: {
        deviceId,
        platform: Platform.OS,
        expoPushToken,
      },
    });

    if (error || data?.success === false) {
      console.warn('Push device registration failed.', {
        message: data?.error || error?.message || 'Unknown push registration error',
      });
      return {
        deviceId,
        expoPushToken,
        permissionsGranted: true,
        registered: false,
      };
    }

    return {
      deviceId,
      expoPushToken,
      permissionsGranted: true,
      registered: true,
    };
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
        projectId ? { projectId } : undefined,
      );
      return tokenResponse.data;
    } catch (error) {
      console.warn('Push notifications unavailable; continuing without a push token.', {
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
      name: 'Default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#111827',
    });
  }
}

export const pushNotificationService = new PushNotificationService();
```

- [x] **Step 4: Reuse the app-wide push service in widget automation**

In `src/services/widgetAutomationService.ts`:

1. Remove imports for `expo-constants`, `expo-crypto`, and `expo-notifications`.
2. Add:

```ts
import { pushNotificationService } from './pushNotificationService';
```

3. Replace:

```ts
const deviceId = await this.getOrCreateDeviceId();
const expoPushToken = await this.getExpoPushTokenIfAllowed();
```

with:

```ts
const deviceId = await pushNotificationService.getOrCreateDeviceId();
const expoPushToken = await pushNotificationService.getExpoPushTokenIfAllowed();
```

4. Remove the private `getOrCreateDeviceId` and `getExpoPushTokenIfAllowed` methods from `WidgetAutomationService`.
5. Remove `WIDGET_DEVICE_ID_KEY` because the app-wide service now owns device identity.

- [x] **Step 5: Update widget service tests for the new service boundary**

In `src/services/__tests__/widgetAutomationService.test.ts`:

1. Remove the direct `expo-notifications`, `expo-constants`, and `expo-crypto` mocks.
2. Add:

```ts
const mockGetOrCreateDeviceId = jest.fn();
const mockGetExpoPushTokenIfAllowed = jest.fn();

jest.mock('../pushNotificationService', () => ({
  pushNotificationService: {
    getOrCreateDeviceId: mockGetOrCreateDeviceId,
    getExpoPushTokenIfAllowed: mockGetExpoPushTokenIfAllowed,
  },
}));
```

3. In `beforeEach`, add:

```ts
mockGetOrCreateDeviceId.mockResolvedValue('test-widget-device-id');
mockGetExpoPushTokenIfAllowed.mockResolvedValue('ExponentPushToken[test]');
```

4. In the token failure test, replace `mockGetExpoPushTokenAsync.mockRejectedValue(...)` with:

```ts
mockGetExpoPushTokenIfAllowed.mockResolvedValue(null);
```

- [x] **Step 6: Run service tests**

Run:

```bash
npm test -- --runInBand \
  src/services/__tests__/pushNotificationService.test.ts \
  src/services/__tests__/widgetAutomationService.test.ts
```

Expected: PASS.

## Task 2: Register Push Tokens Through Supabase

**Files:**
- Create: `supabase/functions/push-register-device/index.ts`

- [x] **Step 1: Create the Edge Function**

Create `supabase/functions/push-register-device/index.ts`:

```ts
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ success: false, error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = requiredEnv('SUPABASE_URL');
    const supabaseAnonKey = requiredEnv('SUPABASE_ANON_KEY');
    const supabaseServiceKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    const authHeader = req.headers.get('Authorization');

    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return json({ success: false, error: 'Authentication required' }, 401);
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: userError } = await authClient.auth.getUser();
    if (userError || !user) {
      return json({ success: false, error: 'Authentication invalid or expired' }, 401);
    }

    const body = await req.json();
    const deviceId = typeof body.deviceId === 'string' && body.deviceId.trim()
      ? body.deviceId.trim()
      : null;
    const platform = body.platform === 'android' ? 'android' : 'ios';
    const expoPushToken = typeof body.expoPushToken === 'string' && body.expoPushToken.trim()
      ? body.expoPushToken.trim()
      : null;

    if (!deviceId) {
      return json({ success: false, error: 'deviceId is required' }, 400);
    }

    if (!expoPushToken) {
      return json({ success: false, error: 'expoPushToken is required' }, 400);
    }

    const now = new Date().toISOString();
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error: revokePushError } = await serviceClient
      .from('user_push_tokens')
      .update({ enabled: false, updated_at: now })
      .eq('device_id', deviceId)
      .neq('user_id', user.id)
      .eq('enabled', true);

    if (revokePushError) {
      throw new Error(`Failed to disable previous push token owner: ${revokePushError.message}`);
    }

    const { error: pushError } = await serviceClient
      .from('user_push_tokens')
      .upsert({
        user_id: user.id,
        expo_push_token: expoPushToken,
        platform,
        device_id: deviceId,
        enabled: true,
        last_seen_at: now,
        updated_at: now,
      }, { onConflict: 'user_id,expo_push_token' });

    if (pushError) {
      throw new Error(`Failed to store push token: ${pushError.message}`);
    }

    return json({
      success: true,
      data: {
        userId: user.id,
        deviceId,
      },
    });
  } catch (error) {
    console.error('push-register-device failed:', error);
    return json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }, 500);
  }
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}
```

- [x] **Step 2: Confirm no migration is needed**

Run:

```bash
rg -n "create table if not exists public.user_push_tokens|notification_preferences" \
  supabase/migrations src/types/database.types.ts
```

Expected: output includes `public.user_push_tokens` and `profiles.notification_preferences`.

## Task 3: Add Notification Preferences Service

**Files:**
- Create: `src/services/notificationPreferencesService.ts`
- Create: `src/services/__tests__/notificationPreferencesService.test.ts`

- [x] **Step 1: Write the failing preferences test**

Create `src/services/__tests__/notificationPreferencesService.test.ts`:

```ts
const mockSelect = jest.fn();
const mockUpdate = jest.fn();

jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: jest.fn((table: string) => {
      if (table !== 'profiles') throw new Error(`Unexpected table ${table}`);
      return {
        select: mockSelect,
        update: mockUpdate,
      };
    }),
  },
}));

describe('notificationPreferencesService', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  it('returns defaults when the profile has no stored preferences', async () => {
    const eq = jest.fn().mockReturnThis();
    const single = jest.fn().mockResolvedValue({
      data: { notification_preferences: {} },
      error: null,
    });
    mockSelect.mockReturnValue({ eq, single });

    const { notificationPreferencesService } = require('../notificationPreferencesService');

    await expect(notificationPreferencesService.getPreferences('user-1')).resolves.toEqual({
      dailyLookReady: true,
      tryOnNeedsAction: true,
      videoCompleted: true,
    });
  });

  it('persists a single preference while preserving existing values', async () => {
    const selectEq = jest.fn().mockReturnThis();
    const single = jest.fn().mockResolvedValue({
      data: {
        notification_preferences: {
          dailyLookReady: false,
          tryOnNeedsAction: true,
        },
      },
      error: null,
    });
    mockSelect.mockReturnValue({ eq: selectEq, single });

    const updateEq = jest.fn().mockResolvedValue({ error: null });
    mockUpdate.mockReturnValue({ eq: updateEq });

    const { notificationPreferencesService } = require('../notificationPreferencesService');

    await notificationPreferencesService.setPreference('user-1', 'videoCompleted', false);

    expect(mockUpdate).toHaveBeenCalledWith({
      notification_preferences: {
        dailyLookReady: false,
        tryOnNeedsAction: true,
        videoCompleted: false,
      },
      updated_at: expect.any(String),
    });
    expect(updateEq).toHaveBeenCalledWith('id', 'user-1');
  });
});
```

- [x] **Step 2: Run the failing preferences test**

Run:

```bash
npm test -- --runInBand src/services/__tests__/notificationPreferencesService.test.ts
```

Expected: FAIL because the service does not exist.

- [x] **Step 3: Implement the preferences service**

Create `src/services/notificationPreferencesService.ts`:

```ts
import { supabase } from '../lib/supabase';

export type NotificationPreferenceKey =
  | 'dailyLookReady'
  | 'tryOnNeedsAction'
  | 'videoCompleted';

export type NotificationPreferences = Record<NotificationPreferenceKey, boolean>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  dailyLookReady: true,
  tryOnNeedsAction: true,
  videoCompleted: true,
};

class NotificationPreferencesService {
  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const { data, error } = await supabase
      .from('profiles')
      .select('notification_preferences')
      .eq('id', userId)
      .single();

    if (error) {
      throw error;
    }

    return normalizePreferences(data?.notification_preferences);
  }

  async setPreference(
    userId: string,
    key: NotificationPreferenceKey,
    enabled: boolean,
  ): Promise<NotificationPreferences> {
    const current = await this.getPreferences(userId);
    const next = {
      ...current,
      [key]: enabled,
    };

    const { error } = await supabase
      .from('profiles')
      .update({
        notification_preferences: next,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      throw error;
    }

    return next;
  }
}

function normalizePreferences(value: unknown): NotificationPreferences {
  const raw = value && typeof value === 'object'
    ? value as Partial<Record<NotificationPreferenceKey, unknown>>
    : {};

  return {
    dailyLookReady: raw.dailyLookReady !== false,
    tryOnNeedsAction: raw.tryOnNeedsAction !== false,
    videoCompleted: raw.videoCompleted !== false,
  };
}

export const notificationPreferencesService = new NotificationPreferencesService();
```

- [x] **Step 4: Run preferences tests**

Run:

```bash
npm test -- --runInBand src/services/__tests__/notificationPreferencesService.test.ts
```

Expected: PASS.

## Task 4: Add Settings > Notifications UI

**Files:**
- Create: `src/components/ui/NotificationSettingsContent.tsx`
- Modify: `src/components/ui/SettingsModal.tsx`
- Modify: `src/components/screens/ProfileScreen.tsx`
- Create: `src/components/ui/__tests__/notificationSettingsContent.test.tsx`

- [x] **Step 1: Write the UI regression test**

Create `src/components/ui/__tests__/notificationSettingsContent.test.tsx`:

```tsx
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockGetPreferences = jest.fn();
const mockSetPreference = jest.fn();

jest.mock('../../../services/notificationPreferencesService', () => ({
  notificationPreferencesService: {
    getPreferences: mockGetPreferences,
    setPreference: mockSetPreference,
  },
}));

describe('NotificationSettingsContent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetPreferences.mockResolvedValue({
      dailyLookReady: true,
      tryOnNeedsAction: true,
      videoCompleted: true,
    });
    mockSetPreference.mockResolvedValue({
      dailyLookReady: true,
      tryOnNeedsAction: true,
      videoCompleted: false,
    });
  });

  it('loads notification preferences and saves a changed toggle', async () => {
    const { NotificationSettingsContent } = require('../NotificationSettingsContent');
    const screen = render(<NotificationSettingsContent userId="user-1" />);

    expect(await screen.findByText('Video ready')).toBeTruthy();

    fireEvent(screen.getByLabelText('Video ready notifications'), 'valueChange', false);

    await waitFor(() => {
      expect(mockSetPreference).toHaveBeenCalledWith('user-1', 'videoCompleted', false);
    });
  });
});
```

- [x] **Step 2: Run the failing UI test**

Run:

```bash
npm test -- --runInBand src/components/ui/__tests__/notificationSettingsContent.test.tsx
```

Expected: FAIL because `NotificationSettingsContent` does not exist.

- [x] **Step 3: Implement the notification settings content**

Create `src/components/ui/NotificationSettingsContent.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Bell, Shirt, Video } from 'lucide-react-native';

import { colors } from '../../constants/colors';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NotificationPreferenceKey,
  NotificationPreferences,
  notificationPreferencesService,
} from '../../services/notificationPreferencesService';
import { AppText } from './Typography';

type NotificationSettingsContentProps = {
  userId: string | null | undefined;
};

type PreferenceRow = {
  key: NotificationPreferenceKey;
  title: string;
  description: string;
  accessibilityLabel: string;
  icon: React.ReactNode;
};

const preferenceRows: PreferenceRow[] = [
  {
    key: 'dailyLookReady',
    title: 'Daily look ready',
    description: "Notify me when today's planned try-on is ready.",
    accessibilityLabel: 'Daily look ready notifications',
    icon: <Shirt size={20} color={colors.text.secondary} />,
  },
  {
    key: 'tryOnNeedsAction',
    title: 'Try-on needs action',
    description: 'Notify me when a planned look needs a credit, avatar, or usable item image.',
    accessibilityLabel: 'Try-on needs action notifications',
    icon: <Bell size={20} color={colors.text.secondary} />,
  },
  {
    key: 'videoCompleted',
    title: 'Video ready',
    description: 'Notify me when a style video finishes generating.',
    accessibilityLabel: 'Video ready notifications',
    icon: <Video size={20} color={colors.text.secondary} />,
  },
];

export const NotificationSettingsContent: React.FC<NotificationSettingsContentProps> = ({ userId }) => {
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<NotificationPreferenceKey | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!userId) {
        setLoading(false);
        return;
      }

      try {
        const loaded = await notificationPreferencesService.getPreferences(userId);
        if (active) setPreferences(loaded);
      } catch (error) {
        console.warn('Failed to load notification preferences.', {
          message: error instanceof Error ? error.message : String(error),
        });
        if (active) {
          Alert.alert('Notifications', 'Unable to load notification settings right now.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [userId]);

  const handleToggle = async (key: NotificationPreferenceKey, enabled: boolean) => {
    if (!userId || savingKey) return;

    const previous = preferences;
    const optimistic = { ...preferences, [key]: enabled };
    setPreferences(optimistic);
    setSavingKey(key);

    try {
      const saved = await notificationPreferencesService.setPreference(userId, key, enabled);
      setPreferences(saved);
    } catch (error) {
      setPreferences(previous);
      console.warn('Failed to save notification preference.', {
        message: error instanceof Error ? error.message : String(error),
      });
      Alert.alert('Notifications', 'Unable to save this notification setting.');
    } finally {
      setSavingKey(null);
    }
  };

  if (!userId) {
    return (
      <View style={styles.emptyState}>
        <AppText style={styles.emptyTitle}>Sign in required</AppText>
        <AppText style={styles.emptyBody}>Sign in to manage push notifications for this device.</AppText>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator color={colors.primary} />
        <AppText style={styles.loadingText}>Loading notification settings...</AppText>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppText style={styles.intro}>
        Choose which app events can send iPhone notifications. Product price-drop alerts are not part of this release.
      </AppText>

      {preferenceRows.map((row, index) => (
        <View
          key={row.key}
          style={[
            styles.row,
            index === preferenceRows.length - 1 && styles.lastRow,
          ]}
        >
          <View style={styles.iconWrap}>{row.icon}</View>
          <View style={styles.rowText}>
            <AppText style={styles.rowTitle}>{row.title}</AppText>
            <AppText style={styles.rowDescription}>{row.description}</AppText>
          </View>
          <Switch
            accessibilityLabel={row.accessibilityLabel}
            value={preferences[row.key]}
            disabled={savingKey !== null}
            onValueChange={(enabled) => handleToggle(row.key, enabled)}
            trackColor={{ false: colors.border.medium, true: colors.primary }}
            thumbColor={colors.background.main}
          />
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 20,
  },
  intro: {
    color: colors.text.secondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
  },
  row: {
    alignItems: 'center',
    borderBottomColor: colors.border.light,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 16,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  iconWrap: {
    alignItems: 'center',
    backgroundColor: colors.background.off,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  rowDescription: {
    color: colors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  loadingState: {
    alignItems: 'center',
    gap: 12,
    padding: 32,
  },
  loadingText: {
    color: colors.text.secondary,
    fontSize: 14,
  },
  emptyState: {
    padding: 24,
  },
  emptyTitle: {
    color: colors.text.primary,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptyBody: {
    color: colors.text.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
});
```

- [x] **Step 4: Wire the content into the Settings modal**

In `src/components/ui/SettingsModal.tsx`:

1. Add import:

```ts
import { NotificationSettingsContent } from './NotificationSettingsContent';
```

2. Change:

```ts
type SettingsScreen = 'main' | 'editProfile' | 'preferences' | 'subscription';
```

to:

```ts
type SettingsScreen = 'main' | 'editProfile' | 'preferences' | 'subscription' | 'notifications';
```

3. Change `screenPositions` to:

```ts
const screenPositions: Record<SettingsScreen, number> = {
  main: 0,
  editProfile: 1,
  preferences: 2,
  subscription: 3,
  notifications: 4,
};
```

4. Add:

```ts
const handleNotificationsPress = () => {
  animateToScreen('notifications');
  onNotifications();
};

const handleBackToMainFromNotifications = () => {
  animateToScreen('main');
};
```

5. Replace the Settings row `onPress={onNotifications}` with:

```tsx
onPress={handleNotificationsPress}
```

6. Update each `inputRange` to `[0, 1, 2, 3, 4]` and append a fifth `outputRange` position. The main screen output becomes:

```ts
outputRange: [0, -screenWidth, -screenWidth * 2, -screenWidth * 3, -screenWidth * 4],
```

The existing edit, preferences, and subscription screens keep their current relative positions and add their final off-screen value.

7. Add a fifth `Animated.View` after the subscription screen:

```tsx
<Animated.View
  style={[
    styles.screen,
    {
      transform: [{
        translateX: slideAnim.interpolate({
          inputRange: [0, 1, 2, 3, 4],
          outputRange: [screenWidth * 4, screenWidth * 3, screenWidth * 2, screenWidth, 0],
        })
      }]
    }
  ]}
>
  <View style={styles.header}>
    <TouchableOpacity
      style={styles.backButton}
      onPress={handleBackToMainFromNotifications}
      activeOpacity={0.7}
      hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
    >
      <ChevronLeft size={28} color={colors.text.primary} strokeWidth={2} />
    </TouchableOpacity>

    <View style={styles.headerCenter}>
      <Heading level={4} style={styles.headerTitle}>
        Notifications
      </Heading>
    </View>

    <View style={styles.headerRight} />
  </View>

  <ScrollView style={styles.contentView} showsVerticalScrollIndicator={false}>
    <NotificationSettingsContent userId={user?.id ?? null} />
  </ScrollView>
</Animated.View>
```

- [x] **Step 5: Make the Profile handler stop showing onboarding status**

In `src/components/screens/ProfileScreen.tsx`, replace the body of `handleNotifications` with:

```ts
const handleNotifications = useCallback(() => {
  if (!isAuthenticated) {
    setShowSettingsModal(false);
    setTimeout(() => {
      setShowAuthModal(true);
    }, 400);
  }
}, [isAuthenticated]);
```

- [x] **Step 6: Run UI tests**

Run:

```bash
npm test -- --runInBand src/components/ui/__tests__/notificationSettingsContent.test.tsx
```

Expected: PASS.

## Task 5: Wire App Lifecycle and Foreground Handling

**Files:**
- Modify: `App.tsx`
- Modify: `src/contexts/AuthContext.tsx`

- [x] **Step 1: Add foreground notification display behavior**

In `App.tsx`, after imports and before `navigationLinking`, add:

```ts
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});
```

- [x] **Step 2: Register push tokens after authentication**

In `src/contexts/AuthContext.tsx`, add:

```ts
import { pushNotificationService } from '../services/pushNotificationService';
```

In the existing `useEffect` that syncs widget state after `loading` changes, replace:

```ts
const widgetSync = user?.id
  ? widgetAutomationService.syncForAuthenticatedUser(user.id)
  : widgetAutomationService.clearForSignedOutUser();
void widgetSync.catch((error) => {
  console.warn('Widget account synchronization failed.', {
    message: error instanceof Error ? error.message : String(error),
  });
});
```

with:

```ts
if (user?.id) {
  void pushNotificationService.syncForAuthenticatedUser(user.id).catch((error) => {
    console.warn('Push notification synchronization failed.', {
      message: error instanceof Error ? error.message : String(error),
    });
  });

  void widgetAutomationService.syncForAuthenticatedUser(user.id).catch((error) => {
    console.warn('Widget account synchronization failed.', {
      message: error instanceof Error ? error.message : String(error),
    });
  });
  return;
}

void widgetAutomationService.clearForSignedOutUser().catch((error) => {
  console.warn('Widget sign-out cleanup failed.', {
    message: error instanceof Error ? error.message : String(error),
  });
});
```

- [x] **Step 3: Run focused TypeScript check for lifecycle files**

Run:

```bash
npm run typecheck -- --pretty false 2>&1 | rg "App.tsx|AuthContext|pushNotificationService" || true
```

Expected: no output for these files. Existing unrelated typecheck errors may still appear in a full typecheck.

## Task 6: Centralize Supabase Push Sending

**Files:**
- Create: `supabase/functions/_shared/push.ts`
- Modify: `supabase/functions/widget-tryon-scheduler/index.ts`
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts`

- [x] **Step 1: Create the shared push sender**

Create `supabase/functions/_shared/push.ts`:

```ts
export type PushPreferenceKey =
  | 'dailyLookReady'
  | 'tryOnNeedsAction'
  | 'videoCompleted';

export type ExpoPushMessage = {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  preferenceKey?: PushPreferenceKey;
};

export async function sendExpoPushToUser(
  serviceClient: any,
  userId: string,
  message: ExpoPushMessage,
): Promise<boolean> {
  if (message.preferenceKey) {
    const enabled = await isPreferenceEnabled(serviceClient, userId, message.preferenceKey);
    if (!enabled) return true;
  }

  const { data: tokens, error } = await serviceClient
    .from('user_push_tokens')
    .select('expo_push_token')
    .eq('user_id', userId)
    .eq('enabled', true);

  if (error) {
    console.error('Failed to load push tokens:', error.message);
    return false;
  }

  const pushTokens = (tokens || [])
    .map((row: { expo_push_token?: string }) => row.expo_push_token)
    .filter(Boolean);

  if (pushTokens.length === 0) return true;

  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(pushTokens.map((to: string) => ({
        to,
        title: message.title,
        body: message.body,
        sound: 'default',
        data: {
          type: message.preferenceKey || 'app_notification',
          ...(message.data || {}),
        },
      }))),
    });

    if (!response.ok) {
      throw new Error(`Expo push returned HTTP ${response.status}`);
    }

    return true;
  } catch (error) {
    console.error('Failed to send Expo push:', error);
    return false;
  }
}

async function isPreferenceEnabled(
  serviceClient: any,
  userId: string,
  key: PushPreferenceKey,
): Promise<boolean> {
  const { data, error } = await serviceClient
    .from('profiles')
    .select('notification_preferences')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.error('Failed to load notification preferences:', error.message);
    return true;
  }

  const preferences = data?.notification_preferences;
  if (!preferences || typeof preferences !== 'object') return true;

  return (preferences as Record<string, unknown>)[key] !== false;
}
```

- [x] **Step 2: Replace duplicated sender in widget scheduler**

In `supabase/functions/widget-tryon-scheduler/index.ts`:

1. Add at the top:

```ts
import { sendExpoPushToUser } from '../_shared/push.ts';
```

2. In `sendActionRequiredPush`, change the message to include:

```ts
preferenceKey: 'tryOnNeedsAction',
```

3. In `sendDueReadyNotifications`, change the ready message to include:

```ts
preferenceKey: 'dailyLookReady',
```

4. Delete the local `sendExpoPushToUser` function from this file.

- [x] **Step 3: Replace duplicated sender in Gemini try-on function**

In `supabase/functions/gemini-virtual-tryon/index.ts`:

1. Add at the top:

```ts
import { sendExpoPushToUser } from '../_shared/push.ts';
```

2. Delete the local `sendExpoPushToUser` function.
3. In the action-required send call inside `markWidgetJobFailure`, add:

```ts
preferenceKey: 'tryOnNeedsAction',
```

- [x] **Step 4: Check for remaining duplicated push helpers**

Run:

```bash
rg -n "async function sendExpoPushToUser|https://exp.host/--/api/v2/push/send" supabase/functions
```

Expected: output only includes `supabase/functions/_shared/push.ts`.

## Task 7: Send Video-Ready Pushes

**Files:**
- Modify: `supabase/functions/veo-video-generation/index.ts`

- [x] **Step 1: Add the shared push import**

In `supabase/functions/veo-video-generation/index.ts`, add:

```ts
import { sendExpoPushToUser } from '../_shared/push.ts';
```

- [x] **Step 2: Send the push only after the public video URL is saved**

After the successful `patchMetadata` call that writes `result_video_url: publicUrl`, add:

```ts
await sendExpoPushToUser(supabaseAdmin, userId, {
  title: 'Your style video is ready',
  body: 'Tap to view your generated try-on video.',
  preferenceKey: 'videoCompleted',
  data: {
    source: 'video_generation',
    tryOnResultId,
    url: `colorsoflife://tryon-result/${tryOnResultId}`,
  },
});
```

Keep this call out of the existing “already completed” branch so repeated poll calls do not resend the notification.

- [x] **Step 3: Run a source regression check**

Run:

```bash
rg -n "Your style video is ready|videoCompleted|sendExpoPushToUser" supabase/functions/veo-video-generation/index.ts
```

Expected: output shows the import and one send call in `veo-video-generation`.

## Task 8: Validate Native Push Configuration

**Files:**
- Inspect: `app.config.js`
- Inspect: `ios/Glook/Glook.entitlements`

- [x] **Step 1: Confirm Expo config plugin remains active**

Run:

```bash
rg -n '"expo-notifications"|projectId|bundleIdentifier|scheme' app.config.js
```

Expected: output includes `"expo-notifications"` and `extra.eas.projectId`.

- [x] **Step 2: Confirm generated iOS entitlement state**

Run:

```bash
npx expo config --type introspect | rg "aps-environment|expo-notifications|bundleIdentifier"
```

Expected: output includes `aps-environment` for iOS. If this is missing, run a native prebuild or use EAS credentials before physical-device testing.

- [x] **Step 3: Keep checked-in native entitlement risk visible**

Run:

```bash
rg -n "aps-environment|application-groups|applesignin" ios/Glook/Glook.entitlements
```

Expected: `application-groups` and Apple sign-in are present. If `aps-environment` is missing, local Xcode builds may still fail token creation even though EAS/CNG can inject it.

## Task 9: End-to-End Validation

**Files:**
- All changed files from Tasks 1-7.

- [x] **Step 1: Run focused Jest tests**

Run:

```bash
npm test -- --runInBand \
  src/services/__tests__/pushNotificationService.test.ts \
  src/services/__tests__/widgetAutomationService.test.ts \
  src/services/__tests__/notificationPreferencesService.test.ts \
  src/components/ui/__tests__/notificationSettingsContent.test.tsx
```

Expected: PASS.

- [x] **Step 2: Run focused TypeScript filter**

Run:

```bash
npm run typecheck -- --pretty false 2>&1 | rg "pushNotificationService|notificationPreferencesService|NotificationSettingsContent|SettingsModal|ProfileScreen|AuthContext|App.tsx" || true
```

Expected: no output for the notification files. Existing unrelated typecheck failures may still exist elsewhere.

- [ ] **Step 3: Manual device verification**

Use a real development or TestFlight build, not Expo Go:

```bash
npx expo start
```

Then:
- Open the installed Glook build on the iPhone.
- Sign in.
- Accept notification permission.
- Confirm Settings > Notifications opens the new toggle screen.
- Generate a style video, dismiss the foreground progress overlay, and wait for backend completion.
- Confirm the iPhone notification title is “Your style video is ready”.
- Tap the notification and confirm it opens `colorsoflife://tryon-result/<id>` in the Profile try-on result route.

- [x] **Step 4: Deploy backend functions**

Deploy the changed Supabase Edge Functions:

```bash
supabase functions deploy push-register-device
supabase functions deploy push-unregister-device
supabase functions deploy widget-tryon-scheduler
supabase functions deploy gemini-virtual-tryon
supabase functions deploy veo-video-generation
```

Supabase deployment completed on 2026-07-13 for:

- `push-register-device` version 1, `verify_jwt=true`
- `push-unregister-device` version 1, `verify_jwt=true`
- `veo-video-generation` version 35, `verify_jwt=true`
- `widget-tryon-scheduler` version 12, `verify_jwt=false`
- `gemini-virtual-tryon` version 132, `verify_jwt=false`

- [ ] **Step 5: Rebuild native app**

Rebuild the actual app binary so `ios/Glook/Glook.entitlements` is included. Hot reload is not enough for entitlement changes.

## Self-Review

**Spec coverage**
- App-wide registration: Task 1 and Task 5.
- Backend token storage: Task 2.
- Notification settings: Task 3 and Task 4.
- Existing widget notifications: Task 6.
- Video completion notification: Task 7.
- Expo Go versus real app behavior: Task 8 and Task 9.
- Price drop notifications: explicitly excluded from this pass.

**Placeholder scan**
- No placeholder implementation steps are required.
- No new table is required for this pass because `user_push_tokens` and `profiles.notification_preferences` already exist.

**Type consistency**
- Client preference keys are `dailyLookReady`, `tryOnNeedsAction`, and `videoCompleted`.
- Edge Function preference keys use the same strings.
- Deep-link data uses the existing `url` field already handled in `App.tsx`.
