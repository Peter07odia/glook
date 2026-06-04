import { ANDROID_STORE_PRODUCT_IDS } from '../storePurchaseModel';

const mockInitConnection = jest.fn();
const mockEndConnection = jest.fn();
const mockFetchProducts = jest.fn();
const mockRequestPurchase = jest.fn();
const mockFinishTransaction = jest.fn();
const mockGetAvailablePurchases = jest.fn();
const mockGetActiveSubscriptions = jest.fn();
const mockDeepLinkToSubscriptions = jest.fn();
const mockPurchaseUpdatedListener = jest.fn(() => ({ remove: jest.fn() }));
const mockPurchaseErrorListener = jest.fn(() => ({ remove: jest.fn() }));
const mockInvoke = jest.fn();

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: { NitroModules: {} },
  TurboModuleRegistry: { get: jest.fn(() => ({})) },
  Linking: { openURL: jest.fn() },
}));

jest.mock('react-native-iap', () => ({
  initConnection: mockInitConnection,
  endConnection: mockEndConnection,
  fetchProducts: mockFetchProducts,
  requestPurchase: mockRequestPurchase,
  finishTransaction: mockFinishTransaction,
  getAvailablePurchases: mockGetAvailablePurchases,
  getActiveSubscriptions: mockGetActiveSubscriptions,
  deepLinkToSubscriptions: mockDeepLinkToSubscriptions,
  purchaseUpdatedListener: mockPurchaseUpdatedListener,
  purchaseErrorListener: mockPurchaseErrorListener,
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: mockInvoke,
    },
  },
}));

describe('appleIAPService Android Play Billing path', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInitConnection.mockResolvedValue(true);
    mockRequestPurchase.mockResolvedValue(null);
    mockInvoke.mockResolvedValue({
      data: {
        success: true,
        tier: 'pro',
        message: 'Glook Pro activated',
      },
      error: null,
    });
  });

  it('starts an Android subscription purchase with a Google Play offer token', async () => {
    mockFetchProducts.mockResolvedValueOnce([
      {
        id: ANDROID_STORE_PRODUCT_IDS.proMonthly,
        platform: 'android',
        type: 'subs',
        displayPrice: '$19.99',
        subscriptionOfferDetailsAndroid: [
          {
            offerToken: 'google-offer-token',
            basePlanId: 'monthly',
            offerTags: [],
            pricingPhases: { pricingPhaseList: [] },
          },
        ],
      },
    ]);

    const { purchaseSubscription } = require('../appleIAPService');

    await purchaseSubscription(ANDROID_STORE_PRODUCT_IDS.proMonthly, 'user-123');

    expect(mockFetchProducts).toHaveBeenCalledWith({
      skus: [ANDROID_STORE_PRODUCT_IDS.proMonthly],
      type: 'subs',
    });
    expect(mockRequestPurchase).toHaveBeenCalledWith({
      type: 'subs',
      request: {
        google: {
          skus: [ANDROID_STORE_PRODUCT_IDS.proMonthly],
          obfuscatedAccountId: 'user-123',
          subscriptionOffers: [
            {
              sku: ANDROID_STORE_PRODUCT_IDS.proMonthly,
              offerToken: 'google-offer-token',
            },
          ],
        },
      },
    });
  });

  it('routes Android purchase validation to the Google Play validator', async () => {
    const { validateAndActivateSubscription } = require('../appleIAPService');

    await validateAndActivateSubscription(
      {
        id: 'order-123',
        transactionId: 'order-123',
        productId: ANDROID_STORE_PRODUCT_IDS.proYearly,
        purchaseToken: 'purchase-token-123',
        transactionDate: 1780000000000,
        platform: 'android',
        store: 'play-store',
      },
      'user-123',
    );

    expect(mockInvoke).toHaveBeenCalledWith('validate-google-play-purchase', {
      body: JSON.stringify({
        productId: ANDROID_STORE_PRODUCT_IDS.proYearly,
        transactionId: 'order-123',
        purchaseToken: 'purchase-token-123',
        transactionDate: 1780000000000,
        packageName: 'com.glook.mobile',
        platform: 'android',
      }),
      headers: { 'Content-Type': 'application/json' },
    });
  });
});
