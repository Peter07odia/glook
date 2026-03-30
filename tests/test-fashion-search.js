/**
 * Quick test for the fashion-search Supabase Edge Function.
 *
 * Usage:
 *   node tests/test-fashion-search.js                     # uses default queries
 *   node tests/test-fashion-search.js "red summer dress"  # custom query
 *
 * Requires .env with EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.
 * Authenticates with demo user (same as other test scripts).
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('❌ Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY in .env');
  process.exit(1);
}

// Set TEST_EMAIL and TEST_PASSWORD in .env
const TEST_EMAIL = process.env.TEST_EMAIL;
const TEST_PASSWORD = process.env.TEST_PASSWORD;
if (!TEST_EMAIL || !TEST_PASSWORD) {
  console.error('❌ Missing TEST_EMAIL or TEST_PASSWORD in .env');
  process.exit(1);
}

// ── Run a single search ────────────────────────────────────
async function searchFashion(supabase, query, num = 20) {
  console.log(`\n🔍 Searching: "${query}" (num=${num})`);

  const start = Date.now();
  const { data, error } = await supabase.functions.invoke('fashion-search', {
    body: { query, num },
  });

  const elapsed = ((Date.now() - start) / 1000).toFixed(2);

  if (error) {
    console.error(`   ❌ Error: ${error.message || JSON.stringify(error)}`);
    return;
  }

  if (!data.success) {
    console.error(`   ❌ Error: ${data.error || JSON.stringify(data)}`);
    return;
  }

  console.log(`   ✅ ${data.totalResults} results in ${elapsed}s`);
  console.log(`   📊 Sources — Google Shopping: ${data.sources?.google_shopping ?? '?'}, Amazon: ${data.sources?.amazon ?? '?'}`);

  // Show debug errors from SerpAPI if any
  if (data.debug?.errors?.length) {
    console.log('   ⚠️  Provider errors:');
    data.debug.errors.forEach(e => console.log(`      - ${e}`));
  }

  // Data quality summary
  const results = data.results || [];
  const withPrice = results.filter(r => r.priceNumeric != null);
  const withBrand = results.filter(r => r.brand);
  const withRating = results.filter(r => r.rating != null);
  const withImage = results.filter(r => r.image);

  console.log(`   💰 Prices:  ${withPrice.length}/${results.length} have numeric price`);
  console.log(`   🏷️  Brands:  ${withBrand.length}/${results.length} have brand`);
  console.log(`   ⭐ Ratings: ${withRating.length}/${results.length} have rating`);
  console.log(`   🖼️  Images:  ${withImage.length}/${results.length} have image`);

  // Show first 3 results
  console.log('\n   Top results:');
  results.slice(0, 3).forEach((r, i) => {
    console.log(`   ${i + 1}. [${r.source}] ${r.title}`);
    console.log(`      ${r.price} — ${r.brand} @ ${r.merchant}`);
    if (r.rating) console.log(`      ⭐ ${r.rating} (${r.reviewCount || '?'} reviews)`);
  });
}

// ── Main ───────────────────────────────────────────────────
async function main() {
  console.log('🧪 Fashion Search Edge Function Test');
  console.log('═'.repeat(50));

  // Authenticate
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  console.log('🔐 Authenticating test user...');
  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
  });

  if (authError) {
    console.error('❌ Authentication failed:', authError.message);
    console.error('   Make sure the test user credentials in .env (TEST_EMAIL/TEST_PASSWORD) are valid');
    process.exit(1);
  }

  console.log('✅ Authenticated as:', authData.user.id);

  // Run searches
  const customQuery = process.argv[2];
  const queries = customQuery ? [customQuery] : ['Nike shoes', 'Zara dress'];

  for (const q of queries) {
    await searchFashion(supabase, q);
  }

  console.log('\n' + '═'.repeat(50));
  console.log('✅ Test complete');
}

main().catch(err => {
  console.error('❌ Fatal error:', err.message);
  process.exit(1);
});
