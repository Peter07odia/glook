import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { fetch as expoFetch } from 'expo/fetch';
import { supabase } from '../lib/supabase';
import { mapFashionSearchResults } from './search/SerpAPISearchService';
import type { SearchResult } from './search/GoogleSearchService';
import { Image } from 'react-native';
import type { HotspotBbox } from './hotspotModel';
import { normalizedBboxToCrop } from './hotspotSelectionGeometry';
import { isFinderShoppingCandidate } from './finderProductDetailsService';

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

async function readDownscaledBase64(localUri: string, width = MAX_UPLOAD_WIDTH): Promise<string> {
  try {
    const manipulated = await manipulateAsync(
      localUri,
      [{ resize: { width } }],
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
  async prepareImage(
    localUri: string,
    userId: string | null,
    bbox?: HotspotBbox,
    signal?: AbortSignal,
  ): Promise<{ uploadedImageUrl: string; localUri: string }> {
    // Storage RLS only allows authenticated inserts on search-images; bail out
    // before uploading so signed-out attempts never create orphaned objects.
    if (!userId) {
      throw new Error('Sign in to search with a photo.');
    }
    if (signal?.aborted) throw new Error('Photo search cancelled');
    let uploadWidth = MAX_UPLOAD_WIDTH;
    if (bbox) {
      // A crop failure must never silently search the entire outfit instead.
      const size = await new Promise<{ width: number; height: number }>((resolve, reject) =>
        Image.getSize(localUri, (width, height) => resolve({ width, height }), reject));
      if (![bbox.x, bbox.y, bbox.w, bbox.h, size.width, size.height].every(Number.isFinite)
        || bbox.x < 0 || bbox.y < 0 || bbox.w <= 0 || bbox.h <= 0 || bbox.x + bbox.w > 1.001 || bbox.y + bbox.h > 1.001
        || size.width <= 0 || size.height <= 0) throw new Error('Select a clearer area of the photo.');
      const crop = normalizedBboxToCrop(bbox, size, .03);
      uploadWidth = Math.min(MAX_UPLOAD_WIDTH, crop.width);
      const cropped = await manipulateAsync(localUri, [{ crop }], { compress: .9, format: SaveFormat.JPEG });
      localUri = cropped.uri;
    }
    const base64 = await readDownscaledBase64(localUri, uploadWidth);
    if (signal?.aborted) throw new Error('Photo search cancelled');
    const bytes = base64ToUint8Array(base64);
    const fileName = `${userId}/reverse-${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;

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

    if (signal?.aborted) throw new Error('Photo search cancelled');
    return { uploadedImageUrl, localUri };
  }

  async searchByImageUri(localUri: string, userId: string | null): Promise<{ results: SearchResult[]; uploadedImageUrl: string }> {
    const { uploadedImageUrl } = await this.prepareImage(localUri, userId);
    return { uploadedImageUrl, results: await this.searchUploadedImage(uploadedImageUrl) };
  }

  async searchUploadedImage(uploadedImageUrl: string, signal?: AbortSignal): Promise<SearchResult[]> {
    const data = await this.invokeLensSearch(uploadedImageUrl, signal);
    if (!data || data.success === false) {
      throw new Error("We couldn't search with that image. Please try another photo.");
    }

    const items = (Array.isArray(data?.data?.items) ? data.data.items : []) as Array<Record<string, unknown>>;
    return mapFashionSearchResults(items, 'reverse image search').filter(isFinderShoppingCandidate);
  }

  /** Calls lens-image-search directly (not through supabase.functions.invoke,
   *  whose shared fetch wrapper enforces a 30s timeout — too short for Lens
   *  analysis of a never-seen image). */
  private async invokeLensSearch(
    imageUrl: string,
    signal?: AbortSignal,
  ): Promise<{ success?: boolean; data?: { items?: unknown[] } } | null> {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData?.session;
    const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!session || !baseUrl || !anonKey) return null;

    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort);
    if (signal?.aborted) controller.abort();
    const timeout = setTimeout(() => controller.abort(), LENS_TIMEOUT_MS);
    try {
      if (controller.signal.aborted) throw new Error('Photo search cancelled');
      const response = await expoFetch(`${baseUrl}/functions/v1/lens-image-search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: anonKey,
        },
        body: JSON.stringify({ imageUrl, limit: 80 }),
        signal: controller.signal,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || "We couldn't search with that image. Please try again.");
      return payload;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }
}

export const reverseImageSearchService = new ReverseImageSearchService();
