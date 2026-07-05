import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '../lib/supabase';
import { mapFashionSearchResults } from './search/SerpAPISearchService';
import type { SearchResult } from './search/GoogleSearchService';

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = globalThis.atob
    ? globalThis.atob(base64)
    : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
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
    const base64 = await FileSystem.readAsStringAsync(localUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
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

    const { data, error } = await supabase.functions.invoke('lens-image-search', {
      body: { imageUrl: uploadedImageUrl, limit: 24 },
    });
    if (error || !data || data.success === false) {
      throw new Error("We couldn't search with that image. Please try another photo.");
    }

    const items = Array.isArray(data?.data?.items) ? data.data.items : [];
    return {
      results: mapFashionSearchResults(items, 'reverse image search'),
      uploadedImageUrl,
    };
  }
}

export const reverseImageSearchService = new ReverseImageSearchService();
