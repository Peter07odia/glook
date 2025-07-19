-- Enhanced Smart Search Schema Additions
-- Date: 2025-01-15
-- Purpose: Add memory system and scraped image storage for enhanced smart search

-- =============================================================================
-- USER SEARCH SESSIONS & MEMORY SYSTEM
-- =============================================================================

-- User search sessions with memory
CREATE TABLE public.user_search_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  session_id TEXT UNIQUE NOT NULL,
  search_context JSONB DEFAULT '{}',
  preferences JSONB DEFAULT '{}',
  search_history JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Chat memory for AI interactions (compatible with n8n Postgres Chat Memory)
CREATE TABLE public.n8n_chat_histories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL,
  message_type TEXT NOT NULL CHECK (message_type IN ('human', 'ai', 'system')),
  message_content TEXT NOT NULL,
  additional_kwargs JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- SCRAPED PRODUCT DATA STORAGE
-- =============================================================================

-- Scraped product images and metadata
CREATE TABLE public.scraped_product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  search_result_id UUID REFERENCES search_results(id) ON DELETE CASCADE,
  original_url TEXT NOT NULL,
  stored_url TEXT,
  image_metadata JSONB DEFAULT '{}',
  scraping_status TEXT DEFAULT 'pending' CHECK (scraping_status IN ('pending', 'processing', 'completed', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enhanced search results table (if not exists)
CREATE TABLE IF NOT EXISTS public.search_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  search_id TEXT NOT NULL,
  query_text TEXT NOT NULL,
  search_type TEXT DEFAULT 'text' CHECK (search_type IN ('text', 'image', 'voice')),
  total_results INTEGER DEFAULT 0,
  database_results INTEGER DEFAULT 0,
  web_results INTEGER DEFAULT 0,
  image_results INTEGER DEFAULT 0,
  has_image_analysis BOOLEAN DEFAULT FALSE,
  results_data JSONB DEFAULT '{}',
  image_analysis JSONB DEFAULT '{}',
  top_brands JSONB DEFAULT '[]',
  brand_distribution JSONB DEFAULT '{}',
  processing_time_ms INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- PRODUCT SCRAPING CACHE
-- =============================================================================

-- Cache for scraped product details
CREATE TABLE public.product_scraping_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_url TEXT UNIQUE NOT NULL,
  scraped_data JSONB DEFAULT '{}',
  images_extracted JSONB DEFAULT '[]',
  price_data JSONB DEFAULT '{}',
  brand_info JSONB DEFAULT '{}',
  scraping_quality_score INTEGER DEFAULT 0,
  last_scraped_at TIMESTAMPTZ DEFAULT NOW(),
  scraping_status TEXT DEFAULT 'fresh' CHECK (scraping_status IN ('fresh', 'stale', 'failed')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- INDEXES FOR PERFORMANCE
-- =============================================================================

-- User search sessions indexes
CREATE INDEX idx_user_search_sessions_user_id ON public.user_search_sessions(user_id);
CREATE INDEX idx_user_search_sessions_session_id ON public.user_search_sessions(session_id);
CREATE INDEX idx_user_search_sessions_created_at ON public.user_search_sessions(created_at DESC);

-- Chat memory indexes
CREATE INDEX idx_n8n_chat_histories_session_id ON public.n8n_chat_histories(session_id);
CREATE INDEX idx_n8n_chat_histories_created_at ON public.n8n_chat_histories(created_at DESC);

-- Scraped images indexes
CREATE INDEX idx_scraped_product_images_search_result ON public.scraped_product_images(search_result_id);
CREATE INDEX idx_scraped_product_images_status ON public.scraped_product_images(scraping_status);
CREATE INDEX idx_scraped_product_images_created_at ON public.scraped_product_images(created_at DESC);

-- Product scraping cache indexes
CREATE INDEX idx_product_scraping_cache_url ON public.product_scraping_cache(product_url);
CREATE INDEX idx_product_scraping_cache_last_scraped ON public.product_scraping_cache(last_scraped_at DESC);
CREATE INDEX idx_product_scraping_cache_status ON public.product_scraping_cache(scraping_status);

-- Search results indexes (if not exists)
CREATE INDEX IF NOT EXISTS idx_search_results_user_id ON public.search_results(user_id);
CREATE INDEX IF NOT EXISTS idx_search_results_search_id ON public.search_results(search_id);
CREATE INDEX IF NOT EXISTS idx_search_results_created_at ON public.search_results(created_at DESC);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

-- Enable RLS on new tables
ALTER TABLE public.user_search_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.n8n_chat_histories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scraped_product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_scraping_cache ENABLE ROW LEVEL SECURITY;

-- User search sessions policies
CREATE POLICY "Users can view their own search sessions" ON public.user_search_sessions
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own search sessions" ON public.user_search_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own search sessions" ON public.user_search_sessions
  FOR UPDATE USING (auth.uid() = user_id);

-- Chat histories policies (allow service role access for n8n)
CREATE POLICY "Service role can access chat histories" ON public.n8n_chat_histories
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "Users can view their own chat histories" ON public.n8n_chat_histories
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.user_search_sessions uss 
      WHERE uss.session_id = n8n_chat_histories.session_id 
      AND uss.user_id = auth.uid()
    )
  );

-- Scraped images policies
CREATE POLICY "Service role can manage scraped images" ON public.scraped_product_images
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "Users can view scraped images from their searches" ON public.scraped_product_images
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.search_results sr 
      WHERE sr.id = scraped_product_images.search_result_id 
      AND sr.user_id = auth.uid()
    )
  );

-- Product scraping cache policies (public read, service write)
CREATE POLICY "Anyone can view product scraping cache" ON public.product_scraping_cache
  FOR SELECT USING (true);

CREATE POLICY "Service role can manage product scraping cache" ON public.product_scraping_cache
  FOR ALL USING (auth.role() = 'service_role');

-- =============================================================================
-- FUNCTIONS FOR MAINTENANCE
-- =============================================================================

-- Function to clean up old chat histories
CREATE OR REPLACE FUNCTION public.cleanup_old_chat_histories()
RETURNS void AS $$
BEGIN
  -- Delete chat histories older than 30 days
  DELETE FROM public.n8n_chat_histories 
  WHERE created_at < NOW() - INTERVAL '30 days';
  
  -- Delete stale product scraping cache older than 7 days
  DELETE FROM public.product_scraping_cache 
  WHERE scraping_status = 'stale' 
  AND last_scraped_at < NOW() - INTERVAL '7 days';
END;
$$ LANGUAGE plpgsql;

-- Function to update search session
CREATE OR REPLACE FUNCTION public.update_search_session_context(
  p_session_id TEXT,
  p_user_id UUID,
  p_context JSONB DEFAULT '{}',
  p_preferences JSONB DEFAULT '{}'
)
RETURNS UUID AS $$
DECLARE
  session_uuid UUID;
BEGIN
  -- Insert or update search session
  INSERT INTO public.user_search_sessions (
    user_id, session_id, search_context, preferences
  ) VALUES (
    p_user_id, p_session_id, p_context, p_preferences
  )
  ON CONFLICT (session_id) DO UPDATE SET
    search_context = p_context,
    preferences = p_preferences,
    updated_at = NOW()
  RETURNING id INTO session_uuid;
  
  RETURN session_uuid;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- INITIAL DATA & CLEANUP
-- =============================================================================

-- Create a cleanup job (manual trigger for now)
COMMENT ON FUNCTION public.cleanup_old_chat_histories() IS 'Run this function periodically to clean up old chat histories and stale cache data'; 