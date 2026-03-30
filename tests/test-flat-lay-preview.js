#!/usr/bin/env node

/**
 * Smoke test for the flat-lay edge function in both modes:
 * 1. Preview mode without a fashionItemId
 * 2. Persistence mode with an existing fashionItemId (optional via env)
 */

require('dotenv').config();

const DEFAULT_IMAGE_URL = 'https://images.unsplash.com/photo-1551232864-3f0890e580d9?w=400&h=600&fit=crop';

async function invokeFlatLay(body) {
  const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/item-flat-lay-conversion`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const payload = await response.json();

  return {
    status: response.status,
    ok: response.ok,
    payload,
  };
}

async function runPreviewMode() {
  const startedAt = Date.now();
  const result = await invokeFlatLay({
    originalImageUrl: process.env.TEST_FLAT_LAY_IMAGE_URL || DEFAULT_IMAGE_URL,
  });

  console.log('\nPreview mode');
  console.log(JSON.stringify({
    elapsed_ms: Date.now() - startedAt,
    status: result.status,
    ok: result.ok,
    success: result.payload?.success,
    flatLayUrl: result.payload?.results?.flatLayUrl || null,
    timings: result.payload?.metadata?.timings || null,
    error: result.payload?.error || null,
  }, null, 2));
}

async function runPersistenceMode() {
  if (!process.env.TEST_FASHION_ITEM_ID || !process.env.TEST_FASHION_ITEM_IMAGE_URL) {
    console.log('\nPersistence mode skipped');
    console.log('Set TEST_FASHION_ITEM_ID and TEST_FASHION_ITEM_IMAGE_URL to verify DB persistence.');
    return;
  }

  const startedAt = Date.now();
  const result = await invokeFlatLay({
    fashionItemId: process.env.TEST_FASHION_ITEM_ID,
    originalImageUrl: process.env.TEST_FASHION_ITEM_IMAGE_URL,
  });

  console.log('\nPersistence mode');
  console.log(JSON.stringify({
    elapsed_ms: Date.now() - startedAt,
    status: result.status,
    ok: result.ok,
    success: result.payload?.success,
    flatLayUrl: result.payload?.results?.flatLayUrl || null,
    timings: result.payload?.metadata?.timings || null,
    error: result.payload?.error || null,
  }, null, 2));
}

async function main() {
  if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY');
  }

  await runPreviewMode();
  await runPersistenceMode();
}

main().catch(error => {
  console.error('\nFlat-lay preview smoke test failed');
  console.error(error);
  process.exit(1);
});
