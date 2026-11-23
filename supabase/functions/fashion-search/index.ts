import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.49.8'
import {
  buildFashionSearchCacheKey,
  buildDiscoverPoolKey,
  deduplicateResults,
  normalizeHasDataShopping,
  normalizeSerpAmazon,
  normalizeSerpGoogleShopping,
  parseSerpApiKeys,
  resolveSearchEndpoint,
  scoreSearchResults,
  allowsBroadCacheFallback,
  type FashionSearchProvider,
  type FashionSearchSurface,
  type UnifiedSearchItem,
} from './searchModel.ts'
import { copyHasDataImages, type ImageCopyDeps } from './hasDataImages.ts'
import { parseHasDataKeys } from '../_shared/hasDataKeys.ts'

const ALLOWED_ORIGINS = [
  'https://colorsoflife.app',
  'https://www.colorsoflife.app',
  'https://glook.store',
  'https://www.glook.store',
  'colorsoflife://',
  'exp://192.168',
  'http://localhost:8081',
]

const DEFAULT_MARKET = 'us'

function getCorsHeaders(origin: string | null): Record<string, string> {
  const isAllowed =
    !!origin &&
    ALLOWED_ORIGINS.some((allowed) => {
      if (allowed === 'exp://192.168') return origin.startsWith('exp://192.168')
      return origin === allowed || origin.startsWith(allowed)
    })

  return {
    'Access-Control-Allow-Origin': isAllowed && origin ? origin : 'https://colorsoflife.app',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Credentials': 'true',
    Vary: 'Origin',
  }
}

interface SearchRequest {
  query: string
  num?: number
  surface?: FashionSearchSurface
  market?: string
  cacheMode?: 'default' | 'refresh'
  matchContext?: {
    category?: string
    gender?: 'men' | 'women' | null
    occasion?: string
    formality?: string
  }
  discoverPool?: {
    category?: string
    segmentKey?: string
    segmentType?: 'gender' | 'profile'
    genderSegment?: string
    profileSignature?: string
    ttlDays?: number
  }
}

interface ProviderSearchResult {
  provider: FashionSearchProvider
  results: UnifiedSearchItem[]
  sources: Record<string, number>
  debug?: Record<string, unknown>
  /** Which HasData key ran the search; its pictures download only with that key. Never sent to the app. */
  hasDataKey?: string
}

const hasDataKeys = () => parseHasDataKeys(Deno.env.get('HASDATA_API_KEYS'), Deno.env.get('HASDATA_API_KEY'))

function resolveProvider(): FashionSearchProvider {
  const configured = (Deno.env.get('FASHION_SEARCH_PROVIDER') || Deno.env.get('SEARCH_PROVIDER') || 'serpapi')
    .trim()
    .toLowerCase()
  return configured === 'hasdata' ? 'hasdata' : 'serpapi'
}

function shouldFallbackToSerpAPI(): boolean {
  return ['true', '1', 'yes'].includes(
    (Deno.env.get('FASHION_SEARCH_ENABLE_SERPAPI_FALLBACK') || Deno.env.get('SERPAPI_FALLBACK_ENABLED') || '')
      .trim()
      .toLowerCase(),
  )
}

function shouldIncludeAmazon(): boolean {
  return ['true', '1', 'yes'].includes((Deno.env.get('SERPAPI_INCLUDE_AMAZON') || '').trim().toLowerCase())
}

function getCacheTtlMs(surface: FashionSearchSurface): number {
  switch (surface) {
    case 'discover':
      return 7 * 24 * 60 * 60 * 1000
    case 'trending':
      return 24 * 60 * 60 * 1000
    case 'planner-match':
      return 6 * 60 * 60 * 1000
    case 'similar':
      return 12 * 60 * 60 * 1000
    case 'search':
    default:
      return 24 * 60 * 60 * 1000
  }
}

