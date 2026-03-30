import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Secure CORS configuration - only allow specific origins
const ALLOWED_ORIGINS = [
  'https://colorsoflife.app',
  'https://www.colorsoflife.app',
  'https://glook.store',
  'https://www.glook.store',
  'colorsoflife://',
  'exp://192.168',
  'http://localhost:8081',
]

function getCorsHeaders(origin: string | null): Record<string, string> {
  const isAllowed = origin && ALLOWED_ORIGINS.some(allowed => {
    if (allowed.includes('192.168')) {
      return origin.startsWith('exp://192.168')
    }
    return origin === allowed || origin.startsWith(allowed)
  })

  return {
    'Access-Control-Allow-Origin': isAllowed && origin ? origin : 'https://colorsoflife.app',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Credentials': 'true',
  }
}

interface SearchRequest {
  query: string
  num?: number
}

interface UnifiedProduct {
  title: string
  price: string
  priceNumeric: number | null
  brand: string
  merchant: string
  image: string
  url: string
  rating: number | null
  reviewCount: number | null
  source: 'google_shopping' | 'amazon'
  delivery: string
}

/** Parse a price string like "$110.00" or "110" into a number */
function parsePrice(raw: string | number | undefined | null): { display: string; numeric: number | null } {
  if (raw == null) return { display: '', numeric: null }
  if (typeof raw === 'number') return { display: `$${raw.toFixed(2)}`, numeric: raw }

  const str = String(raw)
  const match = str.match(/[\d,]+\.?\d*/)
  if (!match) return { display: str, numeric: null }

  const numeric = parseFloat(match[0].replace(/,/g, ''))
  return { display: str.startsWith('$') ? str : `$${numeric.toFixed(2)}`, numeric }
}

/** Normalize Google Shopping results into unified format */
function normalizeGoogleShopping(data: Record<string, unknown>): UnifiedProduct[] {
  const items = (data.shopping_results || []) as Record<string, unknown>[]
  return items.map(item => {
    const { display, numeric } = parsePrice(item.extracted_price as string | number ?? item.price as string)
    const merchant = (item.source as string) || (item.merchant as string) || ''
    const title = (item.title as string) || ''
    return {
      title,
      price: display,
      priceNumeric: numeric,
      brand: (item.brand as string) || extractBrand(title),
      merchant,
      image: (item.thumbnail as string) || '',
      url: (item.link as string) || (item.product_link as string) || '',
      rating: (item.rating as number) || null,
      reviewCount: (item.reviews as number) || null,
      source: 'google_shopping' as const,
      delivery: (item.delivery as string) || '',
    }
  })
}

/** Normalize Amazon results into unified format */
function normalizeAmazon(data: Record<string, unknown>): UnifiedProduct[] {
  const items = (data.organic_results || []) as Record<string, unknown>[]
  return items.map(item => {
    // Amazon uses extracted_price (number) and price (string like "$13.60")
    const extractedPrice = item.extracted_price as number | undefined
    const priceStr = item.price as string | undefined
    const numeric = extractedPrice ?? parsePrice(priceStr).numeric
    const display = priceStr || (numeric != null ? `$${numeric.toFixed(2)}` : '')

    // Delivery can be a string or an array of strings
    const rawDelivery = item.delivery
    const delivery = Array.isArray(rawDelivery)
      ? rawDelivery[0] || ''
      : (rawDelivery as string) || ((item.prime as boolean) ? 'Prime delivery' : '')

    return {
      title: (item.title as string) || '',
      price: display,
      priceNumeric: numeric ?? null,
      brand: (item.brand as string) || extractBrand(item.title as string),
      merchant: 'Amazon',
      image: (item.thumbnail as string) || '',
      url: (item.link as string) || '',
      rating: (item.rating as number) || null,
      reviewCount: (item.reviews as number) || null,
      source: 'amazon' as const,
      delivery,
    }
  })
}

