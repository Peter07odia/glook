import { mergeLensMatches, type LensMatch } from './lensMatchMerge.ts';

export type LensSearchType = 'exact_matches' | 'visual_matches';
export type LensProviderResult = { status: 'ok' | 'unavailable'; matches: LensMatch[] };
export function parseLensResponse(payload: Record<string, unknown>, type: LensSearchType): LensMatch[] | null {
  if (payload.error) {
    return /no (?:search )?results|has(?:n['’]t| not) returned any results|no matches/i.test(String(payload.error)) ? [] : null;
  }
  const matches = payload[type];
  return Array.isArray(matches) ? matches.filter(value => value && typeof value === 'object')
    .map(value => ({ ...value, finderMatchType: type === 'exact_matches' ? 'exact_image' : 'visual' })) : [];
}

/** Exact-image sources lead; a visual hit merely offering an exact-search link is not itself exact. */
export function combineLensResults(exact: LensMatch[], visual: LensMatch[]): LensMatch[] {
  return mergeLensMatches(exact, visual);
}

export async function fetchLensMatches(keys: string[], imageUrl: string, type: LensSearchType, fetcher: typeof fetch = fetch): Promise<LensProviderResult> {
  const deadline = Date.now() + 24_000;
  for (const apiKey of keys) {
    const remaining = deadline - Date.now(); if (remaining <= 0) break;
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google_lens'); url.searchParams.set('url', imageUrl);
    url.searchParams.set('type', type); url.searchParams.set('api_key', apiKey);
    try {
      const response = await fetcher(url.toString(), { signal: AbortSignal.timeout(Math.min(10_000, remaining)) });
      if (!response.ok) { await response.body?.cancel(); continue; }
      const matches = parseLensResponse(await response.json(), type);
      if (matches !== null) return { status: 'ok', matches };
    } catch { /* Try the next configured account without logging credentials or the request URL. */ }
  }
  return { status: 'unavailable', matches: [] };
}
