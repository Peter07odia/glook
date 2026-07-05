const mockInvoke = jest.fn();
const mockUpload = jest.fn(async () => ({ data: { path: 'u1/img.jpg' }, error: null }));
const mockGetPublicUrl = jest.fn(() => ({ data: { publicUrl: 'https://x.supabase.co/storage/v1/object/public/search-images/u1/img.jpg' } }));
jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
    storage: { from: () => ({ upload: mockUpload, getPublicUrl: mockGetPublicUrl }) },
  },
}));
jest.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: jest.fn(async () => 'aGVsbG8='), // base64
  EncodingType: { Base64: 'base64' },
}));

import { reverseImageSearchService } from '../reverseImageSearchService';

describe('reverseImageSearchService', () => {
  beforeEach(() => { mockInvoke.mockReset(); mockUpload.mockClear(); });

  it('uploads the image and maps lens items to SearchResults', async () => {
    mockInvoke.mockResolvedValueOnce({
      data: { success: true, data: { items: [
        { title: 'Black bomber jacket', price: '$79', priceNumeric: 79, image: 'https://img', url: 'https://shop/item', merchant: 'ASOS', source: 'google_lens', provider: 'serpapi', rating: 4.4, reviewCount: 120 },
      ] } },
      error: null,
    });
    const { results, uploadedImageUrl } = await reverseImageSearchService.searchByImageUri('file:///photo.jpg', 'u1');
    expect(uploadedImageUrl).toContain('search-images');
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Black bomber jacket');
    expect(results[0].url).toBe('https://shop/item');
    expect(results[0].merchant).toBe('ASOS');
    expect(mockInvoke).toHaveBeenCalledWith('lens-image-search', expect.objectContaining({
      body: expect.objectContaining({ imageUrl: expect.stringContaining('search-images') }),
    }));
  });

  it('throws a friendly error when the function fails', async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    await expect(reverseImageSearchService.searchByImageUri('file:///p.jpg', 'u1'))
      .rejects.toThrow(/couldn.t search|failed/i);
  });

  it('requires sign-in before uploading anything', async () => {
    await expect(reverseImageSearchService.searchByImageUri('file:///p.jpg', null))
      .rejects.toThrow('Sign in to search with a photo.');
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});
