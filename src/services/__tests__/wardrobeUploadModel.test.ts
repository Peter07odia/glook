import { buildWardrobeUploadMetadata } from '../wardrobeUploadModel';

describe('buildWardrobeUploadMetadata', () => {
  it('uses the stable import ID and actual MIME type for concurrent uploads', () => {
    expect(buildWardrobeUploadMetadata(
      'user-1',
      'summer coat.png',
      { objectId: 'wardrobe-import-abc_123', mimeType: 'image/png' },
    )).toEqual({
      objectPath: 'user-1/wardrobe-import-abc_123.png',
      contentType: 'image/png',
    });
  });

  it('sanitizes object IDs and derives a safe image content type when metadata is missing', () => {
    const metadata = buildWardrobeUploadMetadata(
      'user-1',
      'closet photo.webp',
      { objectId: 'import/with spaces' },
    );

    expect(metadata).toEqual({
      objectPath: 'user-1/import-with-spaces.webp',
      contentType: 'image/webp',
    });
  });

  it('creates distinct legacy object paths when callers do not provide an import ID', () => {
    const first = buildWardrobeUploadMetadata('user-1', 'photo.jpg');
    const second = buildWardrobeUploadMetadata('user-1', 'photo.jpg');

    expect(first.objectPath).not.toBe(second.objectPath);
    expect(first.contentType).toBe('image/jpeg');
  });
});
