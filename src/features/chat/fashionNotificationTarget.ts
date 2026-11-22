/** Where a fashion-news push notification should land: one story, or the editor Drafts tab. */
export type FashionTarget = { slug: string } | { drafts: true };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function fashionNotificationTarget(data: Record<string, unknown> | undefined | null): FashionTarget | null {
  if (!data) return null;
  if (typeof data.fashionArticleSlug === 'string' && SLUG.test(data.fashionArticleSlug)) {
    return { slug: data.fashionArticleSlug };
  }
  if (data.fashionDrafts === true || data.fashionDrafts === 'true') return { drafts: true };
  return null;
}

/** Search-route params that GeminiChatScreen turns into an open FashionEditorial. */
export function fashionNavigationParams(target: FashionTarget, nonce: number) {
  return 'slug' in target
    ? { fashionArticleSlug: target.slug, fashionArticleNonce: nonce }
    : { fashionDrafts: true as const, fashionArticleNonce: nonce };
}
