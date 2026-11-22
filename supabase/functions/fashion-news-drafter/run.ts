import { normalizeUrl, selectCandidates } from './candidates.ts';
import { buildDraft, parsePicks, withSuffix, type DraftRow, type Topic } from './draft.ts';
import { parseFeed, type FeedItem } from './rss.ts';

const DRAFT_TTL_MS = 5 * 24 * 60 * 60_000;

export type DrafterDeps = {
  now: () => Date;
  deleteExpiredDrafts: (before: string) => Promise<void>;
  loadFeeds: () => Promise<{ url: string; publisher: string }[]>;
  fetchText: (url: string) => Promise<string>;
  loadSeen: (urls: string[]) => Promise<Set<string>>;
  markSeen: (urls: string[]) => Promise<void>;
  unmarkSeen: (urls: string[]) => Promise<void>;
  pick: (candidates: FeedItem[]) => Promise<unknown>;
  write: (item: FeedItem, topic: Topic) => Promise<unknown>;
  slugTaken: (slug: string) => Promise<boolean>;
  insertDraft: (row: DraftRow) => Promise<void>;
  notifyEditors: (count: number) => Promise<void>;
};

export async function runDrafter(deps: DrafterDeps): Promise<{ considered: number; drafted: number }> {
  const now = deps.now();
  await deps.deleteExpiredDrafts(new Date(now.getTime() - DRAFT_TTL_MS).toISOString());

  const feeds = await deps.loadFeeds();
  const perFeed = await Promise.all(feeds.map(async feed => {
    try {
      return parseFeed(await deps.fetchText(feed.url), feed.publisher);
    } catch (error) {
      console.warn('Feed skipped:', feed.publisher, error instanceof Error ? error.message : 'unknown');
      return [];
    }
  }));
  const items = perFeed.flat();
  const seen = await deps.loadSeen([...new Set(items.map(item => normalizeUrl(item.link)))]);
  const candidates = selectCandidates(items, seen, now);
  if (!candidates.length) return { considered: 0, drafted: 0 };

  // A failed pick throws before anything is marked, so the same items are retried next run.
  const picks = parsePicks(await deps.pick(candidates), candidates.length);
  await deps.markSeen(candidates.map(item => normalizeUrl(item.link)));

  const usedSlugs = new Set<string>();
  let drafted = 0;
  for (const { index, topic } of picks) {
    const item = candidates[index];
    try {
      const row = buildDraft(await deps.write(item, topic), item, topic);
      if (!row) throw new Error('Story failed validation');
      row.slug = await uniqueSlug(row.slug, usedSlugs, deps.slugTaken);
      await deps.insertDraft(row);
      usedSlugs.add(row.slug);
      drafted += 1;
    } catch (error) {
      console.warn('Draft skipped:', error instanceof Error ? error.message : 'unknown');
      await deps.unmarkSeen([normalizeUrl(item.link)]);
    }
  }

  if (drafted > 0) await deps.notifyEditors(drafted);
  return { considered: candidates.length, drafted };
}

async function uniqueSlug(base: string, used: Set<string>, taken: (slug: string) => Promise<boolean>): Promise<string> {
  for (let n = 1; n <= 9; n += 1) {
    const slug = n === 1 ? base : withSuffix(base, n);
    if (!used.has(slug) && !(await taken(slug))) return slug;
  }
  throw new Error('No free slug');
}
