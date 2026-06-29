import {
  ANDROID_STORE_PRODUCT_IDS,
  buildStorePurchaseRequest,
  describeStoreProductForDiagnostics,
  getBillingPeriodFromStoreProductId,
  getStoreCatalogUnavailableMessageForPlatform,
  getStoreAddOnProductId,
  getStoreCatalogUnavailableMessage,
  getStoreProductIdForTier,
  getTierFromStoreProductId,
  isStoreCatalogUnavailableError,
  isConsumableStoreProductId,
} from '../storePurchaseModel';

describe('storePurchaseModel', () => {
  it('maps the Pro tier to Google Play subscription product IDs', () => {
    expect(getStoreProductIdForTier('android', 'pro', 'monthly')).toBe(
      ANDROID_STORE_PRODUCT_IDS.proMonthly,
    );
    expect(getStoreProductIdForTier('android', 'pro', 'yearly')).toBe(
      ANDROID_STORE_PRODUCT_IDS.proYearly,
    );
    expect(getStoreProductIdForTier('android', 'free', 'monthly')).toBeNull();
  });

  it('resolves tier and billing period from Google Play product IDs', () => {
    expect(getTierFromStoreProductId(ANDROID_STORE_PRODUCT_IDS.proMonthly)).toBe('pro');
    expect(getTierFromStoreProductId(ANDROID_STORE_PRODUCT_IDS.proYearly)).toBe('pro');
    expect(getBillingPeriodFromStoreProductId(ANDROID_STORE_PRODUCT_IDS.proMonthly)).toBe('monthly');
    expect(getBillingPeriodFromStoreProductId(ANDROID_STORE_PRODUCT_IDS.proYearly)).toBe('yearly');
  });

  it('identifies Android and iOS consumable add-on products', () => {
    expect(isConsumableStoreProductId(ANDROID_STORE_PRODUCT_IDS.tryOnPowerPack)).toBe(true);
    expect(isConsumableStoreProductId(ANDROID_STORE_PRODUCT_IDS.videoPack)).toBe(true);
    expect(isConsumableStoreProductId(ANDROID_STORE_PRODUCT_IDS.proMonthly)).toBe(false);
  });

  it('returns platform-specific add-on product IDs', () => {
    expect(getStoreAddOnProductId('android', 'tryOnPowerPack')).toBe('tryon_power_pack');
    expect(getStoreAddOnProductId('android', 'videoPack')).toBe('video_pack');
    expect(getStoreAddOnProductId('ios', 'tryOnPowerPack')).toBe('com.glook.tryonpack');
    expect(getStoreAddOnProductId('ios', 'videoPack')).toBe('com.glook.videopack');
  });

  it('builds Android subscription purchase requests with the required offer token', () => {
    const request = buildStorePurchaseRequest({
      platform: 'android',
      productId: ANDROID_STORE_PRODUCT_IDS.proMonthly,
      productType: 'subs',
      userId: 'user-123',
      product: {
        id: ANDROID_STORE_PRODUCT_IDS.proMonthly,
        subscriptionOfferDetailsAndroid: [
          {
            offerToken: 'offer-token-1',
            basePlanId: 'monthly',
            offerTags: [],
            pricingPhases: { pricingPhaseList: [] },
          },
        ],
      },
    });

    expect(request).toEqual({
      type: 'subs',
      request: {
        google: {
          skus: [ANDROID_STORE_PRODUCT_IDS.proMonthly],
          obfuscatedAccountId: 'user-123',
          subscriptionOffers: [
            {
              sku: ANDROID_STORE_PRODUCT_IDS.proMonthly,
              offerToken: 'offer-token-1',
            },
          ],
        },
      },
    });
  });

  it('throws before starting an Android subscription purchase without an offer token', () => {
    expect(() =>
      buildStorePurchaseRequest({
        platform: 'android',
        productId: ANDROID_STORE_PRODUCT_IDS.proYearly,
        productType: 'subs',
        userId: 'user-123',
        product: {
          id: ANDROID_STORE_PRODUCT_IDS.proYearly,
          subscriptionOfferDetailsAndroid: [],
        },
      }),
    ).toThrow('Google Play subscription offer token is required');
  });

  it('identifies Google Play catalog unavailability errors', () => {
    expect(isStoreCatalogUnavailableError({ code: 'item-unavailable' })).toBe(true);
    expect(isStoreCatalogUnavailableError({ code: 'E_ITEM_UNAVAILABLE' })).toBe(true);
    expect(isStoreCatalogUnavailableError(new Error('Requested product is not available for purchase'))).toBe(true);
    expect(isStoreCatalogUnavailableError(new Error(getStoreCatalogUnavailableMessage()))).toBe(true);
    expect(isStoreCatalogUnavailableError({ code: 'network-error' })).toBe(false);
  });

  it('returns a user-facing Google Play catalog unavailability message', () => {
    expect(getStoreCatalogUnavailableMessage()).toContain('Google Play');
    expect(getStoreCatalogUnavailableMessage()).toContain('tester account');
  });

  it('returns an App Store-specific catalog unavailability message for iOS', () => {
    const message = getStoreCatalogUnavailableMessageForPlatform('ios');

    expect(message).toContain('App Store');
    expect(message).toContain('product ID');
    expect(message).not.toContain('Google Play');
  });

  it('describes Android subscription products for diagnostics without exposing offer tokens', () => {
    const diagnostics = describeStoreProductForDiagnostics({
      id: ANDROID_STORE_PRODUCT_IDS.proMonthly,
      platform: 'android',
      type: 'subs',
      displayPrice: '$19.99',
      productStatusAndroid: 'ok',
      subscriptionOfferDetailsAndroid: [
        {
          offerToken: 'secret-token',
          basePlanId: 'monthly',
          offerId: 'default',
          offerTags: [],
          pricingPhases: { pricingPhaseList: [] },
        },
      ],
      subscriptionOffers: [
        {
          id: 'default',
          type: 'introductory',
          offerTokenAndroid: 'standardized-secret-token',
          basePlanIdAndroid: 'monthly',
          displayPrice: '$19.99',
          price: 19.99,
          pricingPhasesAndroid: { pricingPhaseList: [] },
        },
      ],
    });

    expect(diagnostics).toEqual({
      id: ANDROID_STORE_PRODUCT_IDS.proMonthly,
      platform: 'android',
      type: 'subs',
      displayPrice: '$19.99',
      productStatusAndroid: 'ok',
      subscriptionOfferDetailsAndroid: [
        {
          basePlanId: 'monthly',
          offerId: 'default',
          hasOfferToken: true,
        },
      ],
      subscriptionOffers: [
        {
          basePlanIdAndroid: 'monthly',
          id: 'default',
          hasOfferToken: true,
        },
      ],
    });
    expect(JSON.stringify(diagnostics)).not.toContain('secret-token');
  });
});
