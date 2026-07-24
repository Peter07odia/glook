import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const BUCKET = 'tryon-scenes';
const SCENE_IDS = [
  'soho-street',
  'paris-cafe',
  'dumbo-cobblestone',
  'hotel-staircase',
  'boutique-street',
  'private-jet',
  'santorini-steps',
  'beach-boardwalk',
  'amalfi-terrace',
  'desert-palms',
  'flower-field',
  'neon-crossing',
  'rooftop-bar',
  'museum-steps',
];

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('EXPO_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: buckets, error: listError } = await supabase.storage.listBuckets();
if (listError) throw listError;

if (buckets?.some((bucket) => bucket.id === BUCKET)) {
  const { error } = await supabase.storage.updateBucket(BUCKET, {
    public: true,
    allowedMimeTypes: ['image/png'],
    fileSizeLimit: 12 * 1024 * 1024,
  });
  if (error) throw error;
} else {
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: true,
    allowedMimeTypes: ['image/png'],
    fileSizeLimit: 12 * 1024 * 1024,
  });
  if (error) throw error;
}

for (const sceneId of SCENE_IDS) {
  const file = await readFile(join('output', 'imagegen', 'tryon-scenes', 'final', `${sceneId}.png`));
  const { error } = await supabase.storage.from(BUCKET).upload(`${sceneId}.png`, file, {
    contentType: 'image/png',
    cacheControl: '31536000',
    upsert: true,
  });
  if (error) throw new Error(`${sceneId}: ${error.message}`);
}

for (const sceneId of SCENE_IDS) {
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(`${sceneId}.png`);
  const response = await fetch(data.publicUrl, { method: 'HEAD' });
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.startsWith('image/')) {
    throw new Error(`${sceneId}: public plate verification failed (${response.status}, ${contentType})`);
  }
}

console.log(`Uploaded and verified ${SCENE_IDS.length} public fixed scene plates.`);
