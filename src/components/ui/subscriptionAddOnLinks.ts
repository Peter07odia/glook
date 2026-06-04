import { ADD_ON_PRODUCTS } from '../../constants/subscriptions';

export type SubscriptionAddOnKey = 'tryOnPowerPack' | 'videoPack';

export interface SubscriptionAddOnLink {
  key: SubscriptionAddOnKey;
  label: string;
}

export function buildSubscriptionAddOnLinks({
  powerPackPriceLabel,
  videoPackPriceLabel,
}: {
  powerPackPriceLabel: string;
  videoPackPriceLabel: string;
}): SubscriptionAddOnLink[] {
  return [
    {
      key: 'tryOnPowerPack',
      label: `Grab ${ADD_ON_PRODUCTS.tryOnPowerPack.tryOnCredits} try-ons for ${powerPackPriceLabel}`,
    },
    {
      key: 'videoPack',
      label: `Grab ${ADD_ON_PRODUCTS.videoPack.videoCredits} videos for ${videoPackPriceLabel}`,
    },
  ];
}
