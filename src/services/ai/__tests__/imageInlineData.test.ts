import { ORIGINAL_MAX_BASE64_CHARS, supabaseThumbnailUrl, thumbnailInlineData } from '../imageInlineData';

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

describe('size caps', () => {
  class FakeFileReader {
    result: string | null = null;
    onloadend: (() => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    readAsDataURL(blob: { text: string; type: string }) {
      this.result = `data:${blob.type};base64,${Buffer.from(blob.text).toString('base64')}`;
      this.onloadend?.();
    }
  }
  beforeAll(() => {
    (global as any).FileReader = FakeFileReader;
  });
  const respond = (body: string, length?: number) => {
    const blob = jest.fn(async () => ({ text: body, type: 'image/png' }));
    return {
      blob,
      res: {
        ok: true,
        status: 200,
        headers: { get: (h: string) => (h === 'content-type' ? 'image/png' : h === 'content-length' && length !== undefined ? String(length) : null) },
        blob,
      },
    };
  };

  it('skips an oversized original without reading its body when content-length says so', async () => {
    const thumbFail = { ok: false, status: 400, headers: { get: () => null }, blob: async () => new Blob() };
    const original = respond('x', 2_000_000);
    const fetchImpl = jest.fn(async (url: string) => (url.includes('/render/') ? thumbFail : original.res)) as never;
    expect(await thumbnailInlineData(OBJECT, fetchImpl)).toBeNull();
    expect(original.blob).not.toHaveBeenCalled();
  });

  it('skips an original over 400K base64 characters even without content-length', async () => {
    const original = respond('y'.repeat(320_000));
    const fetchImpl = jest.fn(async (url: string) =>
      url.includes('/render/') ? { ok: false, status: 400, headers: { get: () => null }, blob: async () => new Blob() } : original.res,
    ) as never;
    expect(await thumbnailInlineData(OBJECT, fetchImpl)).toBeNull();
    expect(ORIGINAL_MAX_BASE64_CHARS).toBe(400_000);
  });

  it('keeps a small original', async () => {
    const original = respond('small', 5);
    const fetchImpl = jest.fn(async (url: string) =>
      url.includes('/render/') ? { ok: false, status: 400, headers: { get: () => null }, blob: async () => new Blob() } : original.res,
    ) as never;
    expect((await thumbnailInlineData(OBJECT, fetchImpl))?.data).toBe(Buffer.from('small').toString('base64'));
  });
});
