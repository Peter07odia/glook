-- Smart Fashion Search Enhancements
-- Adds intelligent caching and affiliate product support to existing schema

-- =============================================================================
-- SMART PRODUCT CACHE TABLE
-- =============================================================================

-- Smart cache for search results with AI processing
CREATE TABLE public.smart_product_cache (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    
    -- Cache Key
    query_hash TEXT NOT NULL, -- MD5 hash of normalized query
    search_query TEXT NOT NULL, -- Original search query
    search_type TEXT DEFAULT 'text' CHECK (search_type IN ('text', 'image', 'voice')),
    
    -- Cached Results
    results JSONB NOT NULL DEFAULT '[]', -- Processed and ranked search results
    metadata JSONB DEFAULT '{}', -- Search metadata (sources, timing, etc)
    
    -- AI Processing Data
    query_intent JSONB DEFAULT '{}', -- Parsed intent from GPT-4
    user_context JSONB DEFAULT '{}', -- User preferences and history
    ranking_scores JSONB DEFAULT '{}', -- AI-generated relevance scores
    
    -- Cache Management
    cache_tier TEXT DEFAULT 'standard' CHECK (cache_tier IN ('hot', 'standard', 'cold')),
    hit_count INTEGER DEFAULT 0,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    
    -- Analytics
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_accessed TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for smart cache
CREATE INDEX idx_smart_cache_query_hash ON public.smart_product_cache(query_hash);
CREATE INDEX idx_smart_cache_expires ON public.smart_product_cache(expires_at);
CREATE INDEX idx_smart_cache_tier ON public.smart_product_cache(cache_tier);
CREATE INDEX idx_smart_cache_hits ON public.smart_product_cache(hit_count DESC);

-- =============================================================================
-- AFFILIATE PRODUCTS TABLE
-- =============================================================================

-- Affiliate products from various sources (CJ, Amazon, etc)
CREATE TABLE public.affiliate_products (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    
    -- Product Identity
    external_id TEXT NOT NULL, -- ID from affiliate network
    affiliate_network TEXT NOT NULL CHECK (affiliate_network IN ('cj', 'amazon', 'shareasale', 'impact')),
    advertiser_name TEXT,
    
    -- Product Details
    name TEXT NOT NULL,
    description TEXT,
    brand TEXT,
    category TEXT,
    subcategory TEXT,
    
    -- Pricing
    price DECIMAL(10,2),
    original_price DECIMAL(10,2),
    currency TEXT DEFAULT 'USD',
    discount_percentage INTEGER DEFAULT 0,
    
    -- Media
    image_url TEXT,
    additional_images JSONB DEFAULT '[]',
    
    -- Affiliate Data
    affiliate_url TEXT NOT NULL,
    commission_rate DECIMAL(5,2), -- e.g., 5.50 for 5.5%
    commission_type TEXT CHECK (commission_type IN ('percentage', 'fixed')),
    
    -- Fashion Attributes (AI extracted)
    colors JSONB DEFAULT '[]',
    sizes JSONB DEFAULT '[]',
    materials JSONB DEFAULT '[]',
    style_tags JSONB DEFAULT '[]',
    
    -- AI Intelligence
    embedding vector(1536), -- OpenAI embedding for similarity search
    fashion_relevance_score DECIMAL(3,2), -- 0.00 to 1.00
    quality_score DECIMAL(3,2), -- AI-assessed quality
    popularity_score INTEGER DEFAULT 0,
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    in_stock BOOLEAN DEFAULT TRUE,
    last_verified TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Metadata
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(external_id, affiliate_network)
);

-- Indexes for affiliate products
CREATE INDEX idx_affiliate_products_network ON public.affiliate_products(affiliate_network);
CREATE INDEX idx_affiliate_products_brand ON public.affiliate_products(brand);
CREATE INDEX idx_affiliate_products_category ON public.affiliate_products(category);
CREATE INDEX idx_affiliate_products_active ON public.affiliate_products(is_active) WHERE is_active = true;
CREATE INDEX idx_affiliate_products_price ON public.affiliate_products(price);
CREATE INDEX idx_affiliate_products_relevance ON public.affiliate_products(fashion_relevance_score DESC);

-- =============================================================================
-- ENHANCE EXISTING FASHION_ITEMS TABLE
-- =============================================================================

-- Add AI intelligence columns to existing fashion_items
ALTER TABLE public.fashion_items 
ADD COLUMN IF NOT EXISTS embedding vector(1536),
ADD COLUMN IF NOT EXISTS ai_generated_tags JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS fashion_relevance_score DECIMAL(3,2) DEFAULT 0.50,
ADD COLUMN IF NOT EXISTS affiliate_product_id UUID REFERENCES public.affiliate_products(id),
ADD COLUMN IF NOT EXISTS last_ai_processed TIMESTAMP WITH TIME ZONE;

-- Index for vector search on fashion_items
CREATE INDEX IF NOT EXISTS idx_fashion_items_embedding ON public.fashion_items USING ivfflat (embedding vector_cosine_ops);

-- =============================================================================
-- USER SEARCH INTELLIGENCE TABLES
-- =============================================================================

-- Enhanced search sessions with AI context
CREATE TABLE public.user_search_sessions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL, -- Frontend session identifier
    
    -- Search Context
    search_context JSONB DEFAULT '{}', -- Accumulated context during session
    preferences JSONB DEFAULT '{}', -- Learned user preferences
    
    -- AI Memory
    conversation_memory JSONB DEFAULT '[]', -- Previous queries and interactions
    style_profile JSONB DEFAULT '{}', -- AI-inferred style preferences
    
    -- Session Metadata
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_activity TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    total_searches INTEGER DEFAULT 0,
    
    UNIQUE(user_id, session_id)
);

