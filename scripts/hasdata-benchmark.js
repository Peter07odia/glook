#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const DISCOVER_CATEGORIES = [
  { id: 'for-you', label: 'For You', seed: 'fashion products spring 2026' },
  { id: 'trending', label: "Trendin'", seed: 'trending fashion products spring 2026' },
  { id: 'tops', label: 'Tops', seed: 'stylish tops fashion products spring 2026' },
  { id: 'trousers', label: 'Trousers', seed: 'tailored trousers fashion products spring 2026' },
  { id: 'jeans', label: 'Jeans', seed: 'jeans fashion products 2026' },
  { id: 'hoodies', label: 'Hoodies', seed: 'hoodies fashion products 2026' },
  { id: 'jackets', label: 'Jackets', seed: 'jackets fashion products spring 2026' },
];

const PRODUCT_PROMPTS = [
  'cream oversized linen blazer women',
  'black satin midi skirt women',
  'beige wide leg tailored trousers women',
  'oversized dark wash denim jacket women',
  'plus size linen two piece set women',
  'floral midi wedding guest dress women',
  'navy unstructured blazer men',
  'black oversized bomber jacket unisex',
];

function buildBenchmarkRequests() {
  const discoverVariants = [
    { id: 'plain', apply: (seed) => seed },
    { id: 'store', apply: (seed) => `${seed} shop stores price` },
    { id: 'category', apply: (seed, category) => `${category.label} fashion products buy online US stores` },
  ];
  const productVariants = [
    { id: 'plain', apply: (seed) => seed },
    { id: 'constrained', apply: (seed) => `${seed} US store price` },
  ];

  const discover = DISCOVER_CATEGORIES.flatMap((category) =>
    discoverVariants.map((variant) => ({
      id: `discover-${category.id}-${variant.id}`,
      provider: 'hasdata',
      lane: 'discover',
      endpoint: 'shopping',
      category: category.id,
      promptVariant: variant.id,
      query: variant.apply(category.seed, category),
    }))
  );

  const product = PRODUCT_PROMPTS.flatMap((prompt, index) =>
    productVariants.map((variant) => ({
      id: `product-${index + 1}-${variant.id}`,
      provider: 'hasdata',
      lane: 'product',
      endpoint: 'shopping',
      promptVariant: variant.id,
      query: variant.apply(prompt),
    }))
  );

  return [...discover, ...product];
}

function endpointUrl(request) {
  const url = new URL(`https://api.hasdata.com/scrape/google/${request.endpoint}`);
  url.searchParams.set('q', request.query);
  url.searchParams.set('location', 'United States');
  url.searchParams.set('domain', 'google.com');
  url.searchParams.set('gl', 'us');
  url.searchParams.set('hl', 'en');
  url.searchParams.set('deviceType', 'desktop');
  return url.toString();
}

