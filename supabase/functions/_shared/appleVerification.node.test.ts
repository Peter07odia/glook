import {
  decodeJwsPayload,
  isTransactionActive,
  evaluateAppleTransaction,
  entitlementFromSubscriptionStatus,
  pickSubscriptionStatus,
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

describe('entitlementFromSubscriptionStatus (Apple is the source of truth)', () => {
  // Apple status codes: 1 active, 2 expired, 3 billing retry, 4 grace period, 5 revoked.
  it('active and grace period keep pro', () => {
    expect(entitlementFromSubscriptionStatus(1)).toBe('pro');
    expect(entitlementFromSubscriptionStatus(4)).toBe('pro');
  });
  it('expired and revoked mean free', () => {
    expect(entitlementFromSubscriptionStatus(2)).toBe('free');
    expect(entitlementFromSubscriptionStatus(5)).toBe('free');
  });
  it('billing retry and unknown statuses change nothing', () => {
    expect(entitlementFromSubscriptionStatus(3)).toBeNull();
    expect(entitlementFromSubscriptionStatus(undefined)).toBeNull();
    expect(entitlementFromSubscriptionStatus(99)).toBeNull();
  });
});

describe('pickSubscriptionStatus', () => {
  const statusResponse = (items: Array<{ otx: string; status: number; productId: string }>) => ({
    data: [{
      subscriptionGroupIdentifier: 'g1',
      lastTransactions: items.map(i => ({
        originalTransactionId: i.otx,
        status: i.status,
        signedTransactionInfo: fakeJws({ originalTransactionId: i.otx, productId: i.productId }),
      })),
    }],
  });

  it('reads the status and product of the asked original transaction from Apple\'s response', () => {
    const picked = pickSubscriptionStatus(
      statusResponse([{ otx: 'other', status: 1, productId: 'p.x' }, { otx: 'otx-1', status: 2, productId: 'com.glook.pro.yearly' }]),
      'otx-1',
    );
    expect(picked).toEqual({ status: 2, productId: 'com.glook.pro.yearly' });
  });

  it('returns null when Apple does not know the transaction', () => {
    expect(pickSubscriptionStatus({ data: [] }, 'otx-1')).toBeNull();
    expect(pickSubscriptionStatus(null, 'otx-1')).toBeNull();
  });
});
