import { fashionNotificationTarget, fashionNavigationParams } from '../fashionNotificationTarget';

describe('fashionNotificationTarget', () => {
  it('opens a valid article slug', () => {
    expect(fashionNotificationTarget({ fashionArticleSlug: 'hm-studio-holiday-2026' })).toEqual({ slug: 'hm-studio-holiday-2026' });
  });

  it('rejects malformed slugs', () => {
    expect(fashionNotificationTarget({ fashionArticleSlug: '../etc' })).toBeNull();
    expect(fashionNotificationTarget({ fashionArticleSlug: 42 })).toBeNull();
  });

  it('opens the drafts tab for fashionDrafts true or "true" (platforms may stringify push data)', () => {
    expect(fashionNotificationTarget({ fashionDrafts: true })).toEqual({ drafts: true });
    expect(fashionNotificationTarget({ fashionDrafts: 'true' })).toEqual({ drafts: true });
    expect(fashionNotificationTarget({ fashionDrafts: 'false' })).toBeNull();
  });

  it('ignores unrelated notifications', () => {
    expect(fashionNotificationTarget({ priceWatchId: 'x' })).toBeNull();
    expect(fashionNotificationTarget(undefined)).toBeNull();
  });
});

describe('fashionNavigationParams', () => {
  it('maps targets to Search route params with the nonce', () => {
    expect(fashionNavigationParams({ slug: 'a' }, 7)).toEqual({ fashionArticleSlug: 'a', fashionArticleNonce: 7 });
    expect(fashionNavigationParams({ drafts: true }, 7)).toEqual({ fashionDrafts: true, fashionArticleNonce: 7 });
  });
});
