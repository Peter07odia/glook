/**
 * App-wide haptic feedback. Every call is fire-and-forget: a device without a
 * haptic engine (or the web build) quietly does nothing, and a failure never
 * reaches the caller.
 */
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const supported = Platform.OS === 'ios' || Platform.OS === 'android';

function run(effect: () => Promise<void>): void {
  if (!supported) return;
  try {
    effect().catch(() => {});
  } catch {
    // no haptic engine
  }
}

export const haptics = {
  /** A light tap: swaps, toggles, small confirmations. */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** A selection tick: a drag passing a threshold, a pin toggled. */
  tick: () => run(() => Haptics.selectionAsync()),
  /** Something finished well: saved, added, result ready. */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Needs attention: a discard prompt, a failed generation. */
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