function getMinimumUsefulResults(surface: FashionSearchSurface, requestedCount: number): number {
  if (surface !== 'discover') return 1
  if (requestedCount <= 4) return 1
  return Math.min(6, Math.ceil(requestedCount / 2))
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12000,
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    const body = await res.json()
    if (!res.ok || body?.error) {
      console.error('Upstream API error:', res.status, JSON.stringify(body))
      return null
    }
    return body
  } catch (err) {
    console.error('Upstream fetch failed:', err instanceof Error ? err.message : String(err))
    return null
  } finally {
    clearTimeout(timeout)
  }
}

const SEARCH_IMAGE_BUCKET = 'search-images'
const IMAGE_DOWNLOAD_TIMEOUT_MS = 8000

/** Server-side download and public re-upload for HasData's key-protected thumbnails. */
function hasDataImageDeps(serviceClient: Pick<SupabaseClient, 'storage'>, apiKey: string): ImageCopyDeps {
  return {
    async download(url) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), IMAGE_DOWNLOAD_TIMEOUT_MS)
      try {
        const res = await fetch(url, { headers: { 'x-api-key': apiKey }, signal: controller.signal })
        if (!res.ok) return null
        return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get('content-type') || '' }
      } catch {
        return null
      } finally {
        clearTimeout(timeout)
      }
    },
    async upload(path, bytes, contentType) {
      const { error } = await serviceClient.storage
        .from(SEARCH_IMAGE_BUCKET)
        .upload(path, bytes, { contentType, upsert: true, cacheControl: '31536000' })
      if (error) {
        console.warn('search image upload failed:', error.message)
        return null
      }
      return serviceClient.storage.from(SEARCH_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl
    },
  }
}

function buildHasDataUrl(endpoint: 'shopping', query: string, market: string): string {
  const url = new URL(`https://api.hasdata.com/scrape/google/${endpoint}`)
  url.searchParams.set('q', query)
  url.searchParams.set('location', market === 'us' ? 'United States' : market)
  url.searchParams.set('domain', 'google.com')
  url.searchParams.set('gl', market)
  url.searchParams.set('hl', 'en')
  url.searchParams.set('deviceType', 'desktop')
  return url.toString()
}

