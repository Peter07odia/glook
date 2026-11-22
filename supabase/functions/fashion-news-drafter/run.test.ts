// Runs under both `deno test` and jest (no runtime-specific imports).
import { runDrafter, type DrafterDeps } from './run.ts';
import type { DraftRow } from './draft.ts';
import { assertEquals, test } from '../gemini-chat/testRuntime.ts';

const NOW = new Date('2026-11-22T12:00:00Z');
const rss = (...links: string[]) => `<rss><channel>${links.map(link =>
  `<item><title>Story ${link}</title><link>${link}</link><description>About ${link}</description>` +
  '<pubDate>Sat, 21 Nov 2026 10:00:00 GMT</pubDate></item>').join('')}</channel></rss>`;

const story = (title: string) => ({
  title, summary: 'One line.', body: ['First.', 'Second.'], styling_note: 'a look', slug: title.toLowerCase().replace(/\s+/g, '-'),
});

function fakeDeps(overrides: Partial<DrafterDeps> = {}) {
  const calls: string[] = [];
  const inserted: DraftRow[] = [];
  const marked: string[] = [];
  const notified: number[] = [];
  const deps: DrafterDeps = {
    now: () => NOW,
    deleteExpiredDrafts: async before => { calls.push(`expire:${before}`); },
    loadFeeds: async () => { calls.push('feeds'); return [
      { url: 'https://feed.one/rss', publisher: 'One' },
      { url: 'https://feed.two/rss', publisher: 'Two' },
    ]; },
    fetchText: async url => url === 'https://feed.one/rss' ? rss('https://one.com/a', 'https://one.com/b') : rss('https://two.com/c'),
    loadSeen: async () => new Set(),
    markSeen: async urls => { marked.push(...urls); },
    pick: async () => ({ picks: [{ index: 0, topic: 'designer-drops' }, { index: 1, topic: 'street-style' }] }),
    write: async item => story(`Fresh ${item.link.slice(-1)}`),
    slugTaken: async () => false,
    insertDraft: async row => { inserted.push(row); },
    notifyEditors: async count => { notified.push(count); },
    findImage: async () => null,
    ...overrides,
  };
  return { deps, calls, inserted, marked, notified };
}

test('deletes drafts older than 5 days before reading feeds', async () => {
  const { deps, calls } = fakeDeps();
  await runDrafter(deps);
  assertEquals(calls.slice(0, 2), ['expire:2026-11-17T12:00:00.000Z', 'feeds']);
});

test('drafts picks, marks every candidate seen and notifies with the count', async () => {
  const { deps, inserted, marked, notified } = fakeDeps();
  const result = await runDrafter(deps);
  assertEquals(result, { considered: 3, drafted: 2 });
  assertEquals(inserted.map(row => row.slug), ['fresh-a', 'fresh-b']);
  assertEquals(marked.sort(), ['https://one.com/a', 'https://one.com/b', 'https://two.com/c']);
  assertEquals(notified, [2]);
});

test('skips a failing feed and still drafts from the others', async () => {
  const { deps, inserted } = fakeDeps({
    fetchText: async url => {
      if (url === 'https://feed.one/rss') throw new Error('403');
      return rss('https://two.com/c');
    },
    pick: async () => ({ picks: [{ index: 0, topic: 'street-style' }] }),
  });
  const result = await runDrafter(deps);
  assertEquals(result, { considered: 1, drafted: 1 });
  assertEquals(inserted[0].sources[0].url, 'https://two.com/c');
});

test('pick failure marks nothing seen and rejects', async () => {
  const { deps, marked, notified } = fakeDeps({ pick: async () => { throw new Error('Gemini HTTP 500'); } });
  let error = '';
  await runDrafter(deps).catch(caught => { error = String(caught); });
  assertEquals(error.includes('Gemini HTTP 500'), true);
  assertEquals(marked, []);
  assertEquals(notified, []);
});

test('a failed write leaves only that link unmarked and keeps going', async () => {
  const { deps, inserted, marked, notified } = fakeDeps({
    write: async item => {
      if (item.link === 'https://one.com/a') throw new Error('timeout');
      return story('Fresh b');
    },
  });
  const result = await runDrafter(deps);
  assertEquals(result.drafted, 1);
  assertEquals(inserted.map(row => row.slug), ['fresh-b']);
  assertEquals(marked.includes('https://one.com/a'), false);
  assertEquals(marked.sort(), ['https://one.com/b', 'https://two.com/c']);
  assertEquals(notified, [1]);
});

test('an invalid story is not inserted and its link stays unmarked', async () => {
  const { deps, inserted, marked } = fakeDeps({
    pick: async () => ({ picks: [{ index: 0, topic: 'street-style' }] }),
    write: async () => ({ title: '', body: [] }),
  });
  await runDrafter(deps);
  assertEquals(inserted, []);
  assertEquals(marked.includes('https://one.com/a'), false);
});