/** Best-effort brand extraction from product title */
function extractBrand(title: string): string {
  if (!title) return ''
  const knownBrands = ['Nike', 'Adidas', 'Zara', 'H&M', 'Gucci', 'Prada', 'Levi\'s', 'Gap', 'Uniqlo', 'Puma', 'Reebok', 'New Balance', 'Under Armour', 'Calvin Klein', 'Ralph Lauren', 'Tommy Hilfiger', 'Versace', 'Balenciaga', 'Chanel', 'Dior', 'Louis Vuitton', 'Burberry', 'Fendi', 'Coach', 'Michael Kors']
  for (const brand of knownBrands) {
    if (title.toLowerCase().includes(brand.toLowerCase())) return brand
  }
  // Fallback: first word is often the brand
  return title.split(' ')[0]
}

/** Simple title-based deduplication — keeps the first occurrence */
function deduplicateResults(results: UnifiedProduct[]): UnifiedProduct[] {
  const seen = new Set<string>()
  return results.filter(item => {
    // Normalize: lowercase, strip non-alphanumeric, take first 40 chars
    const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

serve(async (req) => {
  const origin = req.headers.get('origin')
  const corsHeaders = getCorsHeaders(origin)

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Authenticate user
    const authHeader = req.headers.get('Authorization')
    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: { user }, error: userError } = await authClient.auth.getUser()
    if (userError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication invalid or expired' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    console.log('✅ Authenticated user for fashion search:', user.id)

    // Parse request
    const { query, num = 20 }: SearchRequest = await req.json()
    if (!query || typeof query !== 'string') {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing required field: query' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    const serpApiKey = Deno.env.get('SERP_API_KEY') || Deno.env.get('SERPAPI_KEY')
    if (!serpApiKey) {
      return new Response(
        JSON.stringify({ success: false, error: 'SERP_API_KEY not configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    console.log(`🔍 Fashion search: "${query}" (num=${num})`)

    // Call Google Shopping and Amazon in parallel
    const googleUrl = `https://serpapi.com/search.json?engine=google_shopping&q=${encodeURIComponent(query)}&api_key=${serpApiKey}&num=${num}`
    const amazonUrl = `https://serpapi.com/search.json?engine=amazon&k=${encodeURIComponent(query)}&api_key=${serpApiKey}`

    const [googleRes, amazonRes] = await Promise.all([
      fetch(googleUrl).then(async r => {
        const body = await r.json()
        if (!r.ok || body.error) {
          console.error('❌ Google Shopping API error:', r.status, JSON.stringify(body))
          return null
        }
        return body
      }).catch(err => {
        console.error('❌ Google Shopping fetch error:', err.message)
        return null
      }),
      fetch(amazonUrl).then(async r => {
        const body = await r.json()
        if (!r.ok || body.error) {
          console.error('❌ Amazon API error:', r.status, JSON.stringify(body))
          return null
        }
        return body
      }).catch(err => {
        console.error('❌ Amazon fetch error:', err.message)
        return null
      }),
    ])

    // Normalize results from both sources
    const googleResults = googleRes ? normalizeGoogleShopping(googleRes) : []
    const amazonResults = amazonRes ? normalizeAmazon(amazonRes) : []

    console.log(`📊 Raw results — Google Shopping: ${googleResults.length}, Amazon: ${amazonResults.length}`)

    // Interleave results so users see both sources throughout the list
    const merged: UnifiedProduct[] = []
    const maxLen = Math.max(googleResults.length, amazonResults.length)
    for (let i = 0; i < maxLen; i++) {
      if (i < googleResults.length) merged.push(googleResults[i])
      if (i < amazonResults.length) merged.push(amazonResults[i])
    }
    const results = deduplicateResults(merged)

    console.log(`✅ Fashion search complete: ${results.length} unique results for "${query}"`)

    return new Response(
      JSON.stringify({
        success: true,
        results,
        totalResults: results.length,
        query,
        sources: {
          google_shopping: googleResults.length,
          amazon: amazonResults.length,
        },
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('❌ Fashion search error:', error.message)
    return new Response(
      JSON.stringify({ success: false, error: error.message || 'Unknown error' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    )
  }
})
