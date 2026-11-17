import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Bell, Shirt, Tag, Video } from 'lucide-react-native';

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
  {
    key: 'priceDrops',
    title: 'Price drops',
    description: 'Notify me when an item I am watching drops in price.',
    accessibilityLabel: 'Price drop notifications',
    icon: <Tag size={20} color={colors.text.secondary} />,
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
        if (active) {
          setPreferences(loaded);
        }
      } catch (error) {
        console.warn('Failed to load notification preferences.', {
          message: error instanceof Error ? error.message : String(error),
        });
        if (active) {
          Alert.alert('Notifications', 'Unable to load notification settings right now.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [userId]);

  const handleToggle = async (key: NotificationPreferenceKey, enabled: boolean) => {
    if (!userId || savingKey) {
      return;
    }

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
            onValueChange={(enabled) => void handleToggle(row.key, enabled)}
            trackColor={{ false: colors.border.light, true: colors.primary }}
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
