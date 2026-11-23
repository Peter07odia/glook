// Nightly: promote web products people opened into the catalog.
// For each product from shopping_product_details that is new or due a
// re-check, read the cheapest supported store's own page (verified price and
// full-size photos), tag department/category/colour with Gemini, and keep it
// only if it meets the catalog bar. Then publish every promoted item to
// discover-catalog/web-picks/index.json, which the app merges into its catalog.
// Auth: `x-web-catalog-secret` must equal WEB_CATALOG_INTERNAL_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2.49.8'
import { readFinderProduct } from '../_shared/finderProduct.ts'
import type { ShoppingProductDetails } from '../_shared/shoppingProductDetails.ts'
import { buildWebCatalogItem, parseWebCatalogTags, readableOffers, webCatalogTagPrompt, type StorePage, type WebCatalogTags } from '../_shared/webCatalog.ts'

const RECHECK_AFTER_MS = 7 * 24 * 60 * 60 * 1000
const MAX_STORES_TRIED = 2
const CONCURRENCY = 4
const INDEX_PATH = 'web-picks/index.json'
const CATALOG_BUCKET = 'discover-catalog'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function timingSafeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

async function tagWithGemini(page: StorePage, apiKey: string): Promise<WebCatalogTags | null> {
  const model = Deno.env.get('GEMINI_CATALOG_MODEL')?.trim() || 'gemini-2.5-flash'
  const thinking = /^gemini-2\.5-flash(?:-|$)/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } }
    : /^gemini-[3-9]/.test(model) ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: webCatalogTagPrompt(page) }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 200, ...thinking },
      }),
    })
    if (!res.ok) { console.error('Gemini tagging failed:', res.status); return null }
    const body = await res.json()
    const text = body.candidates?.[0]?.content?.parts?.find((part: { text?: string }) => typeof part.text === 'string')?.text ?? ''
    return parseWebCatalogTags(JSON.parse(text))
  } catch (err) {
    console.error('Gemini tagging error:', err instanceof Error ? err.message : String(err))
    return null
  } finally {
    clearTimeout(timer)
  }
}

type Outcome = { key: string; status: 'published' | 'skipped'; reason: string | null; item: Record<string, unknown> | null }

async function promote(key: string, details: ShoppingProductDetails, geminiKey: string, collectedAt: string): Promise<Outcome> {
  const skip = (reason: string): Outcome => ({ key, status: 'skipped', reason, item: null })
  const offers = readableOffers(details).slice(0, MAX_STORES_TRIED)
  if (!offers.length) return skip('no_supported_store')
  let page: StorePage | null = null
  for (const offer of offers) {
    const read = await readFinderProduct(offer.link)
    if (read.status === 'verified') { page = read.product; break }
  }
  if (!page) return skip('store_page_unavailable')
  const tags = await tagWithGemini(page, geminiKey)
  if (!tags) return skip('untagged')
  const built = buildWebCatalogItem({ key, details, page, tags, collectedAt })
  return built.ok ? { key, status: 'published', reason: null, item: built.item } : skip(built.reason)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405)
  const expected = Deno.env.get('WEB_CATALOG_INTERNAL_SECRET') ?? ''
  const candidate = req.headers.get('x-web-catalog-secret') ?? ''
  if (!expected || !candidate || !timingSafeEqual(candidate, expected)) return json({ success: false, error: 'Invalid scheduler secret' }, 401)

  const geminiKey = Deno.env.get('GEMINI_API_KEY') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!geminiKey || !serviceKey) return json({ success: false, error: 'Missing GEMINI_API_KEY or service role' }, 500)
  const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const body = await req.json().catch(() => ({}))
  const batchSize = Math.max(1, Math.min(Number(body?.batchSize) || 25, 60))

  // Which products are new or due a re-check.
  const [opened, checked] = await Promise.all([
    db.from('shopping_product_details').select('product_id, details').order('updated_at', { ascending: false }).limit(1000),
    db.from('web_catalog_items').select('key, checked_at'),
  ])
  if (opened.error || checked.error) return json({ success: false, error: opened.error?.message ?? checked.error?.message }, 500)
  const lastChecked = new Map((checked.data ?? []).map(row => [row.key as string, Date.parse(row.checked_at as string)]))
  const due = (opened.data ?? [])
    .filter(row => { const at = lastChecked.get(row.product_id as string); return at === undefined || Date.now() - at > RECHECK_AFTER_MS })
    .slice(0, batchSize)

  const collectedAt = new Date().toISOString()
  const outcomes: Outcome[] = []
  let next = 0
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, due.length) }, async () => {
    while (next < due.length) {
      const row = due[next++]
      try {
        outcomes.push(await promote(row.product_id as string, row.details as ShoppingProductDetails, geminiKey, collectedAt))
      } catch (err) {
        console.error('web catalog promote failed:', err instanceof Error ? err.message : String(err))
        outcomes.push({ key: row.product_id as string, status: 'skipped', reason: 'error', item: null })
      }
    }
  }))
  if (outcomes.length) {
    const write = await db.from('web_catalog_items').upsert(outcomes.map(o => ({ ...o, checked_at: collectedAt })), { onConflict: 'key' })
    if (write.error) return json({ success: false, error: write.error.message }, 500)
  }

  // Publish every promoted item; the app merges this file into its catalog.
  const published = await db.from('web_catalog_items').select('item').eq('status', 'published').order('checked_at', { ascending: false }).limit(5000)
  if (published.error) return json({ success: false, error: published.error.message }, 500)
  const items = (published.data ?? []).map(row => row.item)
  const file = new Blob([JSON.stringify({ version: 1, generatedAt: collectedAt, count: items.length, items })], { type: 'application/json' })
  const upload = await db.storage.from(CATALOG_BUCKET).upload(INDEX_PATH, file, { contentType: 'application/json', upsert: true, cacheControl: '300' })
  if (upload.error) return json({ success: false, error: upload.error.message }, 500)

  const reasons: Record<string, number> = {}
  for (const o of outcomes) if (o.reason) reasons[o.reason] = (reasons[o.reason] ?? 0) + 1
  const summary = { checked: outcomes.length, promoted: outcomes.filter(o => o.status === 'published').length, skipped: reasons, published: items.length }
  console.log('web catalog nightly:', JSON.stringify(summary))
  return json({ success: true, ...summary })
})
