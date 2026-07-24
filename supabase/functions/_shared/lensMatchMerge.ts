// Merge logic for lens-image-search: SerpAPI Google Lens returns separate
// result sets per `type`. Visual matches (which include exact hits for the
// searched garment) lead; shopping-focused product matches follow. Kept
// Deno-free so jest can exercise the ordering/dedupe rules directly.

export type LensMatch = Record<string, unknown> & { link?: string };

export function mergeLensMatches(visualMatches: LensMatch[], productMatches: LensMatch[]): LensMatch[] {
  const merged: LensMatch[] = [];
  const seenLinks = new Set<string>();
  for (const match of [...visualMatches, ...productMatches]) {
    const link = typeof match.link === 'string' ? match.link : '';
    if (link) {
      if (seenLinks.has(link)) continue;
      seenLinks.add(link);
    }
    merged.push(match);
  }
  return merged;
}
