import { supabaseThumbnailUrl, thumbnailInlineData } from '../imageInlineData';

const OBJECT = 'https://x.supabase.co/storage/v1/object/public/flat-lay-items/a.png';

describe('thumbnailInlineData', () => {
  it('asks the storage transform for WebP, then falls back to the original without it', async () => {
    const calls: Array<{ url: string; init?: { headers?: Record<string, string> } }> = [];
    const fetchImpl = async (url: string, init?: { headers?: Record<string, string> }) => {
      calls.push({ url, init });
      return { ok: false, status: 500, headers: { get: () => null }, blob: async () => new Blob() };
    };
    expect(await thumbnailInlineData(OBJECT, fetchImpl)).toBeNull();
    expect(calls[0].url).toBe(supabaseThumbnailUrl(OBJECT));
    expect(calls[0].init?.headers?.Accept).toBe('image/webp,image/*');
    expect(calls[1]).toEqual({ url: OBJECT, init: undefined });
  });
});
