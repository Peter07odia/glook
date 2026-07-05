import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { fetch as expoFetch } from 'expo/fetch';
import { supabase } from '../lib/supabase';
import { mapFashionSearchResults } from './search/SerpAPISearchService';
import type { SearchResult } from './search/GoogleSearchService';

// Google Lens has to download and analyze the uploaded photo; a raw camera
// shot (12MP+, several MB) pushes that past the app's patience. Downscale
// before upload so both the upload and the Lens analysis stay fast.
const MAX_UPLOAD_WIDTH = 1280;
// Fresh (never-seen) images take Google Lens 10-25s to analyze — well beyond
// the 30s global timeout baked into the shared supabase fetch wrapper. Call
// the function directly with a longer leash.
const LENS_TIMEOUT_MS = 60_000;

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = globalThis.atob
    ? globalThis.atob(base64)
    : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function readDownscaledBase64(localUri: string): Promise<string> {
  try {
    const manipulated = await manipulateAsync(
      localUri,
      [{ resize: { width: MAX_UPLOAD_WIDTH } }],
      { compress: 0.8, format: SaveFormat.JPEG, base64: true },
    );
    if (manipulated.base64) return manipulated.base64;
  } catch {
    // Fall through to the raw file read; a manipulator failure should never
    // block the search outright.
  }
  return FileSystem.readAsStringAsync(localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
}

class ReverseImageSearchService {
  /** Upload a local photo to the public search-images bucket and find
   *  shoppable matches via Google Lens. */
  async searchByImageUri(
    localUri: string,
    userId: string | null,
  ): Promise<{ results: SearchResult[]; uploadedImageUrl: string }> {
    // Storage RLS only allows authenticated inserts on search-images; bail out
    // before uploading so signed-out attempts never create orphaned objects.
    if (!userId) {
      throw new Error('Sign in to search with a photo.');
    }
    const base64 = await readDownscaledBase64(localUri);
    const bytes = base64ToUint8Array(base64);
    const fileName = `${userId}/reverse-${Date.now()}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from('search-images')
      .upload(fileName, bytes, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
    if (uploadError) {
      throw new Error("We couldn't upload that photo. Please try again.");
    }

    const { data: publicUrlData } = supabase.storage
      .from('search-images')
      .getPublicUrl(fileName);
    const uploadedImageUrl = publicUrlData.publicUrl;

    const data = await this.invokeLensSearch(uploadedImageUrl);
    if (!data || data.success === false) {
      throw new Error("We couldn't search with that image. Please try another photo.");
    }

    const items = (Array.isArray(data?.data?.items) ? data.data.items : []) as Array<Record<string, unknown>>;
    return {
      results: mapFashionSearchResults(items, 'reverse image search'),
      uploadedImageUrl,
    };
  }

  /** Calls lens-image-search directly (not through supabase.functions.invoke,
   *  whose shared fetch wrapper enforces a 30s timeout — too short for Lens
   *  analysis of a never-seen image). */
  private async invokeLensSearch(
    imageUrl: string,
  ): Promise<{ success?: boolean; data?: { items?: unknown[] } } | null> {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData?.session;
    const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!session || !baseUrl || !anonKey) return null;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), LENS_TIMEOUT_MS);
    try {
      const response = await expoFetch(`${baseUrl}/functions/v1/lens-image-search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: anonKey,
        },
        body: JSON.stringify({ imageUrl, limit: 24 }),
        signal: controller.signal,
      });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const reverseImageSearchService = new ReverseImageSearchService();
