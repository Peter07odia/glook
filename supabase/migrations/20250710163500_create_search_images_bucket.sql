-- Create search-images storage bucket for image search functionality
-- This bucket stores images uploaded from mobile devices during image search

-- Create the storage bucket if it doesn't exist
INSERT INTO storage.buckets (id, name, public, created_at, updated_at)
VALUES ('search-images', 'search-images', true, now(), now())
ON CONFLICT (id) DO NOTHING;

-- Create RLS policy to allow anyone to upload images
CREATE POLICY "Allow public uploads to search-images bucket" ON storage.objects
FOR INSERT 
WITH CHECK (bucket_id = 'search-images');

-- Create RLS policy to allow anyone to read images (since bucket is public)
CREATE POLICY "Allow public access to search-images bucket" ON storage.objects
FOR SELECT 
USING (bucket_id = 'search-images');

-- Create RLS policy to allow users to delete their own images (optional cleanup)
CREATE POLICY "Allow users to delete their own images" ON storage.objects
FOR DELETE
USING (
  bucket_id = 'search-images' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Create search_results table if it doesn't exist (for workflow integration)
CREATE TABLE IF NOT EXISTS search_results (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  search_id text NOT NULL,
  user_id text NOT NULL DEFAULT 'anonymous',
  query_text text NOT NULL,
  search_type text NOT NULL DEFAULT 'text',
  total_results integer DEFAULT 0,
  database_results integer DEFAULT 0,
  web_results integer DEFAULT 0,
  has_image_analysis boolean DEFAULT false,
  results_data jsonb,
  image_analysis jsonb,
  created_at timestamp with time zone DEFAULT now(),
  
  -- Index for better query performance
  UNIQUE(search_id)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_search_results_user_id ON search_results(user_id);
CREATE INDEX IF NOT EXISTS idx_search_results_created_at ON search_results(created_at);
CREATE INDEX IF NOT EXISTS idx_search_results_search_type ON search_results(search_type);

-- Enable RLS on search_results table
ALTER TABLE search_results ENABLE ROW LEVEL SECURITY;

-- Create RLS policy for search_results (allow inserts, allow users to read their own)
CREATE POLICY "Allow inserts to search_results" ON search_results
FOR INSERT 
WITH CHECK (true);

CREATE POLICY "Allow users to read their own search results" ON search_results
FOR SELECT
USING (user_id = auth.uid()::text OR user_id = 'anonymous');

-- Comment describing the setup
COMMENT ON TABLE search_results IS 'Stores search results from the n8n workflow for analytics and user history';
COMMENT ON BUCKET search_images IS 'Public bucket for storing images during search operations. Images are accessible via public URLs.'; 