async function fetchJson(url, apiKey, timeoutMs = 30000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  try {
    const res = await fetch(url, {
      headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
      signal: controller.signal,
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { rawText: text.slice(0, 500) };
    }
    return { ok: res.ok, status: res.status, latencyMs: Date.now() - start, json };
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeBenchmarkItems(endpoint, json) {
  return (json.shoppingResults || []).slice(0, 10).map((item) => ({
    title: item.title || '',
    image: item.thumbnail || '',
    link: item.link || item.productLink || item.hasdataLink || '',
    source: item.source || '',
    merchant: item.source || '',
    price: item.price || '',
    extractedPrice: typeof item.extractedPrice === 'number' ? item.extractedPrice : null,
    delivery: item.delivery || '',
    productId: item.productId || '',
    immersiveProductPageToken: item.immersiveProductPageToken || '',
    hasdataLink: item.hasdataLink || '',
  }));
}

async function runBenchmark({ apiKey, maxRequests, includeImmersive = true }) {
  const requests = buildBenchmarkRequests();
  const selected = Number.isFinite(maxRequests) ? requests.slice(0, maxRequests) : requests;
  const results = [];

  for (const request of selected) {
    process.stdout.write(`Running ${request.id}: ${request.query}\n`);
    const response = await fetchJson(endpointUrl(request), apiKey);
    const items = response.ok ? normalizeBenchmarkItems(request.endpoint, response.json) : [];
    results.push({
      ...request,
      ok: response.ok,
      httpStatus: response.status,
      latencyMs: response.latencyMs,
      itemCount: items.length,
      items,
      error: response.ok ? undefined : response.json?.error || response.json?.message || response.json?.rawText,
    });
  }

  if (includeImmersive) {
    const immersiveSeeds = results
      .flatMap((result) => result.items || [])
      .filter((item) => item.hasdataLink)
      .slice(0, 5);
    for (const [index, item] of immersiveSeeds.entries()) {
      process.stdout.write(`Running immersive-${index + 1}: ${item.title}\n`);
      const response = await fetchJson(item.hasdataLink, apiKey);
      const productResults = response.json?.productResults || {};
      const stores = Array.isArray(productResults.stores) ? productResults.stores.slice(0, 5) : [];
      results.push({
        id: `immersive-${index + 1}`,
        provider: 'hasdata',
        lane: 'product-detail',
        endpoint: 'immersive-product',
        promptVariant: 'top-shopping-result',
        query: item.title,
        ok: response.ok,
        httpStatus: response.status,
        latencyMs: response.latencyMs,
        itemCount: stores.length,
        items: stores.map((store) => ({
          title: store.title || item.title || '',
          image: productResults.thumbnails?.[0] || item.image || '',
          link: store.link || '',
          source: store.name || '',
          merchant: store.name || '',
          price: store.price || '',
          extractedPrice: typeof store.extractedPrice === 'number' ? store.extractedPrice : null,
          delivery: store.shipping || '',
        })),
        error: response.ok ? undefined : response.json?.error || response.json?.message || response.json?.rawText,
      });
    }
  }

  return { requests: selected, results };
}

function renderBenchmarkReport({ generatedAt, requests, results }) {
  const summary = summarizeResults(results);
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>HasData Search Benchmark</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:24px;background:#faf8f5;color:#231b15}
    h1{margin:0 0 6px}.note{color:#6d625a;margin-top:0}.stats{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0 26px}
    .pill{background:#fff;border:1px solid #e6ddd2;border-radius:999px;padding:8px 12px;font-size:13px}
    .run{margin:28px 0}.run h2{font-size:18px;margin-bottom:8px}.meta{color:#6d625a;font-size:13px;margin:0 0 12px}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}
    .card{background:#fff;border:1px solid #e6ddd2;border-radius:16px;overflow:hidden;box-shadow:0 1px 8px rgba(0,0,0,.05)}
    img{width:100%;height:220px;object-fit:cover;background:#eee}.body{padding:11px}h3{font-size:13px;line-height:1.3;margin:0 0 7px}
    .small{font-size:12px;color:#6d625a;margin:0 0 6px}a{font-size:12px;color:#7b3f00}.error{color:#9b1c1c}
  </style>
</head>
<body>
  <h1>HasData Search Benchmark</h1>
  <p class="note">Generated ${escapeHtml(generatedAt)}. ${requests.length} planned endpoint requests. No API keys are included.</p>
  <div class="stats">
    <span class="pill">Runs: ${results.length}</span>
    <span class="pill">Successful: ${summary.successful}</span>
    <span class="pill">Items: ${summary.items}</span>
    <span class="pill">Median latency: ${summary.medianLatencyMs}ms</span>
  </div>
  ${results.map(renderResultSection).join('\\n')}
</body>
</html>`;
}

function renderResultSection(result) {
  const status = result.ok ? `${result.itemCount} items, ${result.latencyMs}ms` : `failed: ${escapeHtml(result.error || result.httpStatus || 'unknown')}`;
  return `<section class="run">
    <h2>${escapeHtml(result.id)} <span class="${result.ok ? '' : 'error'}">(${status})</span></h2>
    <p class="meta">${escapeHtml(result.endpoint)} · ${escapeHtml(result.promptVariant)} · ${escapeHtml(result.query)}</p>
    <div class="grid">${(result.items || []).map(renderCard).join('\\n')}</div>
  </section>`;
}

function renderCard(item) {
  const image = item.image ? `<img src="${escapeHtml(item.image)}" loading="lazy" />` : '';
  const facts = [item.price, item.merchant || item.source, item.delivery].filter(Boolean).join(' · ');
  return `<article class="card">
    ${image}
    <div class="body">
      <h3>${escapeHtml(item.title || 'Untitled')}</h3>
      <p class="small">${escapeHtml(facts)}</p>
      ${item.link ? `<a href="${escapeHtml(item.link)}" target="_blank" rel="noreferrer">Open result</a>` : ''}
    </div>
  </article>`;
}

function summarizeResults(results) {
  const latencies = results.filter((result) => result.ok).map((result) => result.latencyMs).sort((a, b) => a - b);
  const middle = Math.floor(latencies.length / 2);
  return {
    successful: results.filter((result) => result.ok).length,
    items: results.reduce((sum, result) => sum + (result.itemCount || 0), 0),
    medianLatencyMs: latencies.length ? latencies[middle] : 0,
  };
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

async function main() {
  dotenv.config({ path: '.env.local' });
  dotenv.config({ path: '.env', override: false });
  const apiKey = (process.env.HASDATA_API_KEY || '').trim();
  if (!apiKey) {
    console.error('Missing HASDATA_API_KEY in .env.local or .env');
    process.exit(1);
  }

  const maxArg = process.argv.find((arg) => arg.startsWith('--max-requests='));
  const maxRequests = maxArg ? Number(maxArg.split('=')[1]) : undefined;
  const includeImmersive = !process.argv.includes('--skip-immersive');
  const generatedAt = new Date().toISOString();
  const stamp = generatedAt.replace(/[:.]/g, '-');
  const outDir = path.join(process.cwd(), 'tmp', 'hasdata-benchmark', stamp);
  fs.mkdirSync(outDir, { recursive: true });

  const benchmark = await runBenchmark({ apiKey, maxRequests, includeImmersive });
  const payload = { generatedAt, ...benchmark };
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(payload, null, 2));
  fs.writeFileSync(path.join(outDir, 'report.html'), renderBenchmarkReport(payload));
  console.log(`Wrote ${path.join(outDir, 'summary.json')}`);
  console.log(`Wrote ${path.join(outDir, 'report.html')}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}

module.exports = {
  buildBenchmarkRequests,
  renderBenchmarkReport,
};
