export type TryOnErrorAction =
  | { kind: 'retry' }
  | { kind: 'open_paywall' }
  | { kind: 'change_photo' }
  | { kind: 'defer_to_profile' }
  | { kind: 'wait' }
  | { kind: 'dismiss' };

export interface TryOnErrorUX {
  title: string;
  body: string;
  primary: { label: string; action: TryOnErrorAction };
  secondary?: { label: string; action: TryOnErrorAction };
  severity: 'info' | 'warning' | 'error';
}

const DEFER_BODY_TIMEOUT =
  "It's taking a little longer than usual. We'll mark it in your Profile tab as soon as it's ready.";
const DEFER_BODY_MISMATCH =
  "Give us a moment. We'll mark it in your Profile tab when it's ready.";
const DEFER_TITLE = 'Your try-on is still being prepared';

const FALLBACK_BODY = 'Something unexpected happened. Please try again.';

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
        body: "You're trying on faster than our system processes. Try again in about 10 minutes.",
        primary: { label: 'Got it', action: { kind: 'wait' } },
        secondary: { label: 'Upgrade for more', action: { kind: 'open_paywall' } },
        severity: 'info',
      };

    case 'TRYON_DAILY_RATE_LIMIT':
      return {
        title: 'Daily limit reached',
        body: "You've used today's try-ons. Come back tomorrow or upgrade for more.",
        primary: { label: 'See plans', action: { kind: 'open_paywall' } },
        secondary: { label: 'Not now', action: { kind: 'dismiss' } },
        severity: 'warning',
      };

    case 'GEMINI_CONTENT_BLOCKED':
      return {
        title: "This clothing item can't be used",
        body: "This clothing item can't be processed for virtual try-on due to content guidelines. Choose a different clothing item.",
        primary: { label: 'Choose another item', action: { kind: 'dismiss' } },
        secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
        severity: 'warning',
      };

    case 'WARDROBE_ITEM_BLOCKED':
      return {
        title: "This clothing item can't be used",
        body: fallbackMessage && fallbackMessage.trim()
          ? fallbackMessage
          : "This clothing item can't be processed for virtual try-on due to content guidelines. Choose a different clothing item.",
        primary: { label: 'Choose another item', action: { kind: 'dismiss' } },
        severity: 'warning',
      };

    case 'IDENTITY_LOCK_MISMATCH':
    case 'FRAME_LOCK_MISMATCH':
      return {
        title: DEFER_TITLE,
        body: DEFER_BODY_MISMATCH,
        primary: { label: 'OK', action: { kind: 'defer_to_profile' } },
        severity: 'info',
      };

    case 'EDGE_FUNCTION_TIMEOUT':
      return {
        title: DEFER_TITLE,
        body: DEFER_BODY_TIMEOUT,
        primary: { label: 'OK', action: { kind: 'defer_to_profile' } },
        severity: 'info',
      };

    case 'GEMINI_HIGH_DEMAND':
      return {
        title: 'Try-on model is busy',
        body: 'Lots of people are trying on right now. Give it about 15 seconds and try again.',
        primary: { label: 'Retry', action: { kind: 'retry' } },
        secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
        severity: 'info',
      };

    case 'GEMINI_QUOTA_EXCEEDED':
      return {
        title: 'Try-on model is over quota',
        body: 'Our AI provider is rate-limiting us. Please try again in a few minutes.',
        primary: { label: 'Retry', action: { kind: 'retry' } },
        secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
        severity: 'warning',
      };
  }

  if (status === 401) {
    return {
      title: 'Please sign in again',
      body: 'Your session expired. Sign in to continue trying on.',
      primary: { label: 'OK', action: { kind: 'dismiss' } },
      severity: 'warning',
    };
  }

  // Detect a true network failure by requiring positive evidence in the message
  // (e.g. "network request failed", "fetch failed", "offline", "could not connect").
  // Absence of code+status alone is NOT enough — many backend errors arrive with
  // no code attached but are clearly not network failures (e.g. "Generation
  // stopped: IMAGE_SAFETY"). Misclassifying those as "Connection problem" is
  // user-hostile because the suggested fix (check internet) is wrong.
  const lower = (fallbackMessage ?? '').toLowerCase();
  const looksLikeNetworkFailure =
    code === undefined &&
    status === undefined &&
    (
      lower.includes('network request failed') ||
      lower.includes('fetch failed') ||
      lower.includes('failed to fetch') ||
      lower.includes('offline') ||
      lower.includes('could not connect') ||
      lower.includes('no internet') ||
      lower.includes('connection refused') ||
      lower.includes('connection lost') ||
      lower.includes('econnreset') ||
      lower.includes('enotfound') ||
      lower === '' // truly empty message and no code/status → most likely network
    );

  if (looksLikeNetworkFailure) {
    return {
      title: 'Connection problem',
      body: 'Check your internet connection and try again.',
      primary: { label: 'Retry', action: { kind: 'retry' } },
      secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
      severity: 'error',
    };
  }

  return {
    title: "Try-on couldn't finish",
    body: fallbackMessage && fallbackMessage.trim() ? fallbackMessage : FALLBACK_BODY,
    primary: { label: 'Retry', action: { kind: 'retry' } },
    secondary: { label: 'Cancel', action: { kind: 'dismiss' } },
    severity: 'error',
  };
}
