export type GooglePlayProduct =
  | {
      productId: 'glook_pro_monthly' | 'glook_pro_yearly';
      kind: 'subscription';
      tier: 'pro';
      billingPeriod: 'monthly' | 'yearly';
    }
  | {
      productId: 'tryon_power_pack' | 'video_pack';
      kind: 'consumable';
      credits: { tryOns?: number; videos?: number };
    };

export interface GoogleSubscriptionPurchase {
  paymentState?: number;
  expiryTimeMillis?: string;
  orderId?: string;
  acknowledgementState?: number;
  autoRenewing?: boolean;
}

export interface GoogleProductPurchase {
  purchaseState?: number;
  consumptionState?: number;
  orderId?: string;
  acknowledgementState?: number;
}

export const GOOGLE_PLAY_PRODUCT_CATALOG = {
  glook_pro_monthly: {
    productId: 'glook_pro_monthly',
    kind: 'subscription',
    tier: 'pro',
    billingPeriod: 'monthly',
  },
  glook_pro_yearly: {
    productId: 'glook_pro_yearly',
    kind: 'subscription',
    tier: 'pro',
    billingPeriod: 'yearly',
  },
  tryon_power_pack: {
    productId: 'tryon_power_pack',
    kind: 'consumable',
    credits: { tryOns: 25 },
  },
  video_pack: {
    productId: 'video_pack',
    kind: 'consumable',
    credits: { videos: 3 },
  },
} as const satisfies Record<string, GooglePlayProduct>;

export function getGooglePlayProduct(productId: string): GooglePlayProduct | null {
  return GOOGLE_PLAY_PRODUCT_CATALOG[
    productId as keyof typeof GOOGLE_PLAY_PRODUCT_CATALOG
  ] ?? null;
}

export function buildGooglePlayPurchaseUrl({
  packageName,
  productId,
  purchaseToken,
}: {
  packageName: string;
  productId: string;
  purchaseToken: string;
}): string {
  const product = getGooglePlayProduct(productId);
  if (!product) {
    throw new Error(`Unknown Google Play product: ${productId}`);
  }

  const encodedPackage = encodeURIComponent(packageName);
  const encodedProduct = encodeURIComponent(productId);
  const encodedToken = encodeURIComponent(purchaseToken);
  const purchaseType = product.kind === 'subscription' ? 'subscriptions' : 'products';

  return `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodedPackage}/purchases/${purchaseType}/${encodedProduct}/tokens/${encodedToken}`;
}

export function isGoogleSubscriptionActive(
  purchase: GoogleSubscriptionPurchase,
  now = new Date(),
): boolean {
  const expiryMs = Number(purchase.expiryTimeMillis ?? 0);
  const isPurchased = purchase.paymentState === 1 || purchase.paymentState === 2;

  return isPurchased && Number.isFinite(expiryMs) && expiryMs > now.getTime();
}

export function isGoogleProductPurchased(purchase: GoogleProductPurchase): boolean {
  return purchase.purchaseState === 0;
}
