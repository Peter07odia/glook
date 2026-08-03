const mockManipulateAsync = jest.fn();

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: (...args: unknown[]) => mockManipulateAsync(...args),
  SaveFormat: { JPEG: 'jpeg' },
}));

import {
  MAX_WARDROBE_UPLOAD_BYTES,
  prepareWardrobeImageUpload,
} from '../wardrobeImageUploadPreparation';

const imageResponse = (byteLength: number, contentType = 'image/png') => ({
  ok: true,
  status: 200,
  headers: {
    get: jest.fn((name: string) => name.toLowerCase() === 'content-type' ? contentType : null),
  },
  arrayBuffer: jest.fn().mockResolvedValue(new Uint8Array(byteLength).buffer),
});

describe('prepareWardrobeImageUpload', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('keeps an already-small image unchanged', async () => {
    (global as any).fetch = jest.fn().mockResolvedValue(imageResponse(800_000, 'image/jpeg'));

    const result = await prepareWardrobeImageUpload({
      imageUri: 'file://small.jpg',
      fileName: 'small.jpg',
      mimeType: 'image/jpeg',
      width: 1400,
      height: 1800,
    });

    expect(result).toMatchObject({
      fileName: 'small.jpg',
      contentType: 'image/jpeg',
      optimized: false,
      originalByteLength: 800_000,
    });
    expect(result.bytes).toHaveLength(800_000);
    expect(mockManipulateAsync).not.toHaveBeenCalled();
  });

  it('resizes and converts an oversized portrait image to bounded JPEG bytes', async () => {
    (global as any).fetch = jest.fn()
      .mockResolvedValueOnce(imageResponse(MAX_WARDROBE_UPLOAD_BYTES + 500_000))
      .mockResolvedValueOnce(imageResponse(1_200_000, 'image/jpeg'));
    mockManipulateAsync.mockResolvedValue({ uri: 'file://optimized.jpg' });

    const result = await prepareWardrobeImageUpload({
      imageUri: 'file://camera.png',
      fileName: 'camera.png',
      mimeType: 'image/png',
      width: 3000,
      height: 4000,
    });

    expect(mockManipulateAsync).toHaveBeenCalledWith(
      'file://camera.png',
      [{ resize: { height: 2048 } }],
      { compress: 0.82, format: 'jpeg' },
    );
    expect(result).toMatchObject({
      fileName: 'camera.jpg',
      contentType: 'image/jpeg',
      optimized: true,
      originalByteLength: MAX_WARDROBE_UPLOAD_BYTES + 500_000,
    });
    expect(result.bytes).toHaveLength(1_200_000);
  });

  it('uses a smaller profile when the first conversion remains too large', async () => {
    (global as any).fetch = jest.fn()
      .mockResolvedValueOnce(imageResponse(6_000_000))
      .mockResolvedValueOnce(imageResponse(3_000_000, 'image/jpeg'))
      .mockResolvedValueOnce(imageResponse(1_900_000, 'image/jpeg'));
    mockManipulateAsync
      .mockResolvedValueOnce({ uri: 'file://optimized-2048.jpg' })
      .mockResolvedValueOnce({ uri: 'file://optimized-1600.jpg' });

    const result = await prepareWardrobeImageUpload({
      imageUri: 'file://large.jpg',
      fileName: 'large.jpg',
      width: 4200,
      height: 2800,
    });

    expect(mockManipulateAsync).toHaveBeenNthCalledWith(
      2,
      'file://large.jpg',
      [{ resize: { width: 1600 } }],
      { compress: 0.72, format: 'jpeg' },
    );
    expect(result.bytes).toHaveLength(1_900_000);
    expect(result.optimized).toBe(true);
  });
});
