import { getVariationAccess } from '../tryOnEntitlements';

describe('getVariationAccess', () => {
  it('blocks free-tier scene, pose, and color variations before a network request', () => {
    expect(getVariationAccess({ subscriptionTier: 'free' })).toEqual({
      allowed: false,
      title: 'Glook Pro required',
      message: 'Upgrade to Glook Pro to change scene, pose, or color.',
    });
  });

  it('allows pro users to request variations', () => {
    expect(getVariationAccess({ subscriptionTier: 'pro' })).toEqual({
      allowed: true,
    });
  });

  it('blocks pro users after monthly variation credits are exhausted', () => {
    expect(
      getVariationAccess({
        subscriptionTier: 'pro',
        variationCreditsTotal: 30,
        variationCreditsUsed: 30,
      }),
    ).toEqual({
      allowed: false,
      title: 'No variation credits left',
      message: 'You have used all of your pose, scene, and color variations for this billing period.',
    });
  });

  it('allows migrated pro users when the current billing row has a zero variation allowance', () => {
    expect(
      getVariationAccess({
        subscriptionTier: 'pro',
        variationCreditsTotal: 0,
        variationCreditsUsed: 0,
      }),
    ).toEqual({
      allowed: true,
    });
  });
});
