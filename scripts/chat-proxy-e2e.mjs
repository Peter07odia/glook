// scripts/chat-proxy-e2e.mjs
// E2E for the gemini-chat proxy: creates a throwaway user, exercises the
// non-streaming and streaming paths, checks the usage counter, cleans up.
// Requires .env with EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY. Run: node scripts/chat-proxy-e2e.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createClient } = require('@supabase/supabase-js');

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, 'm'))?.[1]?.trim();
const url = get('EXPO_PUBLIC_SUPABASE_URL');
const anon = get('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const service = get('SUPABASE_SERVICE_ROLE_KEY');

const admin = createClient(url, service, { auth: { persistSession: false } });
const email = `proxy-e2e-${Date.now()}@glook-test.internal`;
const password = `Tmp-${Math.random().toString(36).slice(2)}-9x!`;
const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (createErr) throw createErr;

let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
};

try {
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { data: signin, error: signinErr } = await client.auth.signInWithPassword({ email, password });
  if (signinErr) throw signinErr;
  const headers = {
    Authorization: `Bearer ${signin.session.access_token}`,
    apikey: anon,
    'Content-Type': 'application/json',
  };
  const contents = [
    { role: 'user', parts: [{ text: 'You are a stylist. Reply with exactly one short sentence.' }] },
    { role: 'user', parts: [{ text: 'Say hello.' }] },
  ];

  // 1. Non-streaming
  const plain = await fetch(`${url}/functions/v1/gemini-chat`, {
    method: 'POST', headers, body: JSON.stringify({ model: 'gemini-2.5-flash', contents }),
  });
  const plainBody = await plain.json();
  const plainText = plainBody?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  check('non-streaming 200 with text', plain.status === 200 && plainText.length > 0, plainText.slice(0, 60));

  // 2. Streaming: expect text/event-stream and >= 1 data frame yielding text
  const stream = await fetch(`${url}/functions/v1/gemini-chat`, {
    method: 'POST', headers,
    body: JSON.stringify({ model: 'gemini-2.5-flash', contents: [
      { role: 'user', parts: [{ text: 'Count from 1 to 80, one number per line.' }] },
    ], stream: true }),
  });
  check('stream content-type', (stream.headers.get('content-type') || '').includes('text/event-stream'));
  const raw = await stream.text();
  const frames = raw.split(/\r?\n\r?\n/).filter(f => f.includes('data:'));
  const streamedText = frames.map(f => {
    try { return JSON.parse(f.replace(/^data:\s*/, ''))?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || ''; }
    catch { return ''; }
  }).join('');
  check('stream has multiple frames', frames.length >= 2, `${frames.length} frames`);
  check('streamed text mentions 80', streamedText.includes('80'));

  // 3. Usage metered (2 calls => count 2)
  const { data: usage } = await admin.from('chat_usage_daily').select('message_count').eq('user_id', created.user.id).maybeSingle();
  check('usage counter incremented', Number(usage?.message_count) >= 2, `count=${usage?.message_count}`);

  // 4. Reverse image search returns shoppable matches with links
  const lens = await fetch(`${url}/functions/v1/lens-image-search`, {
    method: 'POST', headers,
    body: JSON.stringify({ imageUrl: 'https://i.imgur.com/HBrB8p0.jpeg', limit: 10 }),
  });
  const lensBody = await lens.json();
  const items = lensBody?.data?.items ?? [];
  check('lens returns items', lens.status === 200 && items.length >= 3, `${items.length} items`);
  check('lens items have url+image+title', items.length >= 3 && items.slice(0, 3).every(i => i.url && i.image && i.title));
} finally {
  await admin.auth.admin.deleteUser(created.user.id);
}
process.exit(failures ? 1 : 0);
