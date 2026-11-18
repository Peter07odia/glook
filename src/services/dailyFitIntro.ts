import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';

import { supabase } from '../lib/supabase';
import type { PlannedOutfit } from '../features/planner/types';
import { widgetAutomationService } from './widgetAutomationService';
import { selectWidgetTryOnItems } from './widgetTryOnSelection';

const INTRO_SEEN_KEY = 'daily-fit-intro-seen';

/** Copy for the one-time Daily Fit explainer shown before any credit is used. */
export function buildDailyFitIntroMessage(creditsRemaining: number | null): string {
  const balance = creditsRemaining === null
    ? ''
    : ` You have ${creditsRemaining} try-on ${creditsRemaining === 1 ? 'credit' : 'credits'} left this month.`;
  return 'The night before each planned day, Glook creates a try-on of that look so it is ready on your '
    + 'home-screen widget and in a morning notification.\n\n'
    + `Each planned day uses 1 try-on credit.${balance} You can turn it off for any day in the planner.`;
}

async function fetchTryOnCreditsRemaining(userId: string): Promise<number | null> {
  try {
    const nowIso = new Date().toISOString();
    const { data } = await (supabase as any)
      .from('usage_balances')
      .select('tryon_credits_total,tryon_credits_used')
      .eq('user_id', userId)
      .lte('period_start', nowIso)
      .gt('period_end', nowIso)
      .maybeSingle();
    if (!data || !(Number(data.tryon_credits_total) > 0)) return null;
    return Math.max(Number(data.tryon_credits_total) - Number(data.tryon_credits_used || 0), 0);
  } catch {
    return null;
  }
}

function askKeepDailyFit(message: string): Promise<boolean> {
  return new Promise(resolve => {
    Alert.alert(
      'Daily Fit try-on is on',
      message,
      [
        { text: 'Turn off', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Keep on', style: 'default', onPress: () => resolve(true) },
      ],
      { cancelable: false },
    );
  });
}

let pendingIntro: Promise<boolean> | null = null;

/**
 * Whether newly planned days get widget try-on. It is on by default; the first
 * time a plan is saved the user is told what it does and what it costs, and can
 * turn it off. Concurrent saves (a whole week from chat) share one prompt.
 */
export async function confirmDailyFitDefault(userId: string): Promise<boolean> {
  if (!(await widgetAutomationService.getWidgetTryOnEnabledDefault())) return false;
  if ((await AsyncStorage.getItem(INTRO_SEEN_KEY)) === 'true') return true;
  if (!pendingIntro) {
    pendingIntro = (async () => {
      const keep = await askKeepDailyFit(buildDailyFitIntroMessage(await fetchTryOnCreditsRemaining(userId)));
      await AsyncStorage.setItem(INTRO_SEEN_KEY, 'true');
      await widgetAutomationService.setWidgetTryOnDefault(keep);
      if (keep && !(await widgetAutomationService.isAutomationEnabled())) {
        // Register this device so the widget and morning notification can find the look.
        void widgetAutomationService.enableForUser(userId).catch(() => {});
      }
      return keep;
    })().finally(() => { pendingIntro = null; });
  }
  return pendingIntro;
}

/** Widget try-on value to save with a planned look (only complete looks can generate). */
export async function resolveWidgetTryOnForSave(outfit: PlannedOutfit, userId: string): Promise<boolean> {
  const requested = outfit.widgetTryOnEnabled ?? await confirmDailyFitDefault(userId);
  return requested && selectWidgetTryOnItems(outfit).canGenerate;
}
