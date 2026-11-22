// Runs under both `deno test` and jest (no runtime-specific imports).
import { deleteExpiredAutoDrafts, ogImage, sendEditorPush } from './deps.ts';
import { assertEquals, test } from '../gemini-chat/testRuntime.ts';

test('expiry deletes only automatic drafts older than the cutoff', async () => {
  const calls: unknown[][] = [];
  const query = {
    delete: () => { calls.push(['delete']); return query; },
    is: (...args: unknown[]) => { calls.push(['is', ...args]); return query; },
    eq: (...args: unknown[]) => { calls.push(['eq', ...args]); return query; },
    lt: (...args: unknown[]) => { calls.push(['lt', ...args]); return Promise.resolve({ error: null }); },
  };
  const db = { from: (table: string) => { calls.push(['from', table]); return query; } };
  await deleteExpiredAutoDrafts(db, '2026-11-17T12:00:00.000Z');
  assertEquals(calls, [
    ['from', 'fashion_articles'], ['delete'], ['is', 'published_at', null], ['eq', 'origin', 'auto'],
    ['lt', 'created_at', '2026-11-17T12:00:00.000Z'],
  ]);
});

test('sendEditorPush sends the copy and reports per-ticket errors', async () => {
  let sent: unknown = null;
  const fetchFn = async (_url: string, init: { body: string }) => {
    sent = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ data: [
      { status: 'ok', id: '1' },
      { status: 'error', details: { error: 'DeviceNotRegistered' } },
    ] }) };
  };
  const errors = await sendEditorPush(fetchFn, ['ExponentPushToken[a]', 'ExponentPushToken[b]'], 3);
  assertEquals(sent, [
    { to: 'ExponentPushToken[a]', title: 'New fashion stories', body: '3 new fashion stories ready to review', data: { fashionDrafts: true } },
    { to: 'ExponentPushToken[b]', title: 'New fashion stories', body: '3 new fashion stories ready to review', data: { fashionDrafts: true } },
  ]);
  assertEquals(errors, ['DeviceNotRegistered']);
});

test('sendEditorPush uses singular copy for one story', async () => {
  let body = '';
  const fetchFn = async (_url: string, init: { body: string }) => {
    body = JSON.parse(init.body)[0].body;
    return { ok: true, status: 200, json: async () => ({ data: [{ status: 'ok' }] }) };
  };
  await sendEditorPush(fetchFn, ['t'], 1);
  assertEquals(body, '1 new fashion story ready to review');
});

test('sendEditorPush reports an HTTP failure', async () => {
  const fetchFn = async () => ({ ok: false, status: 503, json: async () => ({}) });
  assertEquals(await sendEditorPush(fetchFn, ['t'], 2), ['HTTP 503']);
});

test('ogImage reads og:image in either attribute order and decodes entities', () => {
  assertEquals(ogImage('<head><meta property="og:image" content="https://wwd.com/a.jpg?w=1&amp;h=2"></head>'), 'https://wwd.com/a.jpg?w=1&h=2');
  assertEquals(ogImage(`<meta content='https://hs.com/b.jpg' property='og:image' />`), 'https://hs.com/b.jpg');
});

test('ogImage falls back to twitter:image and rejects non-https', () => {
  assertEquals(ogImage('<meta name="twitter:image" content="https://x.com/t.jpg">'), 'https://x.com/t.jpg');
  assertEquals(ogImage('<meta property="og:image" content="http://x.com/a.jpg">'), null);
  assertEquals(ogImage('<html></html>'), null);
});

test('ogImage decodes numeric entities in the photo link', () => {
  assertEquals(ogImage('<meta property="og:image" content="https://wwd.com/a.png?w=1000&#038;h=563" />'), 'https://wwd.com/a.png?w=1000&h=563');
});

test('ogImage finds a photo deep inside a large head', () => {
  const html = `<html><head>${'<script>x</script>'.repeat(30_000)}<meta property="og:image" content="https://wwd.com/deep.jpg"></head><body></body></html>`;
  assertEquals(ogImage(html), 'https://wwd.com/deep.jpg');
});
