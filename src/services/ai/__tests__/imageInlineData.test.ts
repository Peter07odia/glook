import { fetchImageAsInlineData, supabaseThumbnailUrl, thumbnailInlineData } from '../imageInlineData';

const PUBLIC = 'https://abc.supabase.co/storage/v1/object/public/wardrobe/u1/flat.png';

class FakeFileReader {
  result: string | null = null;
  onloadend: (() => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  readAsDataURL(blob: { text: string; type: string }) {
    this.result = `data:${blob.type};base64,${Buffer.from(blob.text).toString('base64')}`;
    this.onloadend?.();
  }
}

const fakeFetch = (routes: Record<string, { status: number; body?: string; type?: string }>) =>
  jest.fn(async (url: string) => {
    const r = routes[url] ?? { status: 404 };
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: () => r.type ?? 'image/jpeg' },
      blob: async () => ({ text: r.body ?? '', type: r.type ?? 'image/jpeg' }),
    };
  });

beforeAll(() => {
  (global as any).FileReader = FakeFileReader;
});

describe('supabaseThumbnailUrl', () => {
  test('routes a public storage URL through the image transform', () => {
    expect(supabaseThumbnailUrl(PUBLIC)).toBe(
      'https://abc.supabase.co/storage/v1/render/image/public/wardrobe/u1/flat.png?width=256&quality=60',
    );
  });

  test('keeps an existing query string', () => {
    expect(supabaseThumbnailUrl(`${PUBLIC}?v=2`)).toBe(
      'https://abc.supabase.co/storage/v1/render/image/public/wardrobe/u1/flat.png?v=2&width=256&quality=60',
    );
  });

  test('leaves other URLs unchanged', () => {
    expect(supabaseThumbnailUrl('https://shop.test/a.jpg')).toBe('https://shop.test/a.jpg');
  });
});

describe('fetchImageAsInlineData', () => {
  test('returns base64 data and the mime type', async () => {
    const fetchImpl = fakeFetch({ 'https://x.test/a.png': { status: 200, body: 'png-bytes', type: 'image/png' } });
    await expect(fetchImageAsInlineData('https://x.test/a.png', fetchImpl as never)).resolves.toEqual({
      data: Buffer.from('png-bytes').toString('base64'),
      mimeType: 'image/png',
    });
  });

  test('throws on a non-2xx response, so an error body is never sent as an image', async () => {
    const fetchImpl = fakeFetch({ 'https://x.test/a.png': { status: 404, body: '{"error":"not found"}', type: 'application/json' } });
    await expect(fetchImageAsInlineData('https://x.test/a.png', fetchImpl as never)).rejects.toThrow('404');
  });

  test('throws when the response is not an image', async () => {
    const fetchImpl = fakeFetch({ 'https://x.test/a': { status: 200, body: '<html>', type: 'text/html' } });
    await expect(fetchImageAsInlineData('https://x.test/a', fetchImpl as never)).rejects.toThrow('not an image');
  });
});

describe('thumbnailInlineData', () => {
  test('uses the thumbnail when the transform works', async () => {
    const thumb = supabaseThumbnailUrl(PUBLIC);
    const fetchImpl = fakeFetch({ [thumb]: { status: 200, body: 'small' } });
    const out = await thumbnailInlineData(PUBLIC, fetchImpl as never);
    expect(out?.data).toBe(Buffer.from('small').toString('base64'));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test('falls back to the original when the transform fails', async () => {
    const fetchImpl = fakeFetch({ [PUBLIC]: { status: 200, body: 'original' } });
    const out = await thumbnailInlineData(PUBLIC, fetchImpl as never);
    expect(out?.data).toBe(Buffer.from('original').toString('base64'));
  });

  test('null when nothing loads or the image is too large', async () => {
    expect(await thumbnailInlineData(PUBLIC, fakeFetch({}) as never)).toBeNull();
    const huge = 'x'.repeat(1_200_000);
    expect(await thumbnailInlineData('https://x.test/big.jpg', fakeFetch({ 'https://x.test/big.jpg': { status: 200, body: huge } }) as never)).toBeNull();
  });
});
