/**
 * Rewrites a Supabase Storage public object URL to use the image
 * transformation endpoint, so thumbnails download a resized/compressed
 * version instead of the full-resolution original.
 *
 * Both width and height are required and resize=cover is always applied,
 * matching contentFit="cover" on the <Image> that will render it. Passing
 * only a width lets Supabase preserve the source aspect ratio, which for a
 * tall source image (e.g. a full-body try-on shot ~1:5) produces a thin
 * sliver that then gets cropped a second time — cutting into faces/necklines
 * instead of showing a centered subject.
 *
 * Falls back to the original URL for any URL that isn't a recognized
 * Supabase Storage public object URL (e.g. third-party CDNs).
 */
export function toThumbnailUrl(
  url: string | null | undefined,
  width: number,
  height: number,
  quality: number = 75
): string | null {
  if (!url) return null;

  const marker = '/storage/v1/object/public/';
  const markerIndex = url.indexOf(marker);
  if (markerIndex === -1) return url;

  const rewritten =
    url.slice(0, markerIndex) +
    '/storage/v1/render/image/public/' +
    url.slice(markerIndex + marker.length);

  const separator = rewritten.includes('?') ? '&' : '?';
  return `${rewritten}${separator}width=${width}&height=${height}&resize=cover&quality=${quality}`;
}
