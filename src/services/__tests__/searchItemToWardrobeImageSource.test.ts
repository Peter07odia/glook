const mockGetSession = jest.fn();
const mockStorageFrom = jest.fn();
const mockUpload = jest.fn();
const mockGetPublicUrl = jest.fn();
const mockPrepareWardrobeImageUpload = jest.fn();

jest.mock('../../lib/supabase', () => ({
  getCurrentUser: jest.fn(),
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
    storage: {
      from: (...args: unknown[]) => mockStorageFrom(...args),
    },
    from: jest.fn(),
  },
}));

jest.mock('../../lib/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

jest.mock('../itemCategorizationService', () => ({
  itemCategorizationService: {},
}));

jest.mock('../garmentPreparationService', () => ({
  garmentPreparationService: {},
}));

jest.mock('../wardrobeImageUploadPreparation', () => ({
  EMERGENCY_WARDROBE_UPLOAD_BYTES: 900_000,
  prepareWardrobeImageUpload: (...args: unknown[]) => mockPrepareWardrobeImageUpload(...args),
}));

import { searchItemToWardrobeService } from '../searchItemToWardrobeService';

describe('searchItemToWardrobeService try-on image sources', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'token',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: 'user-1' },
        },
      },
      error: null,
    });
    mockStorageFrom.mockReturnValue({
      upload: mockUpload,
      getPublicUrl: mockGetPublicUrl,
    });
    mockUpload.mockResolvedValue({ data: { path: 'tryon-source-item-1.png' }, error: null });
    mockGetPublicUrl.mockReturnValue({
      data: { publicUrl: 'https://jiwiclemrwjojoewmcnc.supabase.co/storage/v1/object/public/search-images/tryon-source-item-1.png' },
    });
    mockPrepareWardrobeImageUpload.mockResolvedValue({
      bytes: new Uint8Array(4),
      fileName: 'photo.jpg',
      contentType: 'image/jpeg',
      optimized: false,
      originalByteLength: 4,
    });
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      headers: {
        get: jest.fn((name: string) => name.toLowerCase() === 'content-type' ? 'image/png' : null),
      },
      arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(4)),
    });
    (global as any).fetch = mockFetch;
    (globalThis as any).fetch = mockFetch;
  });

  it('returns Supabase storage URLs without mirroring', async () => {
    const supabaseUrl = 'https://jiwiclemrwjojoewmcnc.supabase.co/storage/v1/object/public/search-images/item.png';

    const result = await searchItemToWardrobeService.ensureTryOnImageUrl(supabaseUrl, 'item-1');

    expect(result).toBe(supabaseUrl);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('mirrors external image URLs to Supabase before try-on', async () => {
    const uploadSpy = jest
      .spyOn(searchItemToWardrobeService as any, 'uploadImageToStorage')
      .mockResolvedValue('https://jiwiclemrwjojoewmcnc.supabase.co/storage/v1/object/public/search-images/tryon-source-item-1.png');

    const result = await searchItemToWardrobeService.ensureTryOnImageUrl(
      'https://www.express.com/image/upload/product.png',
      'item-1',
    );

    expect(result).toBe('https://jiwiclemrwjojoewmcnc.supabase.co/storage/v1/object/public/search-images/tryon-source-item-1.png');
    expect(uploadSpy).toHaveBeenCalledWith(
      'https://www.express.com/image/upload/product.png',
      'tryon-source-item-1',
    );
  });

  it('returns null when an external image cannot be mirrored', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      headers: { get: jest.fn() },
    });
    (global as any).fetch = mockFetch;
    (globalThis as any).fetch = mockFetch;
    jest
      .spyOn(searchItemToWardrobeService as any, 'uploadImageToStorage')
      .mockResolvedValue(null);

    await expect(
      searchItemToWardrobeService.ensureTryOnImageUrl('https://www.express.com/broken.png', 'item-1'),
    ).resolves.toBeNull();
  });

  it('recompresses and retries a wardrobe upload after a storage 413', async () => {
    mockPrepareWardrobeImageUpload
      .mockResolvedValueOnce({
        bytes: new Uint8Array(1_600_000),
        fileName: 'camera.jpg',
        contentType: 'image/jpeg',
        optimized: true,
        originalByteLength: 8_000_000,
      })
      .mockResolvedValueOnce({
        bytes: new Uint8Array(800_000),
        fileName: 'camera.jpg',
        contentType: 'image/jpeg',
        optimized: true,
        originalByteLength: 8_000_000,
      });
    mockUpload
      .mockResolvedValueOnce({
        data: null,
        error: { statusCode: 413, message: 'The object exceeded the maximum allowed size' },
      })
      .mockResolvedValueOnce({ data: { path: 'user-1/import-1.jpg' }, error: null });

    const result = await searchItemToWardrobeService.uploadLocalImageToStorage(
      'file://camera.png',
      'camera.png',
      { objectId: 'import-1', mimeType: 'image/png', width: 4000, height: 5000 },
    );

    expect(result).toContain('tryon-source-item-1.png');
    expect(mockPrepareWardrobeImageUpload).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ imageUri: 'file://camera.png', width: 4000, height: 5000 }),
      900_000,
    );
    expect(mockUpload).toHaveBeenCalledTimes(2);
    expect(mockUpload.mock.calls[1][1]).toHaveLength(800_000);
  });
});
