// Twice-weekly job (pg_cron, Mon/Thu): turns fashion-press RSS items into draft stories for
// editors to publish or discard in the app. Auth: x-fashion-drafter-secret header (deploy with
// verify_jwt off; there is no user session in a cron call).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { pickStories, writeStory } from './gemini.ts';
import { runDrafter } from './run.ts';

const EXPO_SEND = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 50;

const chunks = <T>(values: T[]) =>
  Array.from({ length: Math.ceil(values.length / CHUNK) }, (_, i) => values.slice(i * CHUNK, (i + 1) * CHUNK));

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const secret = Deno.env.get('FASHION_DRAFTER_SECRET');
  if (!secret || request.headers.get('x-fashion-drafter-secret') !== secret) {
    return new Response(null, { status: 401 });
  }
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) return Response.json({ error: 'Not configured' }, { status: 503 });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const check = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };

  try {
    const result = await runDrafter({
      now: () => new Date(),
      deleteExpiredDrafts: async before => check(
        await db.from('fashion_articles').delete().is('published_at', null).lt('created_at', before)),
      loadFeeds: async () => {
        const { data, error } = await db.from('fashion_news_feeds').select('url, publisher').eq('enabled', true);
        if (error) throw new Error(error.message);
        return data ?? [];
      },
      fetchText: async url => {
        const response = await fetch(url, {
          headers: { 'user-agent': 'Mozilla/5.0 (compatible; GlookNews/1.0)', accept: 'application/rss+xml, application/xml, text/xml' },
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.text();
      },
      loadSeen: async urls => {
        const seen = new Set<string>();
        for (const part of chunks(urls)) {
          const { data, error } = await db.from('fashion_news_seen_items').select('url').in('url', part);
          if (error) throw new Error(error.message);
          for (const row of data ?? []) seen.add(row.url);
        }
        return seen;
      },
      markSeen: async urls => {
        for (const part of chunks(urls)) {
          check(await db.from('fashion_news_seen_items')
            .upsert(part.map(url => ({ url })), { onConflict: 'url', ignoreDuplicates: true }));
        }
      },
      unmarkSeen: async urls => check(await db.from('fashion_news_seen_items').delete().in('url', urls)),
      pick: candidates => pickStories(apiKey, candidates),
      write: (item, topic) => writeStory(apiKey, item, topic),
      slugTaken: async slug => {
        const { data, error } = await db.from('fashion_articles').select('slug').eq('slug', slug).maybeSingle();
        if (error) throw new Error(error.message);
        return Boolean(data);
      },
      insertDraft: async row => check(await db.from('fashion_articles').insert(row)),
      notifyEditors: async count => {
        const { data: editors, error } = await db.from('fashion_editors').select('user_id');
        if (error || !editors?.length) return;
        const { data: devices } = await db.from('user_push_tokens').select('expo_push_token')
          .in('user_id', editors.map(editor => editor.user_id)).eq('enabled', true);
        if (!devices?.length) return;
        const body = count === 1 ? '1 new fashion story ready to review' : `${count} new fashion stories ready to review`;
        const response = await fetch(EXPO_SEND, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          signal: AbortSignal.timeout(12_000),
          body: JSON.stringify(devices.map(device => ({
            to: device.expo_push_token, title: 'New fashion stories', body, data: { fashionDrafts: true },
          }))),
        });
        if (!response.ok) console.warn('Editor push failed:', response.status);
      },
    });
    return Response.json(result);
  } catch (error) {
    console.error('Fashion news drafter failed:', error instanceof Error ? error.message : 'unknown');
    return Response.json({ error: 'Fashion news drafter failed' }, { status: 502 });
  }
});
