type AvatarImageQuality = 'pass' | 'warn' | 'fail';

export interface AvatarSourceQualityInput {
  image_quality?: AvatarImageQuality | string | null;
  recommend_reupload?: boolean | null;
  reupload_reason?: string | null;
}

export interface AvatarSourceQualityGate {
  canContinue: boolean;
  blockedAttemptCount: number;
  severity: 'pass' | 'warn' | 'fail-blocked' | 'fail-allowed';
  message: string | null;
}

const DEFAULT_FAIL_MESSAGE = 'Use a clear, well-lit photo where your face and body are easy to see.';
const DEFAULT_WARN_MESSAGE = 'This photo can work, but a clearer full-body photo may create a better avatar.';

export function getAvatarSourceQualityGate(
  analysis: AvatarSourceQualityInput | null | undefined,
  previousBlockedAttemptCount: number
): AvatarSourceQualityGate {
  const imageQuality = analysis?.image_quality === 'fail' || analysis?.image_quality === 'warn'
    ? analysis.image_quality
    : 'pass';
  const reason = typeof analysis?.reupload_reason === 'string' && analysis.reupload_reason.trim()
    ? analysis.reupload_reason.trim()
    : null;

  if (imageQuality === 'fail' || analysis?.recommend_reupload === true) {
    if (previousBlockedAttemptCount < 2) {
      return {
        canContinue: false,
        blockedAttemptCount: previousBlockedAttemptCount + 1,
        severity: 'fail-blocked',
        message: reason ?? DEFAULT_FAIL_MESSAGE,
      };
    }

    return {
      canContinue: true,
      blockedAttemptCount: previousBlockedAttemptCount,
      severity: 'fail-allowed',
      message: reason ?? DEFAULT_FAIL_MESSAGE,
    };
  }

  if (imageQuality === 'warn') {
    return {
      canContinue: true,
      blockedAttemptCount: previousBlockedAttemptCount,
      severity: 'warn',
      message: reason ?? DEFAULT_WARN_MESSAGE,
    };
  }

  return {
    canContinue: true,
    blockedAttemptCount: previousBlockedAttemptCount,
    severity: 'pass',
    message: null,
  };
}
