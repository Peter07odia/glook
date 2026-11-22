import type { FeedItem } from './rss.ts';

const WINDOW_MS = 4 * 24 * 60 * 60_000;
const MAX_CANDIDATES = 60;
const MAX_WRITER_INPUT = 1500;
const TRACKING_PARAM = /^(utm_.*|fbclid|gclid|mbid|mc_cid|mc_eid)$/i;

/** The link without tracking params or fragment; safe to store and open. */
export function cleanUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (TRACKING_PARAM.test(key)) parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return url.trim();
  }
}

/** Canonical key for an article link, used for seen-tracking and dedupe (not for display). */
export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(cleanUrl(url));
    const host = parsed.host.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    // Sorted by hand: some URL polyfills (React Native, used under jest) make sort() a no-op.
    const query = parsed.search.replace(/^\?/, '').split('&').filter(Boolean).sort().join('&');
    return `${parsed.protocol}//${host}${path}${query ? `?${query}` : ''}`;
  } catch {
    return url.trim();
  }
}

/** Recent, unseen, de-duplicated items, newest first. */
export function selectCandidates(items: FeedItem[], seen: Set<string>, now: Date): FeedItem[] {
  const cutoff = now.getTime() - WINDOW_MS;
  const unique = new Map<string, FeedItem>();
  for (const item of items) {
    if (!item.publishedAt) continue;
    const time = Date.parse(item.publishedAt);
    if (Number.isNaN(time) || time < cutoff || time > now.getTime() + 60 * 60_000) continue;
    const key = normalizeUrl(item.link);
    if (seen.has(key) || unique.has(key)) continue;
    unique.set(key, item);
  }
  return [...unique.values()]
    .sort((a, b) => Date.parse(b.publishedAt!) - Date.parse(a.publishedAt!))
    .slice(0, MAX_CANDIDATES);
}

/** Plain-text source material for the writer: title plus stripped body, max 1,500 chars. */
export function writerInput(item: FeedItem): string {
  const text = item.description
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/</g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${item.title}\n\n${text}`.slice(0, MAX_WRITER_INPUT).trim();
}
