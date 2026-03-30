-- Fix flat-lay storage bucket permissions for edge-function uploads.
-- The flat-lay edge function writes with the service role client and needs
-- explicit insert/update/delete policies on storage.objects for this bucket.

INSERT INTO storage.buckets (id, name, public, allowed_mime_types)
VALUES (
  'flat-lay-items',
  'flat-lay-items',
  true,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Allow authenticated users to read flat lay images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anonymous users to read flat lay images" ON storage.objects;
DROP POLICY IF EXISTS "Allow service role to manage flat lay images" ON storage.objects;
DROP POLICY IF EXISTS "Allow service role to read flat lay images" ON storage.objects;
DROP POLICY IF EXISTS "Allow service role to insert flat lay images" ON storage.objects;
DROP POLICY IF EXISTS "Allow service role to update flat lay images" ON storage.objects;
DROP POLICY IF EXISTS "Allow service role to delete flat lay images" ON storage.objects;

CREATE POLICY "Allow authenticated users to read flat lay images" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'flat-lay-items');

CREATE POLICY "Allow anonymous users to read flat lay images" ON storage.objects
FOR SELECT TO anon
USING (bucket_id = 'flat-lay-items');

CREATE POLICY "Allow service role to read flat lay images" ON storage.objects
FOR SELECT TO service_role
USING (bucket_id = 'flat-lay-items');

CREATE POLICY "Allow service role to insert flat lay images" ON storage.objects
FOR INSERT TO service_role
WITH CHECK (bucket_id = 'flat-lay-items');

CREATE POLICY "Allow service role to update flat lay images" ON storage.objects
FOR UPDATE TO service_role
USING (bucket_id = 'flat-lay-items')
WITH CHECK (bucket_id = 'flat-lay-items');

CREATE POLICY "Allow service role to delete flat lay images" ON storage.objects
FOR DELETE TO service_role
USING (bucket_id = 'flat-lay-items');
