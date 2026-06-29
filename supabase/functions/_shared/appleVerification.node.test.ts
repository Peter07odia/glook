import {
  decodeJwsPayload,
  isTransactionActive,
  evaluateAppleTransaction,
} from './appleVerification';

// Helper: build a fake JWS (header.payload.signature) with a base64url payload.
function fakeJws(payload: Record<string, unknown>): string {
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `eyJ0ZXN0IjoxfQ.${b64}.sig`;
}

describe('decodeJwsPayload', () => {
  it('decodes the middle segment of a JWS into its JSON payload', () => {
    const jws = fakeJws({ productId: 'com.glook.pro.monthly', expiresDate: 123 });
    expect(decodeJwsPayload(jws)).toEqual({
      productId: 'com.glook.pro.monthly',
      expiresDate: 123,
    });
  });
});

describe('isTransactionActive', () => {
  const now = 1_000_000;

  it('is active when expiresDate is in the future and not revoked', () => {
    expect(isTransactionActive({ expiresDate: now + 1000 }, now)).toBe(true);
  });

  it('is inactive when expiresDate is in the past', () => {
    expect(isTransactionActive({ expiresDate: now - 1000 }, now)).toBe(false);
  });

  it('is inactive when revoked, even if not expired', () => {
    expect(
      isTransactionActive({ expiresDate: now + 1000, revocationDate: now - 1 }, now),
    ).toBe(false);
  });

  it('treats a consumable (no expiresDate) as active when not revoked', () => {
    expect(isTransactionActive({}, now)).toBe(true);
  });
});

describe('evaluateAppleTransaction', () => {
  const now = 1_000_000;

  it('accepts when the decoded productId matches the claimed product and is active', () => {
    const jws = fakeJws({
      productId: 'com.glook.pro.monthly',
      originalTransactionId: 'OT1',
      expiresDate: now + 5000,
      type: 'Auto-Renewable Subscription',
    });
    expect(evaluateAppleTransaction(jws, 'com.glook.pro.monthly', now)).toEqual({
      valid: true,
      active: true,
      productId: 'com.glook.pro.monthly',
      originalTransactionId: 'OT1',
    });
  });

  it('rejects when the decoded productId does not match the claimed product', () => {
    const jws = fakeJws({
      productId: 'com.glook.pro.yearly',
      originalTransactionId: 'OT2',
      expiresDate: now + 5000,
    });
    const result = evaluateAppleTransaction(jws, 'com.glook.pro.monthly', now);
    expect(result.valid).toBe(false);
  });

  it('reports valid-but-inactive for an expired (matching) subscription', () => {
    const jws = fakeJws({
      productId: 'com.glook.pro.monthly',
      originalTransactionId: 'OT3',
      expiresDate: now - 1,
    });
    const result = evaluateAppleTransaction(jws, 'com.glook.pro.monthly', now);
    expect(result.valid).toBe(true);
    expect(result.active).toBe(false);
  });
});
