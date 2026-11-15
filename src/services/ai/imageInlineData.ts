/**
 * Remote image → Gemini inline_data, React Native compatible (fetch + blob +
 * FileReader; no DOM APIs). Shared by add-item vision, the planner's photo
 * judge and the photo re-tag backfill.
 */

export interface InlineImage {
  data: string;
  mimeType: string;
}

type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  blob(): Promise<Blob>;
}>;

const PUBLIC_OBJECT = '/storage/v1/object/public/';
const PUBLIC_RENDER = '/storage/v1/render/image/public/';

/** Base64 characters above which a thumbnail is not sent. */
export const MAX_INLINE_BASE64_CHARS = 1_000_000;
/** Tighter cap for the original-image fallback: an oversized original is skipped. */
export const ORIGINAL_MAX_BASE64_CHARS = 400_000;

/** Base64 length of a byte count. */
const base64Chars = (bytes: number) => Math.ceil(bytes / 3) * 4;

/**
 * A small thumbnail of a Supabase storage public URL through the storage
 * image transform; any other URL is returned unchanged.
 */
export function supabaseThumbnailUrl(url: string, opts: { width?: number; quality?: number } = {}): string {
  if (!url.includes(PUBLIC_OBJECT)) return url;
  const width = opts.width ?? 256;
  const quality = opts.quality ?? 60;
  const rendered = url.replace(PUBLIC_OBJECT, PUBLIC_RENDER);
  return `${rendered}${rendered.includes('?') ? '&' : '?'}width=${width}&quality=${quality}`;
}

/**
 * Fetches an image and returns it as base64 inline data. Throws on a non-2xx
 * response or a non-image body, so an error page is never sent as a photo.
 */
export async function fetchImageAsInlineData(
  url: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  init?: { headers?: Record<string, string> },
  maxBase64Chars?: number,
): Promise<InlineImage> {
  const response = init ? await fetchImpl(url, init) : await fetchImpl(url);
  if (!response.ok) throw new Error(`Failed to fetch image: ${response.status}`);
  const contentType = (response.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
  // Error pages are text or JSON; a generic binary type from a CDN is still sent as a JPEG.
  if (contentType.startsWith('text/') || contentType.includes('json')) {
    throw new Error(`Fetched file is not an image: ${contentType}`);
  }
  const mimeType = contentType.startsWith('image/') ? contentType : 'image/jpeg';
  // Refuse an oversized image before reading its body when the server says how big it is.
  const length = Number(response.headers.get('content-length'));
  if (maxBase64Chars !== undefined && Number.isFinite(length) && length > 0 && base64Chars(length) > maxBase64Chars) {
    throw new Error(`Image too large to send: ${length} bytes`);
  }
  const blob = await response.blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result.split(',')[1] ?? '');
      else reject(new Error('Failed to convert image to base64'));
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  if (!data) throw new Error('Image was empty');
  if (maxBase64Chars !== undefined && data.length > maxBase64Chars) throw new Error('Image too large to send');
  return { data, mimeType };
}

/**
 * The thumbnail as inline data; the original when the transform fails; null
 * when neither loads or the image is too large to send.
 */
export async function thumbnailInlineData(url: string, fetchImpl?: FetchLike): Promise<InlineImage | null> {
  const thumb = supabaseThumbnailUrl(url);
  const attempts = thumb === url ? [url] : [thumb, url];
  for (const attempt of attempts) {
    try {
      // The storage transform returns WebP (~5KB) only when asked; otherwise a full-size PNG.
      const init = attempt.includes(PUBLIC_RENDER) ? { headers: { Accept: 'image/webp,image/*' } } : undefined;
      const cap = attempt === url ? ORIGINAL_MAX_BASE64_CHARS : MAX_INLINE_BASE64_CHARS;
      return await fetchImageAsInlineData(attempt, fetchImpl, init, cap);
    } catch {
      // try the next source
    }
  }
  return null;
}
