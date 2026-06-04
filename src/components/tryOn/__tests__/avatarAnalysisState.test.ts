import { getAvatarSourceQualityGate } from '../avatarAnalysisState';

describe('avatar analysis state', () => {
  it('blocks the first two failed source photos', () => {
    const analysis = {
      image_quality: 'fail' as const,
      recommend_reupload: true,
      reupload_reason: 'Use a brighter full-body photo.',
    };

    expect(getAvatarSourceQualityGate(analysis, 0)).toMatchObject({
      canContinue: false,
      blockedAttemptCount: 1,
      message: 'Use a brighter full-body photo.',
    });

    expect(getAvatarSourceQualityGate(analysis, 1)).toMatchObject({
      canContinue: false,
      blockedAttemptCount: 2,
    });
  });

  it('allows the third failed source photo with a warning', () => {
    const gate = getAvatarSourceQualityGate({
      image_quality: 'fail',
      recommend_reupload: true,
      reupload_reason: 'Face is not clear.',
    }, 2);

    expect(gate).toMatchObject({
      canContinue: true,
      blockedAttemptCount: 2,
      severity: 'fail-allowed',
    });
  });

  it('allows warn and pass analyses without incrementing block count', () => {
    expect(getAvatarSourceQualityGate({ image_quality: 'warn' }, 1)).toMatchObject({
      canContinue: true,
      blockedAttemptCount: 1,
      severity: 'warn',
    });

    expect(getAvatarSourceQualityGate({ image_quality: 'pass' }, 1)).toMatchObject({
      canContinue: true,
      blockedAttemptCount: 1,
      severity: 'pass',
    });
  });
});
