import {
  consumeTryOnCredit,
  consumeVariationCredit,
  consumeVideoCredit,
  resolveCreditTotalForTier,
} from './subscription';

describe('resolveCreditTotalForTier', () => {
  it('heals migrated Pro variation rows that still have a zero total', () => {
    expect(resolveCreditTotalForTier('pro', 'variation', 0, 0)).toBe(30);
  });

  it('keeps existing paid totals when they are already higher than the default', () => {
    expect(resolveCreditTotalForTier('pro', 'tryon', 60, 6)).toBe(60);
  });

  it('does not grant free users variation credits', () => {
    expect(resolveCreditTotalForTier('free', 'variation', 0, 0)).toBe(0);
  });

  it.each([
    ['try-on', consumeTryOnCredit],
    ['variation', consumeVariationCredit],
    ['video', consumeVideoCredit],
  ])('does not consume a %s credit for an internal test account', async (_field, consume) => {
    const client = {
      from: jest.fn((table: string) => ({
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => ({
          data: table === 'internal_test_entitlements'
            ? { unlimited_generation: true }
            : { subscription_tier: 'pro' },
          error: null,
        }),
      })),
    };

    const result = await consume(client as any, 'test-user');

    expect(result.remainingCredits).toBe(999_999);
    expect(result.usageBalanceId).toBeUndefined();
    expect(client.from).toHaveBeenCalledTimes(2);
  });
});
