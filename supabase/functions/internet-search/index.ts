import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { corsHeaders } from '../_shared/cors.ts'

interface SearchRequest {
  query: string
  provider?: 'brave' | 'serpapi'
  useAI?: boolean // New flag to enable/disable AI processing
  searchType?: 'web' | 'images' | 'hybrid' // New search type options
  filters?: {
    safeSearch?: 'off' | 'moderate' | 'strict'
    country?: string
    freshness?: string
    count?: number
    fashionOnly?: boolean // Force fashion-only results
  }
}

interface OpenAIQueryOptimization {
  optimizedQuery: string
  originalQuery: string
  intent: 'shopping' | 'browsing' | 'research' | 'comparison'
  fashionCategory: string[]
  suggestedBrands: string[]
  styleContext: string[]
  confidence: number
  processingTime: number
}

interface SearchResult {
  id: string
  title: string
  description?: string
  url: string
  image?: string
  source: 'web'
  type?: 'web' | 'shopping' | 'news' | 'image'
  brand?: string
  price?: string
  favicon?: string
  publishedDate?: string
  fashionRelevance?: number // AI-computed relevance score for fashion
  qualityScore?: number // Overall quality score
  aiFiltered?: boolean // Whether AI processing was applied
}

interface SearchResponse {
  success: boolean
  query: string
  provider: string
  results: SearchResult[]
  metadata: {
    totalResults: number
    searchTime: number
    timestamp: string
    page: number
    hasNextPage: boolean
    aiProcessingTime?: number
    originalResultCount?: number
    filteredResultCount?: number
  }
  aiOptimization?: OpenAIQueryOptimization
  queryInsights?: {
    suggestedFilters: string[]
    relatedQueries: string[]
    fashionTips: string[]
  }
  error?: string
}

// OpenAI API integration functions
async function optimizeQueryWithAI(originalQuery: string): Promise<OpenAIQueryOptimization> {
  const startTime = Date.now()
  
  try {
    const openaiApiKey = Deno.env.get('OPENAI_API_KEY')
    if (!openaiApiKey) {
      console.log('⚠️ OpenAI API key not found, skipping AI optimization')
      return createFallbackOptimization(originalQuery, Date.now() - startTime)
    }

    const systemPrompt = `You are a STRICT fashion search optimization AI. Transform queries into FASHION-ONLY search terms that will ONLY return clothing, shoes, accessories, and fashion items.

CRITICAL REQUIREMENTS:
1. MANDATORY fashion keywords: Always include "clothing", "fashion", "apparel", or "style"
2. MANDATORY shopping intent: Always include "shop", "buy", "store", or "online"
3. MANDATORY site targeting: Include site restrictions to fashion retailers only
4. BLOCK non-fashion: Add negative keywords to exclude news, blogs, articles
5. ENHANCE with specific fashion terms (women's/men's, brand names, categories)
6. FORCE e-commerce focus: prioritize shopping and product pages

Target Sites: site:nordstrom.com OR site:amazon.com/fashion OR site:zara.com OR site:hm.com OR site:asos.com OR site:uniqlo.com OR site:target.com/clothing

Negative Keywords: -news -blog -article -wikipedia -review -guide -howto

ONLY return results that are actual fashion/clothing items for purchase.

Respond in JSON format only:
{
  "optimizedQuery": "ENHANCED FASHION-ONLY SEARCH WITH SITE TARGETING",
  "intent": "shopping|browsing|research|comparison", 
  "fashionCategory": ["specific_category"],
  "suggestedBrands": ["brand1", "brand2"],
  "styleContext": ["style_descriptors"],
  "confidence": 0.95,
  "fashionFocused": true
}`

    const userPrompt = `Original query: "${originalQuery}"

Transform this into an optimized fashion search query.`

    console.log('🤖 Calling OpenAI for query optimization...')
    
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini', // Using the faster, cheaper model for query optimization
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.3,
        max_tokens: 300,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`OpenAI API error ${response.status}: ${errorText}`)
    }

    const data = await response.json()
    const aiResponse = data.choices[0]?.message?.content

    if (!aiResponse) {
      throw new Error('No response from OpenAI')
    }

    // Parse the JSON response
    const optimization = JSON.parse(aiResponse)
    
    console.log('✅ OpenAI optimization completed:', {
      original: originalQuery,
      optimized: optimization.optimizedQuery,
      intent: optimization.intent,
      confidence: optimization.confidence
    })

    return {
      ...optimization,
      originalQuery,
      processingTime: Date.now() - startTime
    }

  } catch (error) {
    console.error('❌ OpenAI optimization failed:', error)
    return createFallbackOptimization(originalQuery, Date.now() - startTime)
  }
}

