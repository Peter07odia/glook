import {
  GOOGLE_PLAY_PRODUCT_CATALOG,
  buildGooglePlayPurchaseUrl,
  getGooglePlayProduct,
  isGoogleSubscriptionActive,
} from './google-play-model';

describe('google-play-model', () => {
  it('builds the subscription verification URL expected by Android Publisher API', () => {
    expect(
      buildGooglePlayPurchaseUrl({
        packageName: 'com.glook.mobile',
        productId: GOOGLE_PLAY_PRODUCT_CATALOG.glook_pro_monthly.productId,
        purchaseToken: 'token 123',
      }),
    ).toBe(
      'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.glook.mobile/purchases/subscriptions/glook_pro_monthly/tokens/token%20123',
    );
  });

  it('builds the consumable product verification URL expected by Android Publisher API', () => {
    expect(
      buildGooglePlayPurchaseUrl({
        packageName: 'com.glook.mobile',
        productId: GOOGLE_PLAY_PRODUCT_CATALOG.tryon_power_pack.productId,
        purchaseToken: 'token 123',
      }),
    ).toBe(
      'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.glook.mobile/purchases/products/tryon_power_pack/tokens/token%20123',
    );
  });

  it('maps Google Play product IDs to entitlements and credits', () => {
    expect(getGooglePlayProduct('glook_pro_yearly')).toEqual({
      productId: 'glook_pro_yearly',
      kind: 'subscription',
      tier: 'pro',
      billingPeriod: 'yearly',
    });
    expect(getGooglePlayProduct('video_pack')).toEqual({
      productId: 'video_pack',
      kind: 'consumable',
      credits: { videos: 3 },
    });
  });

  it('treats only non-expired purchased subscriptions as active', () => {
    expect(
      isGoogleSubscriptionActive(
        {
          paymentState: 1,
          expiryTimeMillis: '4102444800000',
        },
        new Date('2026-06-01T00:00:00Z'),
      ),
    ).toBe(true);

    expect(
      isGoogleSubscriptionActive(
        {
          paymentState: 1,
          expiryTimeMillis: '1704067200000',
        },
        new Date('2026-06-01T00:00:00Z'),
      ),
    ).toBe(false);
  });
});
