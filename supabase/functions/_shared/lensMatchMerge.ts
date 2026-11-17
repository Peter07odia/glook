// Merge two Lens result sets in preference order. The current caller places
// exact-image sources first, followed by visual alternatives. Kept Deno-free
// so ordering/dedupe rules can be exercised directly.

export type LensMatch = Record<string, unknown> & { link?: string };

export function mergeLensMatches(visualMatches: LensMatch[], productMatches: LensMatch[]): LensMatch[] {
  const merged: LensMatch[] = [];
  const seenLinks = new Set<string>();
  for (const match of [...visualMatches, ...productMatches]) {
    const link = typeof match.link === 'string' ? match.link : '';
    if (link) {
      if (seenLinks.has(link)) {
        // Shopping results can supply money missing from the leading visual hit.
        const existing = merged.find(item => item.link === link)!;
        for (const field of ['price', 'rating', 'reviews', 'in_stock']) {
          if (existing[field] == null && match[field] != null) existing[field] = match[field];
        }
        continue;
      }
      seenLinks.add(link);
    }
    merged.push({ ...match });
  }
  return merged;
}
