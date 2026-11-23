// Details behind a Google Shopping card: the stores selling it with their real
// product links, more photos and the description. One HasData immersive-product
// lookup per product, cached for every user; paid lookups are capped per user.
import { createClient } from 'npm:@supabase/supabase-js@2.49.8'
import { normalizeImmersiveProduct, tokenCacheKey, type ShoppingProductDetails } from '../_shared/shoppingProductDetails.ts'
import { parseHasDataKeys, shouldTryNextKey } from '../_shared/hasDataKeys.ts'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}
const CACHE_TTL_MS = 3 * 24 * 60 * 60 * 1000 // store prices move; refresh after 3 days
const LOOKUP_TIMEOUT_MS = 15_000
const DAILY_PAID_LOOKUPS = 60

type Status = 'ok' | 'expired' | 'unavailable' | 'limit'
const reply = (body: { status: Status; details?: ShoppingProductDetails; cacheHit?: boolean } | { error: string }, status = 200) =>
  new Response(JSON.stringify(body), { status, headers })

async function lookupWithKey(token: string, apiKey: string): Promise<{ status: number; data?: unknown }> {
  const url = new URL('https://api.hasdata.com/scrape/google/immersive-product')
  url.searchParams.set('pageToken', token)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS)
  try {
    const res = await fetch(url, { headers: { 'x-api-key': apiKey }, signal: controller.signal })
    return res.ok ? { status: res.status, data: await res.json() } : { status: res.status }
  } catch (err) {
    console.error('HasData immersive lookup error:', err instanceof Error ? err.message : String(err))
    return { status: 0 }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Try each HasData account in turn. A 422 means the token was refused; it is
 * free, and a token may belong to the account that ran the search, so the
 * other accounts get a try before the card is reported as expired.
 */
async function lookup(token: string, keys: string[]): Promise<{ status: 'ok'; data: unknown } | { status: 'expired' | 'unavailable' }> {
  let refused = false
  for (const [index, apiKey] of keys.entries()) {
    const res = await lookupWithKey(token, apiKey)
    if (res.data !== undefined) return { status: 'ok', data: res.data }
    if (res.status === 422) { refused = true; continue }
    console.error(`HasData immersive lookup failed with key ${index + 1}:`, res.status)
    if (!shouldTryNextKey(res.status)) break
  }
  return { status: refused ? 'expired' : 'unavailable' }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const auth = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return reply({ error: 'Sign in to see store details.' }, 401)

  let body: { token?: unknown }
  try {
    const text = await req.text()
    if (text.length > 10_000) return reply({ error: 'Request too large' }, 413)
    body = JSON.parse(text)
  } catch {
    return reply({ error: 'Send a JSON body.' }, 400)
  }
  const token = typeof body.token === 'string' ? body.token : ''
  // The cache key comes from inside the token, never from the client.
  const cacheKey = tokenCacheKey(token, atob)
  if (!cacheKey) return reply({ error: 'Send the product’s lookup token.' }, 400)
  const productId = cacheKey.split('~')[0]

  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const keys = parseHasDataKeys(Deno.env.get('HASDATA_API_KEYS'), Deno.env.get('HASDATA_API_KEY'))
  if (!serviceKey || keys.length === 0) {
    console.error('shopping-product-details is missing SUPABASE_SERVICE_ROLE_KEY or HASDATA_API_KEYS')
    return reply({ status: 'unavailable' })
  }
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  const cached = await db.from('shopping_product_details')
    .select('details').eq('product_id', cacheKey).gt('expires_at', new Date().toISOString()).maybeSingle()
  if (cached.error) console.warn('shopping_product_details read failed:', cached.error.message)
  if (cached.data?.details) return reply({ status: 'ok', details: cached.data.details as ShoppingProductDetails, cacheHit: true })

  const claim = await db.rpc('claim_shopping_detail_lookup', { p_user_id: user.id, p_daily_cap: DAILY_PAID_LOOKUPS })
  if (claim.error) {
    console.error('lookup cap check failed:', claim.error.message)
    return reply({ status: 'unavailable' })
  }
  if (claim.data !== true) return reply({ status: 'limit' })

  const result = await lookup(token, keys)
  if (result.status !== 'ok') return reply({ status: result.status })
  const details = normalizeImmersiveProduct(result.data, productId)
  if (!details) return reply({ status: 'unavailable' })

  const write = await db.from('shopping_product_details').upsert({
    product_id: cacheKey,
    provider: 'hasdata',
    details,
    expires_at: new Date(Date.now() + CACHE_TTL_MS).toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'product_id' })
  if (write.error) console.warn('shopping_product_details write failed:', write.error.message)

  return reply({ status: 'ok', details, cacheHit: false })
})
