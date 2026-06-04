import { buildSubscriptionAddOnLinks } from '../subscriptionAddOnLinks';

describe('subscription add-on links', () => {
  it('includes buy links for try-on and video packs', () => {
    expect(
      buildSubscriptionAddOnLinks({
        powerPackPriceLabel: '$8.99',
        videoPackPriceLabel: '$9.99',
      }),
    ).toEqual([
      {
        key: 'tryOnPowerPack',
        label: 'Grab 25 try-ons for $8.99',
      },
      {
        key: 'videoPack',
        label: 'Grab 3 videos for $9.99',
      },
    ]);
  });
});
