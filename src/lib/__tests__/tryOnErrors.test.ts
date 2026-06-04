import { getTryOnErrorUX } from '../tryOnErrors';

describe('getTryOnErrorUX', () => {
  it('TRYON_LIMIT_EXCEEDED primary opens paywall, no retry exposed', () => {
    const ux = getTryOnErrorUX('TRYON_LIMIT_EXCEEDED', 402);
    expect(ux.primary.action.kind).toBe('open_paywall');
    expect(ux.secondary?.action.kind).toBe('dismiss');
    expect(ux.title).toContain('out of try-on credits');
  });

  it('INSUFFICIENT_CREDITS aliases to the same paywall UX', () => {
    const ux = getTryOnErrorUX('INSUFFICIENT_CREDITS', 402);
    expect(ux.primary.action.kind).toBe('open_paywall');
  });

  it('TRYON_HOURLY_RATE_LIMIT does NOT push paywall as primary', () => {
    const ux = getTryOnErrorUX('TRYON_HOURLY_RATE_LIMIT', 429);
    expect(ux.primary.action.kind).toBe('wait');
    expect(ux.secondary?.action.kind).toBe('open_paywall');
  });

  it('TRYON_DAILY_RATE_LIMIT routes to paywall', () => {
    const ux = getTryOnErrorUX('TRYON_DAILY_RATE_LIMIT', 429);
    expect(ux.primary.action.kind).toBe('open_paywall');
  });

  it('GEMINI_CONTENT_BLOCKED identifies the clothing item and avoids accusatory copy', () => {
    const ux = getTryOnErrorUX('GEMINI_CONTENT_BLOCKED', 422);
    expect(ux.primary.action.kind).toBe('dismiss');
    expect(ux.body.toLowerCase()).not.toContain('violat');
    expect(ux.title.toLowerCase()).toContain('clothing item');
    expect(ux.body.toLowerCase()).toContain('clothing item');
    expect(ux.body.toLowerCase()).not.toContain('photo of yourself');
  });

  it('IDENTITY_LOCK_MISMATCH defers to profile with no secondary', () => {
    const ux = getTryOnErrorUX('IDENTITY_LOCK_MISMATCH', 422);
    expect(ux.primary.action.kind).toBe('defer_to_profile');
    expect(ux.secondary).toBeUndefined();
  });

  it('FRAME_LOCK_MISMATCH defers to profile', () => {
    expect(getTryOnErrorUX('FRAME_LOCK_MISMATCH', 422).primary.action.kind).toBe(
      'defer_to_profile',
    );
  });

  it('EDGE_FUNCTION_TIMEOUT defers to profile, never retry', () => {
    const ux = getTryOnErrorUX('EDGE_FUNCTION_TIMEOUT', 504);
    expect(ux.primary.action.kind).toBe('defer_to_profile');
    expect(ux.secondary).toBeUndefined();
  });

  it('GEMINI_HIGH_DEMAND offers retry', () => {
    const ux = getTryOnErrorUX('GEMINI_HIGH_DEMAND', 503);
    expect(ux.primary.action.kind).toBe('retry');
  });

  it('GEMINI_QUOTA_EXCEEDED offers retry', () => {
    const ux = getTryOnErrorUX('GEMINI_QUOTA_EXCEEDED', 429);
    expect(ux.primary.action.kind).toBe('retry');
  });

  it('status 401 (no code) prompts to sign in again', () => {
    const ux = getTryOnErrorUX(undefined, 401);
    expect(ux.title.toLowerCase()).toContain('sign in');
    expect(ux.primary.action.kind).toBe('dismiss');
  });

  it('positive network-failure evidence shows connection error with retry', () => {
    const ux = getTryOnErrorUX(undefined, undefined, 'Network request failed');
    expect(ux.title.toLowerCase()).toContain('connection');
    expect(ux.primary.action.kind).toBe('retry');
  });

  it('empty message and no code/status also routes to connection error', () => {
    const ux = getTryOnErrorUX(undefined, undefined);
    expect(ux.title.toLowerCase()).toContain('connection');
  });

  it('no code/status but a non-network message is NOT misclassified as connection error', () => {
    // Regression: before this fix, "Generation stopped: IMAGE_SAFETY" with no
    // code/status would show "Connection problem", which is user-hostile.
    const ux = getTryOnErrorUX(undefined, undefined, 'Generation stopped: IMAGE_SAFETY');
    expect(ux.title.toLowerCase()).not.toContain('connection');
    expect(ux.title).toBe("Try-on couldn't finish");
    expect(ux.body).toContain('IMAGE_SAFETY');
  });

  it('unknown code with status falls back to retry and surfaces the message', () => {
    const ux = getTryOnErrorUX('SOMETHING_NEW', 500, 'kaboom');
    expect(ux.primary.action.kind).toBe('retry');
    expect(ux.body).toContain('kaboom');
  });

  it('unknown code without fallback message uses generic body', () => {
    const ux = getTryOnErrorUX('SOMETHING_NEW', 500);
    expect(ux.primary.action.kind).toBe('retry');
    expect(ux.body).toContain('unexpected');
  });

  it('GEMINI_CONTENT_BLOCKED (already-mapped code) does not blame the personal photo', () => {
    // Smoke-test that the code emitted by the service detector for messages like
    // "Generation stopped: IMAGE_SAFETY" still maps to the garment UX even
    // when status is 422 (the service-set status).
    const ux = getTryOnErrorUX('GEMINI_CONTENT_BLOCKED', 422);
    expect(ux.primary.action.kind).toBe('dismiss');
    expect(ux.body.toLowerCase()).toContain('clothing item');
  });

  it('WARDROBE_ITEM_BLOCKED refuses immediately without retry', () => {
    const ux = getTryOnErrorUX('WARDROBE_ITEM_BLOCKED', 422, 'Blocked Skirt cannot be tried on.');
    expect(ux.title).toBe("This clothing item can't be used");
    expect(ux.body).toContain('Blocked Skirt');
    expect(ux.primary.action.kind).toBe('dismiss');
    expect(ux.secondary).toBeUndefined();
  });
});
