export type TryOnErrorAction =
  | { kind: 'retry' }
  | { kind: 'open_paywall' }
  | { kind: 'change_photo' }
  | { kind: 'defer_to_profile' }
  | { kind: 'wait' }
  | { kind: 'dismiss' };

export interface TryOnErrorButton {
  label: string;
  action: TryOnErrorAction;
}

export interface TryOnErrorUX {
  title: string;
  body: string;
  primary: TryOnErrorButton;
  secondary?: TryOnErrorButton;
  severity: 'info' | 'warning' | 'error';
}

const DEFER_MESSAGE =
  "We'll mark it in your Profile tab when it's ready.";

export function getTryOnErrorUX(
  code: string | undefined,
  status: number | undefined,
  fallbackMessage?: string,
): TryOnErrorUX {
  switch (code) {
    case 'TRYON_LIMIT_EXCEEDED':
    case 'INSUFFICIENT_CREDITS':
      return {
        title: "You're out of try-on credits",
        body: 'Upgrade your plan to keep trying on outfits this month.',
        primary: { label: 'See plans', action: { kind: 'open_paywall' } },
        secondary: { label: 'Not now', action: { kind: 'dismiss' } },
        severity: 'warning',
      };

    case 'TRYON_HOURLY_RATE_LIMIT':
      return {
        title: 'Slow down a moment',
        body:
          "You're trying on faster than our system processes. Try again in about 10 minutes.",
        primary: { label: 'Got it', action: { kind: 'wait' } },
        secondary: { label: 'Upgrade for more', action: { kind: 'open_paywall' } },
        severity: 'info',
      };

    case 'TRYON_DAILY_RATE_LIMIT':
      return {
        title: 'Daily limit reached',
        body:
          "You've used today's try-ons. Come back tomorrow or upgrade for more.",
        primary: { label: 'See plans', action: { kind: 'open_paywall' } },
        secondary: { label: 'Not now', action: { kind: 'dismiss' } },
        severity: 'warning',
      };

    case 'GEMINI_CONTENT_BLOCKED':
      return {
        title: "This photo can't be used",
        body:
          "Our system can't process this image due to content guidelines. Try a different photo of yourself.",
        primary: {
          label: 'Use different photo',
          action: { kind: 'change_photo' },
        },
        secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
        severity: 'error',
      };

    case 'IDENTITY_LOCK_MISMATCH':
    case 'FRAME_LOCK_MISMATCH':
      return {
        title: 'Your try-on is still being prepared',
        body: `Give us a moment. ${DEFER_MESSAGE}`,
        primary: { label: 'OK', action: { kind: 'defer_to_profile' } },
        severity: 'info',
      };

    case 'EDGE_FUNCTION_TIMEOUT':
      return {
        title: 'Your try-on is still being prepared',
        body: `It's taking a little longer than usual. ${DEFER_MESSAGE}`,
        primary: { label: 'OK', action: { kind: 'defer_to_profile' } },
        severity: 'info',
      };

    case 'GEMINI_HIGH_DEMAND':
      return {
        title: 'Try-on model is busy',
        body:
          'Lots of people are trying on right now. Give it about 15 seconds and try again.',
        primary: { label: 'Retry', action: { kind: 'retry' } },
        secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
        severity: 'info',
      };

    case 'GEMINI_QUOTA_EXCEEDED':
      return {
        title: 'Try-on model is over quota',
        body:
          'Our AI provider is rate-limiting us. Please try again in a few minutes.',
        primary: { label: 'Retry', action: { kind: 'retry' } },
        secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
        severity: 'warning',
      };

    default:
      break;
  }

  if (status === 401) {
    return {
      title: 'Please sign in again',
      body: 'Your session expired. Sign in to continue trying on.',
      primary: { label: 'OK', action: { kind: 'dismiss' } },
      severity: 'warning',
    };
  }

  if (code === undefined && status === undefined) {
    return {
      title: 'Connection problem',
      body: 'Check your internet connection and try again.',
      primary: { label: 'Retry', action: { kind: 'retry' } },
      secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
      severity: 'warning',
    };
  }

  return {
    title: "Try-on couldn't finish",
    body:
      fallbackMessage && fallbackMessage.trim().length > 0
        ? fallbackMessage
        : 'Something unexpected happened. Please try again.',
    primary: { label: 'Retry', action: { kind: 'retry' } },
    secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
    severity: 'error',
  };
}