function createFallbackOptimization(query: string, processingTime: number): OpenAIQueryOptimization {
  // Enhanced fallback optimization focused on fashion-only results
  const lowerQuery = query.toLowerCase()
  let optimizedQuery = query
  
  // MANDATORY: Add fashion keywords
  if (!lowerQuery.includes('clothing') && !lowerQuery.includes('fashion') && !lowerQuery.includes('apparel')) {
    optimizedQuery += ' clothing fashion'
  }
  
  // MANDATORY: Add shopping intent
  if (!lowerQuery.includes('shop') && !lowerQuery.includes('buy') && !lowerQuery.includes('store')) {
    optimizedQuery += ' shop buy online'
  }
  
  // MANDATORY: Add site targeting for fashion retailers
  const fashionSites = ' (site:nordstrom.com OR site:amazon.com OR site:zara.com OR site:hm.com OR site:asos.com)'
  if (!optimizedQuery.includes('site:')) {
    optimizedQuery += fashionSites
  }
  
  // MANDATORY: Add negative keywords to exclude non-fashion content
  optimizedQuery += ' -news -blog -article -wikipedia -review -guide'
  
  // Add gender/category context
  if (lowerQuery.includes('dress') || lowerQuery.includes('skirt') || lowerQuery.includes('gown')) {
    optimizedQuery = `women's ${optimizedQuery}`
  } else if (lowerQuery.includes('suit') || lowerQuery.includes('tie')) {
    optimizedQuery = `men's ${optimizedQuery}`
  }

  // Detect fashion categories
  const categories = []
  if (lowerQuery.includes('dress') || lowerQuery.includes('skirt') || lowerQuery.includes('gown')) categories.push('dresses', 'women')
  if (lowerQuery.includes('shirt') || lowerQuery.includes('top') || lowerQuery.includes('blouse')) categories.push('tops')
  if (lowerQuery.includes('pants') || lowerQuery.includes('jeans') || lowerQuery.includes('trousers')) categories.push('bottoms')
  if (lowerQuery.includes('shoe') || lowerQuery.includes('boot') || lowerQuery.includes('sneaker')) categories.push('shoes')
  if (lowerQuery.includes('bag') || lowerQuery.includes('purse') || lowerQuery.includes('handbag')) categories.push('accessories')
  if (lowerQuery.includes('jewelry') || lowerQuery.includes('necklace') || lowerQuery.includes('earring')) categories.push('jewelry')

  return {
    optimizedQuery,
    originalQuery: query,
    intent: 'shopping', // Always shopping intent for fashion
    fashionCategory: categories.length > 0 ? categories : ['general'],
    suggestedBrands: [],
    styleContext: [],
    confidence: 0.7, // Higher confidence for enhanced fallback
    processingTime
  }
}

