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

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });

  return { promise, resolve, reject };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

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
    jest.resetModules();
    jest.clearAllMocks();
    mockInitConnection.mockResolvedValue(true);
    mockEndConnection.mockResolvedValue(true);
    mockFetchProducts.mockResolvedValue([]);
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

  it('shares a pending IAP initialization across simultaneous product fetches', async () => {
    const init = deferred<boolean>();
    mockInitConnection.mockReturnValueOnce(init.promise);

    const {
      fetchAddOnProducts,
      fetchSubscriptionProducts,
    } = require('../appleIAPService');

    const subscriptionProducts = fetchSubscriptionProducts();
    const addOnProducts = fetchAddOnProducts();

    await flushMicrotasks();

    expect(mockInitConnection).toHaveBeenCalledTimes(1);

    init.resolve(true);
    await Promise.all([subscriptionProducts, addOnProducts]);

    expect(mockFetchProducts).toHaveBeenCalledTimes(2);
  });

  it('waits for cleanup to finish before fetching products again', async () => {
    const cleanup = deferred<boolean>();
    mockEndConnection.mockReturnValueOnce(cleanup.promise);

    const {
      cleanupIAP,
      fetchAddOnProducts,
      initializeIAP,
    } = require('../appleIAPService');

    await initializeIAP();
    expect(mockInitConnection).toHaveBeenCalledTimes(1);

    const cleanupPromise = cleanupIAP();
    await flushMicrotasks();
    expect(mockEndConnection).toHaveBeenCalledTimes(1);

    const addOnProducts = fetchAddOnProducts();
    await flushMicrotasks();

    expect(mockFetchProducts).not.toHaveBeenCalled();

    cleanup.resolve(true);
    await cleanupPromise;
    await addOnProducts;

    expect(mockInitConnection).toHaveBeenCalledTimes(2);
    expect(mockFetchProducts).toHaveBeenCalledTimes(1);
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
