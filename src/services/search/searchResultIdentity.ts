interface SearchResultIdentity {
  id?: unknown;
  source?: unknown;
  productId?: unknown;
  url?: unknown;
  image?: unknown;
}

const stringValue = (value: unknown): string => typeof value === 'string' ? value : '';

/** Matches provider result ids so likes follow a product across feed sources. */
export function getFashionSearchResultId(item: SearchResultIdentity, query = '', index = 0): string {
  const url = stringValue(item.url);
  const image = stringValue(item.image);
  const seed = item.source === 'google_images'
    ? `${url}|${image}|${index}`
    : stringValue(item.productId) || url || `${query}_${index}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  return `serp_${Math.abs(hash)}`;
}

/** Shared-pool JSON and older caches can omit the client-generated id. */
export function ensureSearchResultIds<T extends SearchResultIdentity>(items: T[]): Array<T & { id: string }> {
  return items.map((item, index) => (
    typeof item.id === 'string' && item.id.trim()
      ? item as T & { id: string }
      : { ...item, id: getFashionSearchResultId(item, 'discover', index) }
  ));
}
