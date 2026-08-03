export interface WardrobeUploadOptions {
  objectId?: string;
  mimeType?: string;
  width?: number;
  height?: number;
}

export interface WardrobeUploadMetadata {
  objectPath: string;
  contentType: string;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const safeSegment = (value: string): string => (
  value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
);

const fileExtension = (fileName: string): string => {
  const candidate = fileName.split('.').pop()?.toLowerCase();
  return candidate && MIME_BY_EXTENSION[candidate] ? candidate : 'jpg';
};

export const buildWardrobeUploadMetadata = (
  userId: string,
  fileName: string,
  options: WardrobeUploadOptions = {},
): WardrobeUploadMetadata => {
  const extension = fileExtension(fileName);
  const generatedId = `user-item-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const objectId = safeSegment(options.objectId || generatedId) || generatedId;
  const contentType = options.mimeType?.startsWith('image/')
    ? options.mimeType
    : MIME_BY_EXTENSION[extension];

  return {
    objectPath: `${userId}/${objectId}.${extension}`,
    contentType,
  };
};
