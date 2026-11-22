import { normalizeUrl, selectCandidates } from './candidates.ts';
import { buildDraft, parsePicks, withSuffix, type DraftRow, type Topic } from './draft.ts';
import { parseFeed, type FeedItem } from './rss.ts';

const DRAFT_TTL_MS = 5 * 24 * 60 * 60_000;
const MAX_PER_PUBLICATION = 2;

export type DrafterDeps = {
  now: () => Date;
  deleteExpiredDrafts: (before: string) => Promise<void>;
  loadFeeds: () => Promise<{ url: string; publisher: string }[]>;
  fetchText: (url: string) => Promise<string>;
  loadSeen: (urls: string[]) => Promise<Set<string>>;
  markSeen: (urls: string[]) => Promise<void>;
  pick: (candidates: FeedItem[]) => Promise<unknown>;
  write: (item: FeedItem, topic: Topic) => Promise<unknown>;
  slugTaken: (slug: string) => Promise<boolean>;
  insertDraft: (row: DraftRow) => Promise<void>;
  notifyEditors: (count: number) => Promise<void>;
  /** Photo the article page shares (og:image), for items whose feed had none. */
  findImage: (link: string) => Promise<string | null>;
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

  // A failed or malformed pick throws before anything is marked, so the items are retried next run.
  const rawPicks = await deps.pick(candidates);
  if (typeof rawPicks !== 'object' || rawPicks === null || !Array.isArray((rawPicks as { picks?: unknown }).picks)) {
    throw new Error('Invalid pick response');
  }
  const perPublication = new Map<string, number>();
  const picks = parsePicks(rawPicks, candidates.length).filter(({ index }) => {
    const publisher = candidates[index].publisher;
    const count = perPublication.get(publisher) ?? 0;
    perPublication.set(publisher, count + 1);
    return count < MAX_PER_PUBLICATION;
  });
  const pickedIndexes = new Set(picks.map(pick => pick.index));
  // Unpicked items are done with. Picked items are marked only once their draft is saved, so a
  // write that fails or a run that is cut off retries them next time.
  const unpicked = candidates.filter((_, index) => !pickedIndexes.has(index)).map(item => normalizeUrl(item.link));
  if (unpicked.length) await deps.markSeen(unpicked);

  // Writes run in parallel to stay well inside the edge function time limit.
  const [written, photos] = await Promise.all([
    Promise.allSettled(picks.map(({ index, topic }) => deps.write(candidates[index], topic))),
    Promise.allSettled(picks.map(({ index }) =>
      candidates[index].image ? Promise.resolve(candidates[index].image) : deps.findImage(candidates[index].link))),
  ]);

  const usedSlugs = new Set<string>();
  let drafted = 0;
  for (const [position, { index, topic }] of picks.entries()) {
    const photo = photos[position];
    const item = { ...candidates[index], image: photo.status === 'fulfilled' ? photo.value : null };
    try {
      const outcome = written[position];
      if (outcome.status === 'rejected') throw outcome.reason;
      const row = buildDraft(outcome.value, item, topic);
      if (!row) throw new Error('Story failed validation');
      row.slug = await uniqueSlug(row.slug, usedSlugs, deps.slugTaken);
      await deps.insertDraft(row);
      usedSlugs.add(row.slug);
      drafted += 1;
      await deps.markSeen([normalizeUrl(item.link)]);
    } catch (error) {
      console.warn('Draft skipped:', error instanceof Error ? error.message : 'unknown');
    }
  }

  if (drafted > 0) {
    try {
      await deps.notifyEditors(drafted);
    } catch (error) {
      console.warn('Editor notification failed:', error instanceof Error ? error.message : 'unknown');
    }
  }
  return { considered: candidates.length, drafted };
}

async function uniqueSlug(base: string, used: Set<string>, taken: (slug: string) => Promise<boolean>): Promise<string> {
  for (let n = 1; n <= 9; n += 1) {
    const slug = n === 1 ? base : withSuffix(base, n);
    if (!used.has(slug) && !(await taken(slug))) return slug;
  }
  throw new Error('No free slug');
}
