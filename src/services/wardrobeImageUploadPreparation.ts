import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

export const MAX_WARDROBE_UPLOAD_BYTES = 2_500_000;
export const EMERGENCY_WARDROBE_UPLOAD_BYTES = 900_000;
const MAX_SOURCE_DIMENSION = 2400;

const COMPRESSION_PROFILES = [
  { width: 2048, compress: 0.82 },
  { width: 1600, compress: 0.72 },
  { width: 1280, compress: 0.62 },
  { width: 1024, compress: 0.5 },
] as const;

export interface WardrobeImagePreparationInput {
  imageUri: string;
  fileName: string;
  mimeType?: string;
  width?: number;
  height?: number;
}

export interface PreparedWardrobeImageUpload {
  bytes: Uint8Array;
  fileName: string;
  contentType?: string;
  optimized: boolean;
  originalByteLength: number;
}

const isLocalImageUri = (uri: string): boolean => /^(file|content):\/\//i.test(uri);

const jpegFileName = (fileName: string): string => {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '').trim();
  return `${withoutExtension || 'wardrobe-item'}.jpg`;
};

const readBytes = async (uri: string): Promise<{ bytes: Uint8Array; contentType?: string }> => {
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error(`Failed to read local image: ${response.status}`);
  }
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') || undefined,
  };
};

/**
 * Keep wardrobe uploads small enough for both Supabase Storage and the
 * downstream 8 MB Gemini proxy body after base64 encoding. The first profile
 * preserves label detail; smaller profiles are only used when still needed.
 */
export async function prepareWardrobeImageUpload(
  input: WardrobeImagePreparationInput,
  maxBytes = MAX_WARDROBE_UPLOAD_BYTES,
): Promise<PreparedWardrobeImageUpload> {
  const original = await readBytes(input.imageUri);
  const largestDimension = Math.max(input.width || 0, input.height || 0);
  const needsOptimization = original.bytes.length > maxBytes
    || largestDimension > MAX_SOURCE_DIMENSION;

  if (!needsOptimization || !isLocalImageUri(input.imageUri)) {
    return {
      bytes: original.bytes,
      fileName: input.fileName,
      contentType: input.mimeType || original.contentType,
      optimized: false,
      originalByteLength: original.bytes.length,
    };
  }

  let smallest: { bytes: Uint8Array; fileName: string; contentType: string } | null = null;

  for (const profile of COMPRESSION_PROFILES) {
    try {
      const resizeAction = input.width && input.height
        ? Math.max(input.width, input.height) > profile.width
          ? input.width >= input.height
            ? { resize: { width: profile.width } }
            : { resize: { height: profile.width } }
          : null
        : { resize: { width: profile.width } };
      const result = await manipulateAsync(
        input.imageUri,
        resizeAction ? [resizeAction] : [],
        { compress: profile.compress, format: SaveFormat.JPEG },
      );
      const prepared = await readBytes(result.uri);
      const candidate = {
        bytes: prepared.bytes,
        fileName: jpegFileName(input.fileName),
        contentType: 'image/jpeg',
      };
      if (!smallest || candidate.bytes.length < smallest.bytes.length) smallest = candidate;
      if (candidate.bytes.length <= maxBytes) break;
    } catch {
      // Try the next profile; the original bytes remain a safe final fallback.
    }
  }

  if (!smallest) {
    return {
      bytes: original.bytes,
      fileName: input.fileName,
      contentType: input.mimeType || original.contentType,
      optimized: false,
      originalByteLength: original.bytes.length,
    };
  }

  return {
    ...smallest,
    optimized: true,
    originalByteLength: original.bytes.length,
  };
}
