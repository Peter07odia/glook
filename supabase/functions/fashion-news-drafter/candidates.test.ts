// Runs under both `deno test` and jest (no runtime-specific imports).
import { normalizeUrl, selectCandidates, writerInput } from './candidates.ts';
import type { FeedItem } from './rss.ts';
import { assertEquals, test } from '../gemini-chat/testRuntime.ts';

const now = new Date('2026-11-22T12:00:00Z');
const item = (link: string, publishedAt: string | null, title = 'T'): FeedItem =>
  ({ title, link, description: 'd', publishedAt, publisher: 'Vogue' });

test('normalizeUrl drops tracking params, hash, trailing slash and host case', () => {
  assertEquals(
    normalizeUrl('https://WWW.Vogue.com/a/?utm_source=rss&id=7&fbclid=x&mbid=y#top'),
    'https://vogue.com/a?id=7',
  );
});

test('selectCandidates drops items older than 4 days and undated items', () => {
  const picked = selectCandidates([
    item('https://x.com/new', '2026-11-21T12:00:00.000Z'),
    item('https://x.com/edge', '2026-11-18T12:00:01.000Z'),
    item('https://x.com/old', '2026-11-18T11:59:59.000Z'),
    item('https://x.com/undated', null),
  ], new Set(), now);
  assertEquals(picked.map(c => c.link), ['https://x.com/new', 'https://x.com/edge']);
});

test('selectCandidates drops seen links including utm variants', () => {
  const picked = selectCandidates(
    [item('https://www.vogue.com/a/?utm_source=rss#top', '2026-11-21T12:00:00.000Z')],
    new Set([normalizeUrl('https://www.vogue.com/a')]),
    now,
  );
  assertEquals(picked, []);
});

test('selectCandidates dedupes the same link across feeds and sorts newest first', () => {
  const picked = selectCandidates([
    item('https://x.com/a', '2026-11-20T12:00:00.000Z', 'first copy'),
    item('https://x.com/b', '2026-11-21T12:00:00.000Z'),
    item('https://x.com/a?utm_medium=social', '2026-11-20T12:00:00.000Z', 'second copy'),
  ], new Set(), now);
  assertEquals(picked.map(c => c.title), ['T', 'first copy']);
});

test('selectCandidates caps at 60', () => {
  const many = Array.from({ length: 75 }, (_, i) => item(`https://x.com/${i}`, '2026-11-21T12:00:00.000Z'));
  assertEquals(selectCandidates(many, new Set(), now).length, 60);
});

test('writerInput strips tags and trims to 1500 characters', () => {
  const long: FeedItem = {
    ...item('https://x.com/l', '2026-11-21T12:00:00.000Z', 'Headline'),
    description: `<p>Hello <b>world</b></p>\n\n${'word '.repeat(600)}`,
  };
  const text = writerInput(long);
  assertEquals(text.startsWith('Headline\n\nHello world word'), true);
  assertEquals(text.length <= 1500, true);
  assertEquals(text.includes('<'), false);
});

test('normalizeUrl folds www and sorts query params', () => {
  assertEquals(normalizeUrl('https://www.vogue.com/a?b=2&a=1'), normalizeUrl('https://vogue.com/a?a=1&b=2'));
});
