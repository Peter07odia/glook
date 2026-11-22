// Runs under both `deno test` and jest (no runtime-specific imports).
import { deleteExpiredAutoDrafts } from './deps.ts';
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
