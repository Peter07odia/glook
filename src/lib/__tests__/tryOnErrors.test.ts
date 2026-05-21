import { getTryOnErrorUX } from '../tryOnErrors';

describe('getTryOnErrorUX', () => {
  it('TRYON_LIMIT_EXCEEDED primary opens paywall', () => {
    const ux = getTryOnErrorUX('TRYON_LIMIT_EXCEEDED', 402);
    expect(ux.primary.action.kind).toBe('open_paywall');
    expect(ux.secondary?.action.kind).toBe('dismiss');
  });

  it('INSUFFICIENT_CREDITS maps to the same paywall path', () => {
    const ux = getTryOnErrorUX('INSUFFICIENT_CREDITS', 402);
    expect(ux.primary.action.kind).toBe('open_paywall');
  });

  it('TRYON_HOURLY_RATE_LIMIT keeps paywall as secondary, not primary', () => {
    const ux = getTryOnErrorUX('TRYON_HOURLY_RATE_LIMIT', 429);
    expect(ux.primary.action.kind).toBe('wait');
    expect(ux.secondary?.action.kind).toBe('open_paywall');
  });

  it('TRYON_DAILY_RATE_LIMIT routes to paywall primary', () => {
    const ux = getTryOnErrorUX('TRYON_DAILY_RATE_LIMIT', 429);
    expect(ux.primary.action.kind).toBe('open_paywall');
  });

  it('GEMINI_CONTENT_BLOCKED routes to change_photo', () => {
    const ux = getTryOnErrorUX('GEMINI_CONTENT_BLOCKED', 422);
    expect(ux.primary.action.kind).toBe('change_photo');
    expect(ux.secondary?.action.kind).toBe('dismiss');
  });

  it('IDENTITY_LOCK_MISMATCH defers to profile, no secondary', () => {
    const ux = getTryOnErrorUX('IDENTITY_LOCK_MISMATCH', 422);
    expect(ux.primary.action.kind).toBe('defer_to_profile');
    expect(ux.secondary).toBeUndefined();
  });

  it('FRAME_LOCK_MISMATCH defers to profile', () => {
    const ux = getTryOnErrorUX('FRAME_LOCK_MISMATCH', 422);
    expect(ux.primary.action.kind).toBe('defer_to_profile');
    expect(ux.secondary).toBeUndefined();
  });

  it('EDGE_FUNCTION_TIMEOUT defers to profile, never retry', () => {
    const ux = getTryOnErrorUX('EDGE_FUNCTION_TIMEOUT', 504);
    expect(ux.primary.action.kind).toBe('defer_to_profile');
    expect(ux.secondary).toBeUndefined();
  });

  it('GEMINI_HIGH_DEMAND maps to retry', () => {
    const ux = getTryOnErrorUX('GEMINI_HIGH_DEMAND', 503);
    expect(ux.primary.action.kind).toBe('retry');
  });

  it('GEMINI_QUOTA_EXCEEDED maps to retry', () => {
    const ux = getTryOnErrorUX('GEMINI_QUOTA_EXCEEDED', 429);
    expect(ux.primary.action.kind).toBe('retry');
  });

  it('401 with no recognized code asks user to sign in again', () => {
    const ux = getTryOnErrorUX(undefined, 401);
    expect(ux.title).toContain('sign in');
    expect(ux.primary.action.kind).toBe('dismiss');
    expect(ux.secondary).toBeUndefined();
  });

  it('no code AND no status maps to connection problem with retry', () => {
    const ux = getTryOnErrorUX(undefined, undefined);
    expect(ux.title).toBe('Connection problem');
    expect(ux.primary.action.kind).toBe('retry');
  });

  it('unknown code falls back to generic retry and uses fallback message body', () => {
    const ux = getTryOnErrorUX('NEW_UNHEARD_OF_CODE', 500, 'kaboom from server');
    expect(ux.primary.action.kind).toBe('retry');
    expect(ux.body).toContain('kaboom from server');
  });

  it('unknown code with no fallback message uses a safe generic body', () => {
    const ux = getTryOnErrorUX('NEW_UNHEARD_OF_CODE', 500);
    expect(ux.primary.action.kind).toBe('retry');
    expect(ux.body.length).toBeGreaterThan(0);
  });
});
