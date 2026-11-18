import { canonicalProduct, type CatalogItem } from './catalogDiscovery';

export interface ForYouRefreshOrder {
  generation: number;
  known: ReadonlySet<string>;
  shown: ReadonlyMap<string, number>;
  previous: ReadonlySet<string>;
}

/** Reorder existing, filtered recommendations without changing product data. */
export function freshForYouItems(items: CatalogItem[], order: ForYouRefreshOrder): CatalogItem[] {
  if (items.length < 2) return items;
  // Rotating ties also changes the starting picks once a small pool is exhausted.
  // The baseline is already interleaved by brand by sortCatalog.
  const offset = order.generation % items.length;
  const rotated = [...items.slice(offset), ...items.slice(0, offset)];
  const tiers: CatalogItem[][] = [[], [], [], []];
  for (const item of rotated) {
    const key = canonicalProduct(item);
    const tier = !order.known.has(key) ? 0 : !order.shown.has(key) ? 1 : !order.previous.has(key) ? 2 : 3;
    tiers[tier].push(item);
  }
  // Previously shown items return oldest-first, with the current page last.
  for (const tier of tiers.slice(2)) {
    tier.sort((a, b) => (order.shown.get(canonicalProduct(a)) ?? 0) - (order.shown.get(canonicalProduct(b)) ?? 0));
  }
  return tiers.flat();
}

/**
 * Move the cards a user is looking at to the front, in their on-screen order,
 * keeping everything else in its existing order. One pass instead of a sort:
 * sorting the whole catalog here blocked taps (including tab switches).
 */
export function pinVisibleFirst(items: CatalogItem[], visibleKeys: string[]): CatalogItem[] {
  const ranks = new Map<string, number>();
  visibleKeys.forEach((key, i) => { if (!ranks.has(key)) ranks.set(key, i); });
  const pinned: CatalogItem[][] = visibleKeys.map(() => []);
  const rest: CatalogItem[] = [];
  for (const item of items) {
    const rank = ranks.get(canonicalProduct(item));
    if (rank === undefined) rest.push(item);
    else pinned[rank].push(item);
  }
  return [...pinned.flat(), ...rest];
}