-- Index for search sessions
CREATE INDEX idx_search_sessions_user ON public.user_search_sessions(user_id);
CREATE INDEX idx_search_sessions_activity ON public.user_search_sessions(last_activity DESC);

-- =============================================================================
-- SEARCH ANALYTICS TABLE
-- =============================================================================

-- Track search performance and user behavior
CREATE TABLE public.search_analytics (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    
    -- Search Identity
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    session_id TEXT,
    query_hash TEXT,
    
    -- Search Details
    original_query TEXT NOT NULL,
    processed_query TEXT,
    search_type TEXT CHECK (search_type IN ('text', 'image', 'voice', 'ai_chat')),
    
    -- Results
    results_count INTEGER DEFAULT 0,
    results_sources JSONB DEFAULT '[]', -- Which sources provided results
    
    -- User Interaction
    clicked_items JSONB DEFAULT '[]', -- Which results user clicked
    saved_items JSONB DEFAULT '[]', -- Which results user saved
    tried_on_items JSONB DEFAULT '[]', -- Which items user tried on
    
    -- Performance
    response_time_ms INTEGER,
    cache_hit BOOLEAN DEFAULT FALSE,
    ai_processing_time_ms INTEGER,
    
    -- Business Metrics
    affiliate_clicks INTEGER DEFAULT 0,
    conversion_value DECIMAL(10,2) DEFAULT 0.00,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for analytics
CREATE INDEX idx_search_analytics_user ON public.search_analytics(user_id);
CREATE INDEX idx_search_analytics_query ON public.search_analytics(query_hash);
CREATE INDEX idx_search_analytics_created ON public.search_analytics(created_at DESC);

-- =============================================================================
-- HELPER FUNCTIONS
-- =============================================================================

-- Function to generate query hash for caching
CREATE OR REPLACE FUNCTION public.generate_query_hash(
    query TEXT,
    filters JSONB DEFAULT '{}',
    user_id UUID DEFAULT NULL
) RETURNS TEXT AS $$
BEGIN
    RETURN md5(
        LOWER(TRIM(query)) || 
        COALESCE(filters::text, '{}') ||
        COALESCE(user_id::text, 'anonymous')
    );
END;
$$ LANGUAGE plpgsql;

-- Function to update search session context
CREATE OR REPLACE FUNCTION public.update_search_session_context(
    p_session_id TEXT,
    p_user_id UUID,
    p_new_context JSONB DEFAULT '{}',
    p_preferences JSONB DEFAULT '{}'
) RETURNS VOID AS $$
BEGIN
    INSERT INTO public.user_search_sessions (
        user_id, session_id, search_context, preferences, total_searches
    ) VALUES (
        p_user_id, p_session_id, p_new_context, p_preferences, 1
    )
    ON CONFLICT (user_id, session_id) 
    DO UPDATE SET
        search_context = user_search_sessions.search_context || p_new_context,
        preferences = user_search_sessions.preferences || p_preferences,
        last_activity = NOW(),
        total_searches = user_search_sessions.total_searches + 1;
END;
$$ LANGUAGE plpgsql;

-- Function to get cached search results
CREATE OR REPLACE FUNCTION public.get_cached_search_results(
    p_query_hash TEXT
) RETURNS JSONB AS $$
DECLARE
    cached_data RECORD;
BEGIN
    SELECT results, metadata, expires_at
    INTO cached_data
    FROM public.smart_product_cache
    WHERE query_hash = p_query_hash
    AND expires_at > NOW()
    LIMIT 1;
    
    IF FOUND THEN
        -- Update hit count and last accessed
        UPDATE public.smart_product_cache
        SET hit_count = hit_count + 1,
            last_accessed = NOW()
        WHERE query_hash = p_query_hash;
        
        RETURN jsonb_build_object(
            'results', cached_data.results,
            'metadata', cached_data.metadata,
            'cache_hit', true
        );
    ELSE
        RETURN jsonb_build_object('cache_hit', false);
    END IF;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- ROW LEVEL SECURITY
-- =============================================================================

-- Enable RLS on new tables
ALTER TABLE public.smart_product_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_search_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_analytics ENABLE ROW LEVEL SECURITY;

-- Cache is accessible to everyone (public read)
CREATE POLICY "Cache accessible to all" ON public.smart_product_cache
    FOR SELECT USING (true);

-- Affiliate products are public
CREATE POLICY "Affiliate products public read" ON public.affiliate_products
    FOR SELECT USING (is_active = true);

-- User search sessions - users can only access their own
CREATE POLICY "Users can manage own search sessions" ON public.user_search_sessions
    FOR ALL USING (auth.uid() = user_id);

-- Search analytics - users can view their own, admins can view all
CREATE POLICY "Users can view own search analytics" ON public.search_analytics
    FOR SELECT USING (auth.uid() = user_id);

-- =============================================================================
-- UPDATE TRIGGERS
-- =============================================================================

-- Add update trigger for affiliate_products
CREATE TRIGGER update_affiliate_products_updated_at
    BEFORE UPDATE ON public.affiliate_products
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Cleanup old cache entries (run periodically)
CREATE OR REPLACE FUNCTION public.cleanup_expired_cache() RETURNS void AS $$
BEGIN
    DELETE FROM public.smart_product_cache 
    WHERE expires_at < NOW() - INTERVAL '1 day';
    
    -- Update cache tiers based on hit count
    UPDATE public.smart_product_cache 
    SET cache_tier = CASE 
        WHEN hit_count > 100 THEN 'hot'
        WHEN hit_count > 10 THEN 'standard'
        ELSE 'cold'
    END
    WHERE cache_tier != CASE 
        WHEN hit_count > 100 THEN 'hot'
        WHEN hit_count > 10 THEN 'standard'
        ELSE 'cold'
    END;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- DEMO DATA
-- =============================================================================

-- Insert sample affiliate products for testing
INSERT INTO public.affiliate_products (
    external_id, affiliate_network, advertiser_name, name, description, 
    brand, category, price, affiliate_url, commission_rate, 
    fashion_relevance_score, is_active
) VALUES 
    ('demo-001', 'cj', 'Demo Fashion Store', 'Classic Black Dress', 'Elegant black dress perfect for any occasion', 'DemoStyle', 'dresses', 89.99, 'https://example.com/affiliate/dress1', 8.5, 0.95, true),
    ('demo-002', 'amazon', 'Amazon Fashion', 'Casual Blue Jeans', 'Comfortable slim-fit blue jeans', 'DemoJeans', 'pants', 49.99, 'https://amazon.com/affiliate/jeans1', 6.0, 0.88, true),
    ('demo-003', 'cj', 'StyleHub', 'Summer Floral Top', 'Light and breezy floral print top', 'FloralStyle', 'tops', 34.99, 'https://example.com/affiliate/top1', 10.0, 0.92, true)
ON CONFLICT (external_id, affiliate_network) DO NOTHING;

COMMIT;