async function searchHasData(
  query: string,
  num: number,
  surface: FashionSearchSurface,
  market: string,
): Promise<ProviderSearchResult> {
  const keys = hasDataKeys()
  if (keys.length === 0) throw new Error('HASDATA_API_KEYS not configured')

  const endpoint = resolveSearchEndpoint(surface)
  // An account that is out of credits or busy fails; the next account takes over.
  for (const [index, apiKey] of keys.entries()) {
    const data = await fetchJsonWithTimeout(
      buildHasDataUrl(endpoint, query, market),
      { headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' } },
    )
    if (!data) {
      if (index < keys.length - 1) console.warn(`HasData key ${index + 1} failed; trying key ${index + 2}`)
      continue
    }
    const results = normalizeHasDataShopping(data, { query, limit: num })
    return {
      provider: 'hasdata',
      results: deduplicateResults(results),
      sources: { [`hasdata_${endpoint}`]: results.length, hasdata_key_index: index + 1 },
      hasDataKey: apiKey,
    }
  }
  throw new Error(`HasData ${endpoint} request failed for all ${keys.length} keys`)
}

async function searchSerpAPI(
  query: string,
  num: number,
  surface: FashionSearchSurface,
  market: string,
): Promise<ProviderSearchResult> {
  const apiKeys = parseSerpApiKeys(
    Deno.env.get('SERP_API_KEYS'),
    Deno.env.get('SERP_API_KEY'),
    Deno.env.get('SERPAPI_KEY'),
  )
  if (apiKeys.length === 0) throw new Error('SERP_API_KEY not configured')

  const guided = surface === 'guided-shopping'
  // Leave time for Supabase auth and caching within the app's 30-second deadline.
  const deadline = performance.now() + 24000
  for (const [index, apiKey] of apiKeys.entries()) {
    const remaining = deadline - performance.now()
    if (guided && remaining <= 0) break
    const googleUrl = new URL('https://serpapi.com/search.json')
    googleUrl.searchParams.set('engine', 'google_shopping')
    googleUrl.searchParams.set('q', query)
    googleUrl.searchParams.set('api_key', apiKey)
    googleUrl.searchParams.set('gl', market)
    googleUrl.searchParams.set('hl', 'en')
    googleUrl.searchParams.set('num', String(num))

    const requests = [fetchJsonWithTimeout(googleUrl.toString(), {}, guided ? Math.min(12000, remaining) : 12000)]
    if (!guided && shouldIncludeAmazon()) {
      const amazonUrl = new URL('https://serpapi.com/search.json')
      amazonUrl.searchParams.set('engine', 'amazon')
      amazonUrl.searchParams.set('k', query)
      amazonUrl.searchParams.set('api_key', apiKey)
      requests.push(fetchJsonWithTimeout(amazonUrl.toString()))
    }

    const [googleRes, amazonRes] = await Promise.all(requests)
    const googleFailed = !googleRes || (guided && Boolean(googleRes.error))
    if (googleFailed && index < apiKeys.length - 1) {
      console.warn('SerpAPI key failed; retrying with fallback key')
      continue
    }
    if (guided && googleFailed) {
      throw new Error('SerpApi Google Shopping is temporarily unavailable')
    }

    const googleResults = googleRes ? normalizeSerpGoogleShopping(googleRes, { query, limit: num }) : []
    const amazonResults = amazonRes ? normalizeSerpAmazon(amazonRes, { query, limit: num }) : []
    const merged = interleaveResults(googleResults, amazonResults).slice(0, num)

    return {
      provider: 'serpapi',
      results: deduplicateResults(merged),
      sources: {
        google_shopping: googleResults.length,
        amazon: amazonResults.length,
        serpapi_key_index: index + 1,
      },
    }
  }

  throw new Error('SerpAPI request failed for all configured keys')
}

function interleaveResults(a: UnifiedSearchItem[], b: UnifiedSearchItem[]): UnifiedSearchItem[] {
  const merged: UnifiedSearchItem[] = []
  const maxLen = Math.max(a.length, b.length)
  for (let i = 0; i < maxLen; i++) {
    if (i < a.length) merged.push(a[i])
    if (i < b.length) merged.push(b[i])
  }
  return merged
}

async function readExactCache(
  serviceClient: SupabaseClient | null,
  cacheKey: string,
  surface: FashionSearchSurface,
  requestedCount: number,
): Promise<UnifiedSearchItem[] | null> {
  if (!serviceClient) return null
  const { data, error } = await serviceClient
    .from('fashion_search_cache')
    .select('results')
    .eq('cache_key', cacheKey)
    .eq('approved', true)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()

  if (error) {
    console.warn('fashion_search_cache exact read failed:', error.message)
    return null
  }
  const results = Array.isArray(data?.results) ? data.results as UnifiedSearchItem[] : null
  if (!results?.length) return null
  return results.length >= getMinimumUsefulResults(surface, requestedCount) ? results : null
}

async function readBestFallbackCache(
  serviceClient: SupabaseClient | null,
  surface: FashionSearchSurface,
  market: string,
  query: string,
  requestedCount: number,
): Promise<UnifiedSearchItem[] | null> {
  if (!serviceClient) return null

  const now = new Date().toISOString()
  const exact = await serviceClient
    .from('fashion_search_cache')
    .select('results')
    .eq('surface', surface)
    .eq('market', market)
    .eq('query', query)
    .eq('approved', true)
    .gt('expires_at', now)
    .order('quality_score', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (Array.isArray(exact.data?.results)) {
    const results = exact.data.results as UnifiedSearchItem[]
    if (results.length >= getMinimumUsefulResults(surface, requestedCount)) return results
  }
  if (exact.error) console.warn('fashion_search_cache fallback exact read failed:', exact.error.message)

  if (!allowsBroadCacheFallback(surface)) return null

  const latest = await serviceClient
    .from('fashion_search_cache')
    .select('results')
    .eq('surface', surface)
    .eq('market', market)
    .eq('approved', true)
    .gt('expires_at', now)
    .order('quality_score', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (latest.error) {
    console.warn('fashion_search_cache fallback latest read failed:', latest.error.message)
    return null
  }
  if (!Array.isArray(latest.data?.results)) return null
  const results = latest.data.results as UnifiedSearchItem[]
  return results.length >= getMinimumUsefulResults(surface, requestedCount) ? results : null
}

async function writeCache(
  serviceClient: SupabaseClient | null,
  params: {
    cacheKey: string
    surface: FashionSearchSurface
    query: string
    provider: FashionSearchProvider
    market: string
    results: UnifiedSearchItem[]
    requestedCount: number
  },
): Promise<void> {
  if (!serviceClient || params.results.length === 0) return
  if (params.results.length < getMinimumUsefulResults(params.surface, params.requestedCount)) {
    console.warn(
      `fashion_search_cache skipped low-result ${params.surface} payload: ${params.results.length}/${params.requestedCount}`,
    )
    return
  }

  const expiresAt = new Date(Date.now() + getCacheTtlMs(params.surface)).toISOString()
  const { error } = await serviceClient
    .from('fashion_search_cache')
    .upsert({
      cache_key: params.cacheKey,
      surface: params.surface,
      query: params.query,
      provider: params.provider,
      market: params.market,
      results: params.results,
      quality_score: scoreSearchResults(params.results, params.requestedCount),
      approved: true,
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'cache_key' })

  if (error) console.warn('fashion_search_cache write failed:', error.message)
}

async function writeDiscoverPool(
  serviceClient: SupabaseClient | null,
  params: {
    pool: NonNullable<SearchRequest['discoverPool']>
    provider: FashionSearchProvider
    market: string
    query: string
    results: UnifiedSearchItem[]
  },
): Promise<void> {
  if (!serviceClient || params.results.length === 0) return
  const category = params.pool.category?.trim().toLowerCase()
  const segmentKey = params.pool.segmentKey?.trim()
  const segmentType = params.pool.segmentType === 'profile' ? 'profile' : 'gender'
  const genderSegment = params.pool.genderSegment?.trim().toLowerCase() || 'broad'
  if (!category || !segmentKey) return

  const ttlDays = Math.min(Math.max(Number(params.pool.ttlDays ?? 90), 1), 180)
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString()
  const now = new Date().toISOString()
  const rows = params.results.map((item) => ({
    pool_key: buildDiscoverPoolKey({
      category,
      market: params.market,
      segmentKey,
      item,
    }),
    category,
    market: params.market,
    segment_key: segmentKey,
    segment_type: segmentType,
    gender_segment: genderSegment,
    profile_signature: params.pool.profileSignature ?? null,
    query: params.query,
    provider: params.provider,
    item,
    source: item.source || null,
    image_url: item.image || null,
    product_url: item.url || null,
    approved: true,
    last_seen_at: now,
    expires_at: expiresAt,
  }))

  const { error } = await serviceClient
    .from('discover_feed_pool')
    .upsert(rows, { onConflict: 'pool_key' })

  if (error) console.warn('discover_feed_pool write failed:', error.message)
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin')
  const corsHeaders = getCorsHeaders(origin)

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 },
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const serviceClient = serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
      : null

    const { data: { user }, error: userError } = await authClient.auth.getUser()
    if (userError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication invalid or expired' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 },
      )
    }

    const body = (await req.json()) as SearchRequest
    const query = body?.query?.trim()
    const surface = body?.surface ?? 'search'
    const num = Math.min(Math.max(Number(body?.num ?? 20), 1), 60)
    const market = (body?.market ?? DEFAULT_MARKET).trim().toLowerCase()
    const refreshCache = body?.cacheMode === 'refresh'
    if (!query || typeof query !== 'string') {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing required field: query' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 },
      )
    }

    const provider = surface === 'guided-shopping' ? 'serpapi' : resolveProvider()
    const cacheKey = buildFashionSearchCacheKey({ provider, surface, market, query, limit: num })
    const cached = refreshCache ? null : await readExactCache(serviceClient, cacheKey, surface, num)
    if (cached?.length) {
      if (surface === 'discover' && body.discoverPool) {
        await writeDiscoverPool(serviceClient, {
          pool: body.discoverPool,
          provider,
          market,
          query,
          results: cached,
        })
      }
      return new Response(
        JSON.stringify({
          success: true,
          results: cached,
          totalResults: cached.length,
          query,
          surface,
          provider,
          cacheHit: true,
          sources: { cache: cached.length },
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    let providerResult: ProviderSearchResult | null = null
    let providerError: string | null = null
    try {
      providerResult = provider === 'hasdata'
        ? await searchHasData(query, num, surface, market)
        : await searchSerpAPI(query, num, surface, market)
    } catch (err) {
      providerError = err instanceof Error ? err.message : String(err)
      console.error('Primary fashion search provider failed:', providerError)
    }

    if ((!providerResult || providerResult.results.length === 0) && provider === 'hasdata' && shouldFallbackToSerpAPI()) {
      try {
        providerResult = await searchSerpAPI(query, num, surface, market)
      } catch (err) {
        providerError = err instanceof Error ? err.message : String(err)
        console.error('SerpAPI fallback failed:', providerError)
      }
    }

    // HasData thumbnails need the API key, so copy them to public storage
    // before anything is cached or sent to the app.
    if (providerResult?.provider === 'hasdata' && providerResult.results.length) {
      const apiKey = providerResult.hasDataKey
      if (serviceClient && apiKey) {
        const started = Date.now()
        const copy = await copyHasDataImages(providerResult.results, hasDataImageDeps(serviceClient, apiKey))
        providerResult = {
          ...providerResult,
          results: copy.items,
          sources: { ...providerResult.sources, images_copied: copy.copied, images_dropped: copy.dropped },
        }
        console.log(`HasData images: ${copy.copied} copied, ${copy.dropped} dropped in ${Date.now() - started}ms`)
      } else {
        console.error('HasData images cannot be copied without the service role and the key that ran the search')
        providerResult = { ...providerResult, results: [] }
      }
    }

    if (providerResult?.results.length) {
      const issuedBy = providerResult.provider
      providerResult = { ...providerResult, results: providerResult.results.map((item) => ({ ...item, provider: issuedBy })) }
      await writeCache(serviceClient, {
        cacheKey,
        surface,
        query,
        provider: providerResult.provider,
        market,
        results: providerResult.results,
        requestedCount: num,
      })
      if (surface === 'discover' && body.discoverPool) {
        await writeDiscoverPool(serviceClient, {
          pool: body.discoverPool,
          provider: providerResult.provider,
          market,
          query,
          results: providerResult.results,
        })
      }

      return new Response(
        JSON.stringify({
          success: true,
          results: providerResult.results,
          totalResults: providerResult.results.length,
          query,
          surface,
          provider: providerResult.provider,
          cacheHit: false,
          sources: providerResult.sources,
          debug: providerResult.debug,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    if (surface === 'guided-shopping' && providerResult && !providerError) {
      return new Response(
        JSON.stringify({ success: true, results: [], totalResults: 0, query, surface, provider }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }
    const fallback = surface === 'guided-shopping' ? null : await readBestFallbackCache(serviceClient, surface, market, query, num)
    if (fallback?.length) {
      return new Response(
        JSON.stringify({
          success: true,
          results: fallback,
          totalResults: fallback.length,
          query,
          surface,
          provider,
          cacheHit: true,
          fallback: true,
          sources: { cache: fallback.length },
          debug: { providerError },
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    return new Response(
      JSON.stringify({ success: false, error: providerError || 'No fashion search results found' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 502 },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('Fashion search error:', message)
    return new Response(
      JSON.stringify({ success: false, error: message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 },
    )
  }
})