async function scoreResultsWithAI(results: SearchResult[], originalQuery: string): Promise<SearchResult[]> {
  try {
    const openaiApiKey = Deno.env.get('OPENAI_API_KEY')
    if (!openaiApiKey || results.length === 0) {
      return results.map(result => ({ ...result, fashionRelevance: 50, qualityScore: 50, aiFiltered: false }))
    }

    console.log('🎯 Scoring results with AI...')

    // Prepare results for AI scoring (limit to first 10 for cost efficiency)
    const resultsToScore = results.slice(0, 10).map(result => ({
      id: result.id,
      title: result.title,
      description: result.description?.substring(0, 200),
      hasImage: !!result.image,
      hasPrice: !!result.price,
      hasBrand: !!result.brand,
      url: result.url
    }))

    const systemPrompt = `You are a STRICT fashion relevance scoring AI. You must AGGRESSIVELY filter out ANY non-fashion content.

SCORING REQUIREMENTS:
1. Fashion relevance (0-100): ONLY score 70+ if this is an ACTUAL clothing/fashion item for sale
2. Quality score (0-100): Based on image quality, price info, brand, product details
3. shouldFilter: Set to TRUE for ANY result that is NOT a fashion/clothing product

MANDATORY FILTERING - Mark shouldFilter=true for:
- News articles, blogs, reviews, guides
- Non-fashion websites (Wikipedia, general sites)
- Beauty/cosmetics (unless fashion accessories)
- Home decor, electronics, food, etc.
- Articles ABOUT fashion (vs actual products)
- Pattern/sewing instructions
- Fashion history or education content

ONLY KEEP - Mark shouldFilter=false for:
- Actual clothing items (dresses, shirts, pants, shoes)
- Fashion accessories (bags, jewelry, belts)
- Items from fashion retailers (Nordstrom, Zara, etc.)
- Product pages with clear pricing/shopping options

CRITICAL: Be extremely strict. When in doubt, filter it out.

Respond in JSON format only:
{
  "scores": [
    {"id": "result_id", "fashionRelevance": 85, "qualityScore": 90, "shouldFilter": false},
    ...
  ]
}`

    const userPrompt = `Original query: "${originalQuery}"

Score these search results:
${JSON.stringify(resultsToScore, null, 2)}`

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.1,
        max_tokens: 1000,
      }),
    })

    if (!response.ok) {
      throw new Error(`OpenAI scoring failed: ${response.status}`)
    }

    const data = await response.json()
    const aiResponse = data.choices[0]?.message?.content
    const scoring = JSON.parse(aiResponse)

    // Apply scores to results
    const scoredResults = results.map(result => {
      const score = scoring.scores.find((s: any) => s.id === result.id)
      if (score) {
        return {
          ...result,
          fashionRelevance: score.fashionRelevance,
          qualityScore: score.qualityScore,
          aiFiltered: true
        }
      }
      // Default scores for results not scored by AI
      return {
        ...result,
        fashionRelevance: 50,
        qualityScore: 50,
        aiFiltered: false
      }
    })

    // STRICT filtering - only keep high-quality fashion results
    const filteredResults = scoredResults.filter(result => {
      const scoreData = scoring.scores.find((s: any) => s.id === result.id)
      
      // Filter out if AI marked it for filtering
      if (scoreData && scoreData.shouldFilter === true) {
        return false
      }
      
      // Require high fashion relevance (70+) for results to pass
      const fashionScore = result.fashionRelevance || 0
      if (fashionScore < 70) {
        return false
      }
      
      // Additional domain-based filtering for fashion sites
      const url = result.url?.toLowerCase() || ''
      const fashionDomains = [
        'nordstrom.com', 'amazon.com', 'zara.com', 'hm.com', 'asos.com',
        'uniqlo.com', 'target.com', 'macys.com', 'jcrew.com', 'gap.com',
        'bananarepublic.com', 'anthropologie.com', 'urbanoutfitters.com',
        'forever21.com', 'freepeople.com', 'shopbop.com', 'ssense.com'
      ]
      
      const isFashionDomain = fashionDomains.some(domain => url.includes(domain))
      
      // Prefer results from known fashion domains
      if (!isFashionDomain && fashionScore < 85) {
        return false
      }
      
      return true
    })

    console.log('✅ AI scoring completed:', {
      originalCount: results.length,
      scoredCount: scoring.scores.length,
      filteredCount: filteredResults.length
    })

    return filteredResults

  } catch (error) {
    console.error('❌ AI scoring failed:', error)
    // Return original results with default scores
    return results.map(result => ({ 
      ...result, 
      fashionRelevance: 50, 
      qualityScore: 50, 
      aiFiltered: false 
    }))
  }
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('🔍 Internet Search Request:', {
      method: req.method,
      url: req.url,
      headers: Object.fromEntries(req.headers.entries())
    })

    if (req.method !== 'POST') {
      console.log('❌ Method not allowed:', req.method)
      return new Response(
        JSON.stringify({ 
          success: false,
          error: 'Method not allowed',
          allowedMethods: ['POST']
        }),
        { 
          status: 405, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    let requestBody: SearchRequest
    try {
      requestBody = await req.json()
    } catch (parseError) {
      console.log('❌ JSON Parse Error:', parseError)
      return new Response(
        JSON.stringify({ 
          success: false,
          error: 'Invalid JSON in request body',
          details: parseError.message 
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    const { query, provider = 'brave', filters = {}, useAI = true } = requestBody

    console.log('📝 Search Request Details:', {
      query: query?.substring(0, 50) + '...',
      provider,
      useAI,
      filtersCount: Object.keys(filters).length
    })

    if (!query || query.trim().length === 0) {
      console.log('❌ Empty query provided')
      return new Response(
        JSON.stringify({ 
          success: false,
          error: 'Query parameter is required',
          received: { query, provider, filters }
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    console.log(`Starting ${provider} search for: "${query}"`)
    
    // Check API keys early
    const braveApiKey = Deno.env.get('BRAVE_API_KEY') || Deno.env.get('BRAVE_SEARCH_API_KEY')
    if (!braveApiKey) {
      console.error('❌ BRAVE_API_KEY not found')
      return new Response(
        JSON.stringify({
          success: false,
          error: 'BRAVE_API_KEY environment variable not set'
        }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }
    
    const startTime = Date.now()
    let aiOptimization: OpenAIQueryOptimization | undefined
    let actualSearchQuery = query

    // Step 1: AI Query Optimization (if enabled)
    if (useAI) {
      console.log('🤖 Starting AI query optimization...')
      try {
        aiOptimization = await optimizeQueryWithAI(query)
        actualSearchQuery = aiOptimization.optimizedQuery
        
        console.log('✅ Query optimized:', {
          original: query,
          optimized: actualSearchQuery,
          intent: aiOptimization.intent,
          confidence: aiOptimization.confidence
        })
      } catch (aiError) {
        console.error('❌ AI optimization failed:', aiError)
        // Continue with original query if AI fails
        console.log('🔄 Falling back to original query')
        actualSearchQuery = query
      }
    }

    let searchResponse: SearchResponse

    try {
      const { searchType = 'web' } = requestBody
      
      if (searchType === 'images') {
        // Use dedicated image search for better quality images
        searchResponse = await performBraveImageSearch(actualSearchQuery, filters)
      } else if (searchType === 'hybrid') {
        try {
          // Try hybrid search first (best results)
          searchResponse = await performHybridSearch(actualSearchQuery, filters, provider)
        } catch (hybridError) {
          console.warn('⚠️ Hybrid search failed, falling back to web search:', hybridError.message)
          // Fallback to regular web search if hybrid fails
          searchResponse = provider === 'brave' 
            ? await performBraveSearch(actualSearchQuery, filters)
            : await performSerpAPISearch(actualSearchQuery, filters)
        }
      } else if (provider === 'brave') {
        searchResponse = await performBraveSearch(actualSearchQuery, filters)
      } else if (provider === 'serpapi') {
        searchResponse = await performSerpAPISearch(actualSearchQuery, filters)
      } else {
        throw new Error(`Unsupported search provider: ${provider}`)
      }
    } catch (searchError) {
      console.error(`${provider} search failed:`, searchError)
      
      // Try fallback provider
      const fallbackProvider = provider === 'brave' ? 'serpapi' : 'brave'
      console.log(`Attempting fallback to ${fallbackProvider}`)
      
      try {
        // Use simple web search for fallback (more reliable than hybrid)
        if (fallbackProvider === 'brave') {
          searchResponse = await performBraveSearch(actualSearchQuery, filters)
        } else {
          searchResponse = await performSerpAPISearch(actualSearchQuery, filters)
        }
        console.log(`Fallback to ${fallbackProvider} successful`)
      } catch (fallbackError) {
        console.error(`Fallback search also failed:`, fallbackError)
        return new Response(
          JSON.stringify({
            success: false,
            error: `Both search providers failed: ${searchError.message}`
          }),
          { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    const totalTime = Date.now() - startTime
    searchResponse.metadata.searchTime = totalTime
    const originalResultCount = searchResponse.results.length

    console.log(`Search completed in ${totalTime}ms, found ${searchResponse.results.length} results`)

    // Step 2: AI Result Scoring and Filtering (if enabled)
    let finalResults = searchResponse.results
    let aiProcessingTime = 0

    if (useAI && searchResponse.results.length > 0) {
      console.log('🎯 Starting AI result filtering...')
      const aiStartTime = Date.now()
      
      finalResults = await scoreResultsWithAI(searchResponse.results, query)
      
      // Sort by fashion relevance and quality score
      finalResults.sort((a, b) => {
        const scoreA = (a.fashionRelevance || 50) * 0.7 + (a.qualityScore || 50) * 0.3
        const scoreB = (b.fashionRelevance || 50) * 0.7 + (b.qualityScore || 50) * 0.3
        return scoreB - scoreA
      })
      
      aiProcessingTime = Date.now() - aiStartTime
      
      console.log('✅ AI filtering completed:', {
        originalCount: originalResultCount,
        filteredCount: finalResults.length,
        removed: originalResultCount - finalResults.length,
        aiProcessingTime
      })
    }

    // Step 3: Generate Query Insights
    const queryInsights = aiOptimization ? {
      suggestedFilters: aiOptimization.fashionCategory.map(cat => `Filter by ${cat}`),
      relatedQueries: [
        `${query} sale`,
        `${query} discount`,
        `designer ${query}`,
        `vintage ${query}`
      ],
      fashionTips: [
        'Try adding specific colors to your search',
        'Include brand names for targeted results',
        'Use style descriptors like "casual" or "formal"',
        'Add size information for better matches'
      ]
    } : undefined

    // Build enhanced response
    const enhancedResponse: SearchResponse = {
      ...searchResponse,
      query: query, // Keep original query for reference
      results: finalResults,
      metadata: {
        ...searchResponse.metadata,
        searchTime: totalTime,
        aiProcessingTime,
        originalResultCount,
        filteredResultCount: finalResults.length
      },
      aiOptimization,
      queryInsights
    }

    console.log(`Enhanced search completed:`, {
      originalQuery: query,
      optimizedQuery: aiOptimization?.optimizedQuery,
      aiUsed: useAI,
      totalTime: totalTime + aiProcessingTime,
      finalResultCount: finalResults.length
    })

    return new Response(
      JSON.stringify(enhancedResponse),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Internet search error:', error)
    return new Response(
      JSON.stringify({ 
        success: false,
        error: 'Internal server error',
        details: error.message 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})

async function performBraveSearch(query: string, filters: any): Promise<SearchResponse> {
  const braveApiKey = Deno.env.get('BRAVE_API_KEY') || Deno.env.get('BRAVE_SEARCH_API_KEY')
  
  if (!braveApiKey) {
    throw new Error('BRAVE_API_KEY environment variable not set')
  }

  const params = new URLSearchParams({
    q: query,
    count: String(filters.count || 20),
    offset: '0',
    safesearch: filters.safeSearch || 'moderate',
    country: filters.country || 'US',
    search_lang: 'en',
    ui_lang: 'en-US',
    result_filter: 'web'
  })

  if (filters.freshness) {
    params.append('freshness', filters.freshness)
  }

  const response = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip',
      'X-Subscription-Token': braveApiKey,
    },
  })

  if (!response.ok) {
    const errorText = await response.text()
    
    // Handle rate limiting specifically
    if (response.status === 429) {
      console.warn('⚠️ Brave API rate limit hit, falling back to SerpAPI')
      throw new Error(`Rate limited: ${errorText}`)
    }
    
    throw new Error(`Brave API error ${response.status}: ${errorText}`)
  }

  const data = await response.json()
  
  const results: SearchResult[] = []
  
  // Process web results
  if (data.web && data.web.results) {
    data.web.results.forEach((item: any, index: number) => {
      // Try to get the best available image
      const imageUrl = item.thumbnail?.src || 
                      item.profile?.img || 
                      extractImageFromDescription(item.description) ||
                      generateFallbackImage(item.title);
      
      results.push({
        id: `brave_web_${index}`,
        title: item.title || '',
        description: item.description || '',
        url: item.url || '',
        image: imageUrl,
        source: 'web',
        type: 'web',
        brand: extractBrand(item.title, item.url),
        price: extractPrice(item.description),
        favicon: item.profile?.img,
        publishedDate: item.age,
      })
    })
  }

  return {
    success: true,
    query,
    provider: 'brave',
    results,
    metadata: {
      totalResults: data.web?.totalResults || results.length,
      searchTime: 0, // Will be set by caller
      timestamp: new Date().toISOString(),
      page: 1,
      hasNextPage: results.length >= (filters.count || 20),
    }
  }
}

async function performSerpAPISearch(query: string, filters: any): Promise<SearchResponse> {
  const serpApiKey = Deno.env.get('SERPAPI_KEY')
  
  if (!serpApiKey) {
    throw new Error('SERPAPI_KEY environment variable not set')
  }

  const params = new URLSearchParams({
    q: query,
    engine: 'google',
    api_key: serpApiKey,
    num: String(filters.count || 20),
    safe: filters.safeSearch || 'active',
    gl: filters.country || 'us',
    hl: 'en',
  })

  if (filters.freshness) {
    params.append('tbs', `qdr:${filters.freshness}`)
  }

  const response = await fetch(`https://serpapi.com/search?${params}`, {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
    },
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`SerpAPI error ${response.status}: ${errorText}`)
  }

  const data = await response.json()
  
  if (data.error) {
    throw new Error(`SerpAPI error: ${data.error}`)
  }

  const results: SearchResult[] = []
  
  // Process organic results
  if (data.organic_results) {
    data.organic_results.forEach((item: any, index: number) => {
      results.push({
        id: `serpapi_organic_${index}`,
        title: item.title || '',
        description: item.snippet || '',
        url: item.link || '',
        image: item.thumbnail,
        source: 'web',
        type: 'web',
        brand: extractBrand(item.title, item.link),
        price: extractPrice(item.snippet),
        favicon: item.favicon,
        publishedDate: item.date,
      })
    })
  }

  // Process shopping results if available
  if (data.shopping_results) {
    data.shopping_results.forEach((item: any, index: number) => {
      results.push({
        id: `serpapi_shopping_${index}`,
        title: item.title || '',
        description: item.snippet || '',
        url: item.link || '',
        image: item.thumbnail,
        source: 'web',
        type: 'shopping',
        brand: item.source || extractBrand(item.title, item.link),
        price: item.price,
        publishedDate: item.delivery,
      })
    })
  }

  return {
    success: true,
    query,
    provider: 'serpapi',
    results,
    metadata: {
      totalResults: data.search_information?.total_results || results.length,
      searchTime: data.search_metadata?.processing_time_ms || 0,
      timestamp: new Date().toISOString(),
      page: 1,
      hasNextPage: results.length >= (filters.count || 20),
    }
  }
}

function extractBrand(title: string, url?: string): string | undefined {
  if (!title && !url) return undefined
  
  const text = (title + ' ' + (url || '')).toLowerCase()
  
  // Common fashion brands
  const brands = [
    'nike', 'adidas', 'zara', 'h&m', 'uniqlo', 'gap', 'banana republic',
    'j.crew', 'macy\'s', 'nordstrom', 'target', 'walmart', 'amazon',
    'forever 21', 'urban outfitters', 'anthropologie', 'free people',
    'levi\'s', 'calvin klein', 'tommy hilfiger', 'polo ralph lauren',
    'gucci', 'prada', 'louis vuitton', 'chanel', 'dior', 'versace'
  ]
  
  for (const brand of brands) {
    if (text.includes(brand)) {
      return brand.split(' ').map(word => 
        word.charAt(0).toUpperCase() + word.slice(1)
      ).join(' ')
    }
  }
  
  return undefined
}

function extractPrice(text?: string): string | undefined {
  if (!text) return undefined
  
  // Match various price formats
  const pricePatterns = [
    /\$[\d,]+\.?\d*/g,           // $19.99, $1,299
    /USD\s*[\d,]+\.?\d*/g,      // USD 19.99
    /[\d,]+\.?\d*\s*USD/g,      // 19.99 USD
    /Price:\s*\$?[\d,]+\.?\d*/g // Price: $19.99
  ]
  
  for (const pattern of pricePatterns) {
    const matches = text.match(pattern)
    if (matches && matches.length > 0) {
      let price = matches[0]
      // Normalize to $XX.XX format
      if (!price.startsWith('$')) {
        const numbers = price.match(/[\d,]+\.?\d*/)?.[0]
        if (numbers) price = `$${numbers}`
      }
      return price
    }
  }
  
  return undefined
}

function extractImageFromDescription(description?: string): string | undefined {
  if (!description) return undefined
  
  // Look for image URLs in the description
  const imagePatterns = [
    /https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp)/gi,
    /https?:\/\/[^\s]+\/[^\s]*\.(jpg|jpeg|png|gif|webp)/gi
  ]
  
  for (const pattern of imagePatterns) {
    const matches = description.match(pattern)
    if (matches && matches.length > 0) {
      return matches[0]
    }
  }
  
  return undefined
}

function generateFallbackImage(title?: string): string | undefined {
  if (!title) return undefined
  
  // Generate a placeholder image using a service like placeholder.com or UI Avatars
  const cleanTitle = encodeURIComponent(title.substring(0, 50))
  
  // Using placeholder.com for fashion-themed placeholders
  return `https://via.placeholder.com/400x400/7928CA/FFFFFF?text=${cleanTitle}`
}

async function performBraveImageSearch(query: string, filters: any): Promise<SearchResponse> {
  const braveApiKey = Deno.env.get('BRAVE_API_KEY') || Deno.env.get('BRAVE_SEARCH_API_KEY')
  
  if (!braveApiKey) {
    throw new Error('BRAVE_API_KEY environment variable not set')
  }

  const params = new URLSearchParams({
    q: query,
    count: String(filters.count || 20),
    safesearch: filters.safeSearch || 'moderate',
    country: filters.country || 'US',
    search_lang: 'en',
    spellcheck: '1'
  })

  console.log('🖼️ Calling Brave Image Search API...')
  
  const response = await fetch(`https://api.search.brave.com/res/v1/images/search?${params}`, {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip',
      'X-Subscription-Token': braveApiKey,
    },
  })

  if (!response.ok) {
    const errorText = await response.text()
    
    // Handle rate limiting specifically
    if (response.status === 429) {
      console.warn('⚠️ Brave Image API rate limit hit')
      throw new Error(`Rate limited: ${errorText}`)
    }
    
    throw new Error(`Brave Image API error ${response.status}: ${errorText}`)
  }

  const data = await response.json()
  const results: SearchResult[] = []
  
  // Process image results - these have better quality images
  if (data.results) {
    data.results.forEach((item: any, index: number) => {
      results.push({
        id: `brave_image_${index}`,
        title: item.title || '',
        description: item.description || '',
        url: item.url || '',
        image: item.src, // Direct image URL from image search
        source: 'web',
        type: 'image',
        brand: extractBrand(item.title, item.url),
        price: extractPrice(item.description),
        publishedDate: item.age,
      })
    })
  }

  return {
    success: true,
    query,
    provider: 'brave-images',
    results,
    metadata: {
      totalResults: data.totalResults || results.length,
      searchTime: 0, // Will be set by caller
      timestamp: new Date().toISOString(),
      page: 1,
      hasNextPage: results.length >= (filters.count || 20),
    }
  }
}

async function performHybridSearch(query: string, filters: any, provider: string): Promise<SearchResponse> {
  console.log('🔄 Starting hybrid search (images + filtered web)...')
  
  let imageResults: SearchResponse | null = null
  let webResults: SearchResponse | null = null
  
  // Try to get high-quality images from image search (sequential to avoid rate limits)
  try {
    console.log('📸 Attempting image search...')
    imageResults = await performBraveImageSearch(query, { ...filters, count: 10 })
    console.log(`✅ Image search successful: ${imageResults.results.length} results`)
    
    // Add delay for free plan rate limiting (1 req/sec)
    console.log('⏱️ Adding delay for rate limiting...')
    await new Promise(resolve => setTimeout(resolve, 1200)) // 1.2 second delay
    
  } catch (imageError) {
    console.warn('⚠️ Image search failed, continuing with web only:', imageError.message)
    // Still add delay before next request
    await new Promise(resolve => setTimeout(resolve, 1200))
  }
  
  // Try to get web results with strict fashion filtering (after delay)
  try {
    console.log('🌐 Attempting web search...')
    webResults = provider === 'brave' 
      ? await performBraveSearch(query, { ...filters, count: 10 })
      : await performSerpAPISearch(query, { ...filters, count: 10 })
    console.log(`✅ Web search successful: ${webResults.results.length} results`)
  } catch (webError) {
    console.warn('⚠️ Web search failed, continuing with images only:', webError.message)
  }
  
  // If both failed, throw error
  if (!imageResults && !webResults) {
    throw new Error('Both image and web search failed')
  }
  
  // Combine and deduplicate results
  const combinedResults: SearchResult[] = []
  const seenUrls = new Set<string>()
  
  // Prioritize image results (better quality images)
  if (imageResults) {
    imageResults.results.forEach(result => {
      if (!seenUrls.has(result.url)) {
        combinedResults.push(result)
        seenUrls.add(result.url)
      }
    })
  }
  
  // Add web results if not already included
  if (webResults) {
    webResults.results.forEach(result => {
      if (!seenUrls.has(result.url) && combinedResults.length < (filters.count || 20)) {
        combinedResults.push(result)
        seenUrls.add(result.url)
      }
    })
  }
  
  const totalResults = (imageResults?.metadata.totalResults || 0) + (webResults?.metadata.totalResults || 0)
  const maxSearchTime = Math.max(
    imageResults?.metadata.searchTime || 0, 
    webResults?.metadata.searchTime || 0
  )
  
  console.log(`🔄 Hybrid search completed: ${combinedResults.length} total results (${imageResults?.results.length || 0} images + ${webResults?.results.length || 0} web)`)
  
  return {
    success: true,
    query,
    provider: `${provider}-hybrid`,
    results: combinedResults,
    metadata: {
      totalResults,
      searchTime: maxSearchTime,
      timestamp: new Date().toISOString(),
      page: 1,
      hasNextPage: combinedResults.length >= (filters.count || 20),
    }
  }
}