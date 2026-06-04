import { resolveCreditTotalForTier } from './subscription';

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
});
