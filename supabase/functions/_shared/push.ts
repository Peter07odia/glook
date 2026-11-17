export type PushPreferenceKey =
  | 'dailyLookReady'
  | 'tryOnNeedsAction'
  | 'videoCompleted'
  | 'priceDrops';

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
