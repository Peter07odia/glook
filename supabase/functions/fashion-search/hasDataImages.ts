// HasData serves search thumbnails from files.hasdata.com, which answers 401
// without the API key. The key must never reach the app, so the server copies
// each picture into public Supabase Storage before results are cached or sent.
// Download and upload are injected so this stays runtime-neutral and testable.

export const HASDATA_IMAGE_FOLDER = 'hasdata'
const MAX_IMAGE_BYTES = 2_000_000
const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
}

export interface DownloadedImage {
  bytes: Uint8Array
  contentType: string
}

export interface ImageCopyDeps {
  /** Fetch the private picture with the server's key; null when it fails. */
  download(url: string): Promise<DownloadedImage | null>
  /** Store the bytes at `path` and return their public URL; null when it fails. */
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<string | null>
}

export function isHasDataFileUrl(url?: string | null): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname === 'files.hasdata.com'
  } catch {
    return false
  }
}

/**
 * Storage path for a copied picture. HasData file URLs end in a unique id, so
 * the same picture always lands on the same path and a retry overwrites it.
 */
export function hasDataImagePath(url: string, contentType: string): string | null {
  const extension = EXTENSIONS[contentType.split(';')[0].trim().toLowerCase()]
  if (!extension) return null
  try {
    const segments = new URL(url).pathname.split('/').filter(Boolean)
    const id = (segments[segments.length - 1] || '').replace(/\.[a-z0-9]+$/i, '').replace(/[^A-Za-z0-9_-]/g, '')
    return id.length >= 8 ? `${HASDATA_IMAGE_FOLDER}/${id}.${extension}` : null
  } catch {
    return null
  }
}

export interface ImageCopyResult<T> {
  items: T[]
  copied: number
  dropped: number
}

/**
 * Replace every HasData-hosted `image` with a public copy. A result whose
 * picture cannot be copied is dropped: a card with a blank photo is worse than
 * one card fewer. Results hosted anywhere else pass through untouched.
 */
export async function copyHasDataImages<T extends { image?: string }>(
  items: T[],
  deps: ImageCopyDeps,
  concurrency = 20,
): Promise<ImageCopyResult<T>> {
  const out: Array<T | null> = items.map((item) => (isHasDataFileUrl(item.image) ? null : item))
  const pending = items.map((item, index) => ({ item, index })).filter(({ item }) => isHasDataFileUrl(item.image))
  let copied = 0
  let next = 0

  const worker = async () => {
    while (next < pending.length) {
      const { item, index } = pending[next++]
      try {
        const image = await deps.download(item.image!)
        if (!image || image.bytes.byteLength === 0 || image.bytes.byteLength > MAX_IMAGE_BYTES) continue
        const path = hasDataImagePath(item.image!, image.contentType)
        if (!path) continue
        const publicUrl = await deps.upload(path, image.bytes, image.contentType)
        if (!publicUrl) continue
        out[index] = { ...item, image: publicUrl }
        copied++
      } catch {
        // Leave the slot empty; the result is dropped below.
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker))
  const kept = out.filter((item): item is T => item !== null)
  return { items: kept, copied, dropped: items.length - kept.length }
}
