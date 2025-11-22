/* Migration: Add flat lay conversion fields to fashion_items table
   Created: 2025-09-27
   Purpose: Support automatic flat lay conversion workflow for virtual try-on */

-- Add flat lay conversion fields to fashion_items table
ALTER TABLE fashion_items
ADD COLUMN IF NOT EXISTS flat_lay_url TEXT,
ADD COLUMN IF NOT EXISTS flat_lay_processing_status VARCHAR(20) DEFAULT 'pending',
ADD COLUMN IF NOT EXISTS flat_lay_metadata JSONB;

-- Add index for efficient flat lay status queries
CREATE INDEX IF NOT EXISTS idx_fashion_items_flat_lay_status
ON fashion_items (flat_lay_processing_status);

-- Add index for items with flat lay URLs (for try-on screen queries)
CREATE INDEX IF NOT EXISTS idx_fashion_items_flat_lay_url
ON fashion_items (flat_lay_url)
WHERE flat_lay_url IS NOT NULL;

-- Add constraint to ensure valid processing status values
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_flat_lay_processing_status'
          AND conrelid = 'fashion_items'::regclass
    ) THEN
        ALTER TABLE fashion_items
        ADD CONSTRAINT chk_flat_lay_processing_status
        CHECK (flat_lay_processing_status IN ('pending', 'processing', 'completed', 'failed'));
    END IF;
END
$$;

-- Create storage bucket for flat lay images
INSERT INTO storage.buckets (id, name, public)
VALUES ('flat-lay-items', 'flat-lay-items', true)
ON CONFLICT (id) DO NOTHING;

-- Set up RLS policies for flat-lay-items bucket
-- Allow authenticated users to read all flat lay images
CREATE POLICY IF NOT EXISTS "Allow authenticated users to read flat lay images"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'flat-lay-items');

-- Allow service role to manage flat lay images (for Edge Function)
CREATE POLICY IF NOT EXISTS "Allow service role to manage flat lay images"
ON storage.objects FOR ALL
TO service_role
USING (bucket_id = 'flat-lay-items');

-- Allow anonymous users to read flat lay images (for public access)
CREATE POLICY IF NOT EXISTS "Allow anonymous users to read flat lay images"
ON storage.objects FOR SELECT
TO anon
USING (bucket_id = 'flat-lay-items');

-- Update fashion_items RLS policies to include flat lay fields
-- (Existing policies should already cover these fields, but adding explicit coverage)

-- Add comment explaining the flat lay workflow
COMMENT ON COLUMN fashion_items.flat_lay_url IS 'URL to the flat lay converted version of the item image for virtual try-on';
COMMENT ON COLUMN fashion_items.flat_lay_processing_status IS 'Status of flat lay conversion: pending, processing, completed, failed';
COMMENT ON COLUMN fashion_items.flat_lay_metadata IS 'Processing metadata including AI model info, prompt used, processing time, etc.';