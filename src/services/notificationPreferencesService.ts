import { supabase } from '../lib/supabase';

export type NotificationPreferenceKey =
  | 'dailyLookReady'
  | 'tryOnNeedsAction'
  | 'videoCompleted'
  | 'priceDrops';

export type NotificationPreferences = Record<NotificationPreferenceKey, boolean>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  dailyLookReady: true,
  tryOnNeedsAction: true,
  videoCompleted: true,
  priceDrops: true,
};

const profilesTable = () => supabase.from('profiles') as any;

class NotificationPreferencesService {
  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const { data, error } = await profilesTable()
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

    const { error } = await profilesTable()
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
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<Record<NotificationPreferenceKey, unknown>>
    : {};

  return {
    dailyLookReady: raw.dailyLookReady !== false,
    tryOnNeedsAction: raw.tryOnNeedsAction !== false,
    videoCompleted: raw.videoCompleted !== false,
    priceDrops: raw.priceDrops !== false,
  };
}

export const notificationPreferencesService = new NotificationPreferencesService();