test('picked links are marked only after their draft is inserted', async () => {
  const order: string[] = [];
  const { deps } = fakeDeps({
    pick: async () => ({ picks: [{ index: 0, topic: 'street-style' }] }),
    insertDraft: async row => { order.push(`insert:${row.sources[0].url}`); },
    markSeen: async urls => { order.push(`mark:${urls.join(',')}`); },
  });
  await runDrafter(deps);
  assertEquals(order, ['mark:https://one.com/b,https://two.com/c', 'insert:https://one.com/a', 'mark:https://one.com/a']);
});

test('writes run in parallel', async () => {
  let running = 0;
  let peak = 0;
  const { deps } = fakeDeps({
    write: async item => {
      running += 1; peak = Math.max(peak, running);
      await new Promise(resolve => setTimeout(resolve, 5));
      running -= 1;
      return story(`Fresh ${item.link.slice(-1)}`);
    },
  });
  await runDrafter(deps);
  assertEquals(peak, 2);
});

test('a malformed pick response fails the run and marks nothing', async () => {
  const { deps, marked } = fakeDeps({ pick: async () => ({ picks: 'x' }) });
  let failed = false;
  await runDrafter(deps).catch(() => { failed = true; });
  assertEquals(failed, true);
  assertEquals(marked, []);
});

test('an empty pick list marks every candidate seen without drafting', async () => {
  const { deps, marked, inserted } = fakeDeps({ pick: async () => ({ picks: [] }) });
  assertEquals(await runDrafter(deps), { considered: 3, drafted: 0 });
  assertEquals(marked.length, 3);
  assertEquals(inserted, []);
});

test('a failed editor notification does not fail the run', async () => {
  const { deps } = fakeDeps({ notifyEditors: async () => { throw new Error('Expo timeout'); } });
  assertEquals(await runDrafter(deps), { considered: 3, drafted: 2 });
});

test('invalid pick JSON drafts nothing and does not notify', async () => {
  const { deps, inserted, notified } = fakeDeps({ pick: async () => ({ picks: [{ index: 99, topic: 'nope' }] }) });
  const result = await runDrafter(deps);
  assertEquals(result, { considered: 3, drafted: 0 });
  assertEquals(inserted, []);
  assertEquals(notified, []);
});

test('no candidates skips the model entirely', async () => {
  let picked = false;
  const { deps } = fakeDeps({ loadSeen: async urls => new Set(urls), pick: async () => { picked = true; return {}; } });
  assertEquals(await runDrafter(deps), { considered: 0, drafted: 0 });
  assertEquals(picked, false);
});

test('slug collision gets a -2 suffix', async () => {
  const { deps, inserted } = fakeDeps({
    pick: async () => ({ picks: [{ index: 0, topic: 'street-style' }] }),
    slugTaken: async slug => slug === 'fresh-a',
  });
  await runDrafter(deps);
  assertEquals(inserted[0].slug, 'fresh-a-2');
});

test('the same story written twice in one run gets distinct slugs', async () => {
  const { deps, inserted } = fakeDeps({ write: async () => story('Same headline') });
  await runDrafter(deps);
  assertEquals(inserted.map(row => row.slug), ['same-headline', 'same-headline-2']);
});

test('drafts at most 2 stories from the same publication', async () => {
  const { deps, inserted } = fakeDeps({
    loadFeeds: async () => [{ url: 'https://feed.one/rss', publisher: 'One' }],
    fetchText: async () => rss('https://one.com/a', 'https://one.com/b', 'https://one.com/c'),
    pick: async () => ({ picks: [0, 1, 2].map(index => ({ index, topic: 'street-style' })) }),
    write: async item => story(`Fresh ${item.link.slice(-1)}`),
  });
  await runDrafter(deps);
  assertEquals(inserted.length, 2);
});

test('looks up a page photo only for picks whose feed had none', async () => {
  const looked: string[] = [];
  const { deps, inserted } = fakeDeps({
    fetchText: async url => url === 'https://feed.one/rss'
      ? rss('https://one.com/a', 'https://one.com/b').replace('<link>https://one.com/a</link>',
        '<link>https://one.com/a</link><media:content url="https://cdn.one.com/a.jpg"/>')
      : rss('https://two.com/c'),
    findImage: async link => { looked.push(link); return 'https://cdn.one.com/page.jpg'; },
  });
  await runDrafter(deps);
  const photos = Object.fromEntries(inserted.map(row => [row.sources[0].url, (row.sources[0] as { image?: { url: string } }).image?.url]));
  assertEquals(looked, ['https://one.com/b']);
  assertEquals(photos, { 'https://one.com/a': 'https://cdn.one.com/a.jpg', 'https://one.com/b': 'https://cdn.one.com/page.jpg' });
});

test('a failed photo lookup still drafts the story without a photo', async () => {
  const { deps, inserted } = fakeDeps({ findImage: async () => { throw new Error('timeout'); } });
  await runDrafter(deps);
  assertEquals(inserted.length, 2);
  assertEquals('image' in inserted[0].sources[0], false);
});
