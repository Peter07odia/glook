const mockExpoFetch = jest.fn();
const mockUpload = jest.fn(async () => ({ data: { path: 'u1/img.jpg' }, error: null }));
const mockGetPublicUrl = jest.fn(() => ({ data: { publicUrl: 'https://x.supabase.co/storage/v1/object/public/search-images/u1/img.jpg' } }));
const mockGetSession = jest.fn(async () => ({ data: { session: { access_token: 'test-token' } } }));
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: { getSession: () => mockGetSession() },
    storage: { from: () => ({ upload: mockUpload, getPublicUrl: mockGetPublicUrl }) },
  },
}));
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockExpoFetch(...args) }));
const mockManipulate = jest.fn(async (..._args: unknown[]) => ({ base64: 'bWFuaXB1bGF0ZWQ=', uri: 'file:///small.jpg' }));
jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: (...args: unknown[]) => mockManipulate(...args),
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: jest.fn(async () => 'aGVsbG8='), // base64
  EncodingType: { Base64: 'base64' },
}));

process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon-test';

import { reverseImageSearchService } from '../reverseImageSearchService';
import { Image } from 'react-native';

const lensResponse = (payload: unknown, ok = true) => ({
  ok,
  status: ok ? 200 : 500,
  json: async () => payload,
});

describe('reverseImageSearchService', () => {
  beforeEach(() => {
    mockExpoFetch.mockReset();
    mockUpload.mockClear();
    mockManipulate.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('crops the selected garment before upload and never falls back to a whole-look search on crop failure', async () => {
    jest.spyOn(Image, 'getSize').mockImplementation((_uri, success) => success(1000, 1000));
    const bbox = { x: .2, y: .2, w: .3, h: .4 };
    await reverseImageSearchService.prepareImage('file:///photo.jpg', 'u1', bbox);
    expect(mockManipulate.mock.calls[0][1]).toEqual([{ crop: { originX: 191, originY: 188, width: 318, height: 424 } }]);
    mockUpload.mockClear(); mockManipulate.mockRejectedValueOnce(new Error('crop failed'));
    await expect(reverseImageSearchService.prepareImage('file:///photo.jpg', 'u1', bbox)).rejects.toThrow('crop failed');
    expect(mockUpload).not.toHaveBeenCalled(); expect(mockExpoFetch).not.toHaveBeenCalled();
  });

  it('rejects an invalid selection and a cancelled upload without spending a search', async () => {
    jest.spyOn(Image, 'getSize').mockImplementation((_uri, success) => success(1000, 1000));
    await expect(reverseImageSearchService.prepareImage('file:///photo.jpg', 'u1', { x: .9, y: .2, w: .5, h: .3 })).rejects.toThrow(/clearer area/);
    const controller = new AbortController(); controller.abort();
    await expect(reverseImageSearchService.prepareImage('file:///photo.jpg', 'u1', undefined, controller.signal)).rejects.toThrow(/cancelled/);
    expect(mockUpload).not.toHaveBeenCalled(); expect(mockExpoFetch).not.toHaveBeenCalled();
  });

  it('keeps server limit messages visible instead of replacing them with a generic error', async () => {
    mockExpoFetch.mockResolvedValueOnce(lensResponse({ error: 'Daily limit reached.' }, false));
    await expect(reverseImageSearchService.searchUploadedImage('https://photo')).rejects.toThrow('Daily limit reached.');
  });

  it('downscales, uploads, and maps lens items to SearchResults', async () => {
    mockExpoFetch.mockResolvedValueOnce(lensResponse({
      success: true,
      data: { items: [
        { title: 'Black bomber jacket', price: '$79', priceNumeric: 79, image: 'https://img', url: 'https://www.asos.com/brand/jacket/prd/12345', merchant: 'ASOS', source: 'google_lens', provider: 'serpapi', rating: 4.4, reviewCount: 120 },
      ] },
    }));
    const { results, uploadedImageUrl } = await reverseImageSearchService.searchByImageUri('file:///photo.jpg', 'u1');
    expect(mockManipulate).toHaveBeenCalledWith(
      'file:///photo.jpg',
      [{ resize: { width: 1280 } }],
      expect.objectContaining({ base64: true }),
    );
    expect(mockUpload).toHaveBeenCalled();
    expect(uploadedImageUrl).toContain('search-images');
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Black bomber jacket');
    expect(results[0].url).toBe('https://www.asos.com/brand/jacket/prd/12345');
    expect(results[0].merchant).toBe('ASOS');
    const [calledUrl, calledInit] = mockExpoFetch.mock.calls[0] as [string, { body: string }];
    expect(calledUrl).toContain('/functions/v1/lens-image-search');
    expect(JSON.parse(calledInit.body).imageUrl).toContain('search-images');
  });

  it('throws a friendly error when the function fails', async () => {
    mockExpoFetch.mockResolvedValueOnce(lensResponse({ success: false }, false));
    await expect(reverseImageSearchService.searchByImageUri('file:///p.jpg', 'u1'))
      .rejects.toThrow(/couldn.t search|failed/i);
  });

  it('falls back to the raw file read when the manipulator fails', async () => {
    mockManipulate.mockRejectedValueOnce(new Error('no codec'));
    mockExpoFetch.mockResolvedValueOnce(lensResponse({ success: true, data: { items: [] } }));
    const { results } = await reverseImageSearchService.searchByImageUri('file:///photo.jpg', 'u1');
    expect(results).toEqual([]);
    expect(mockUpload).toHaveBeenCalled();
  });

  it('requires sign-in before uploading anything', async () => {
    await expect(reverseImageSearchService.searchByImageUri('file:///p.jpg', null))
      .rejects.toThrow('Sign in to search with a photo.');
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockExpoFetch).not.toHaveBeenCalled();
  });
});
