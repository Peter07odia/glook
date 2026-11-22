const mockServe = jest.fn();
const mockGetUser = jest.fn();
const mockReadCache = jest.fn();
const mockWriteCache = jest.fn();
const mockCreateClient = jest.fn(() => ({
  auth: { getUser: mockGetUser },
  from: () => ({
    select: () => ({ eq: () => ({ abortSignal: () => ({ maybeSingle: mockReadCache }) }) }),
    upsert: (...args: any[]) => ({ abortSignal: () => mockWriteCache(...args) }),
  }),
}));
jest.mock('https://deno.land/std@0.177.0/http/server.ts', () => ({ serve: mockServe }), { virtual: true });
jest.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: mockCreateClient }), { virtual: true });

describe('garment detection request handling', () => {
  const originalFetch = global.fetch;
  const cryptoDescriptor = Object.getOwnPropertyDescriptor(global, 'crypto');
  const originalDeno = (global as any).Deno;
  let handler: (request: Request) => Promise<Response>;
  const fastUrl = 'https://serpapi.com/images/fast.jpg';
  const slowUrl = 'https://serpapi.com/images/slow.jpg';
  const garment = { label: 'jacket', kind: 'piece', description: 'green jacket',
    confidence: 0.95, bbox: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } };
  const image = { ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }),
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  const gemini = (hotspots = [garment]) => ({ ok: true, status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ hotspots }) }] } }] }) });
  const request = (imageUrls: string[]) => new Request('https://example.supabase.co/functions/v1/garment-detection', {
    method: 'POST', headers: { Authorization: 'Bearer test-user', 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageUrls }),
  });

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (global as any).Deno = { env: { get: (key: string) => ({
      SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'test-anon',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service', GEMINI_API_KEY: 'test-gemini',
    })[key] } };
    Object.defineProperty(global, 'crypto', { configurable: true,
      value: { subtle: { digest: async () => new ArrayBuffer(32) } } });
    mockGetUser.mockResolvedValue({ data: { user: { id: 'test-user' } }, error: null });
    mockReadCache.mockResolvedValue({ data: null, error: null });
    mockWriteCache.mockResolvedValue({ error: null });
    require('./index');
    handler = mockServe.mock.calls[0][0];
  });

  afterEach(() => {
    global.fetch = originalFetch;
    (global as any).Deno = originalDeno;
    if (cryptoDescriptor) Object.defineProperty(global, 'crypto', cryptoDescriptor);
    else delete (global as any).crypto;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('detects Finder uploads from this project without accepting arbitrary storage hosts or buckets', async () => {
    const own = 'https://example.supabase.co/storage/v1/object/public/search-images/test-user/outfit.jpg';
    const blocked = [
      'https://another.supabase.co/storage/v1/object/public/search-images/test-user/outfit.jpg',
      'https://example.supabase.co/storage/v1/object/public/avatars/test-user/avatar.jpg',
      'https://example.supabase.co.evil.test/storage/v1/object/public/search-images/test-user/outfit.jpg',
      'https://example.supabase.co/storage/v1/object/public/search-images/user/%2e%2e%2fsecret.jpg',
    ];
    global.fetch = jest.fn().mockImplementation(async (url) => url === own ? image : gemini());
    const result = await handler(request([own, ...blocked]));
    const body = await result.json();
    expect(body.results[0].hotspots).toHaveLength(1);
    expect(body.results.slice(1).every((record: any) => record.hotspots.length === 0)).toBe(true);
    expect((global.fetch as jest.Mock).mock.calls.filter(([url]) => blocked.includes(url))).toHaveLength(0);
  });

  it('returns a fast image even when another download hangs, without persisting the failure', async () => {
    global.fetch = jest.fn().mockImplementation(async (url) => {
      if (url === slowUrl) return new Promise(() => {});
      return url === fastUrl ? image : gemini();
    });
    const result = handler(request([fastUrl, slowUrl]));
    await jest.advanceTimersByTimeAsync(8000);
    const response = await result;
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.results[0]).toMatchObject({ imageUrl: fastUrl, hotspots: [{ label: 'jacket' }] });
    expect(body.results[1]).toMatchObject({ imageUrl: slowUrl, hotspots: [], retryable: true });
    expect(mockWriteCache).toHaveBeenCalledTimes(1);
    expect(mockWriteCache.mock.calls[0][0].image_url).toBe(fastUrl);
    const payload = JSON.parse((global.fetch as jest.Mock).mock.calls.find(
      ([url]) => String(url).includes('generativelanguage.googleapis.com'),
    )![1].body);
    expect(String((global.fetch as jest.Mock).mock.calls.find(([url]) => String(url).includes('generativelanguage'))![0])).toContain('gemini-3.5-flash');
    expect(payload.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'minimal' });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('times out a stalled Gemini response body and leaves it retryable', async () => {
    global.fetch = jest.fn().mockImplementation(async (url) => url === fastUrl ? image : ({
      ok: true, status: 200, json: () => new Promise(() => {}),
    }));
    const result = handler(request([fastUrl]));
    await jest.advanceTimersByTimeAsync(18000);
    expect((await (await result).json()).results[0]).toMatchObject({ retryable: true, hotspots: [] });
    expect(mockWriteCache).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('preserves the legacy 24-image contract while bounding work and the entire batch', async () => {
    global.fetch = jest.fn(() => new Promise(() => {}));
    const urls = Array.from({ length: 24 }, (_, i) => `https://serpapi.com/images/legacy-${i}.jpg`);
    const result = handler(request(urls));
    await jest.advanceTimersByTimeAsync(0);
    expect(global.fetch).toHaveBeenCalledTimes(4);
    await jest.advanceTimersByTimeAsync(24000);
    const body = await (await result).json();
    expect(body.results).toHaveLength(24);
    expect(body.results.every((record: any) => record.retryable)).toBe(true);
    expect(mockWriteCache).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('caches a valid no-garments response, while malformed AI output remains retryable', async () => {
    global.fetch = jest.fn().mockImplementation(async (url) => url === fastUrl ? image : gemini([]));
    const complete = await handler(request([fastUrl]));
    expect((await complete.json()).results[0]).toMatchObject({ hotspots: [] });
    expect(mockWriteCache).toHaveBeenCalledTimes(1);
    mockWriteCache.mockClear();
    global.fetch = jest.fn().mockImplementation(async (url) => url === fastUrl ? image : ({
      ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'invalid' }] } }] }),
    }));
    const failed = await handler(request([fastUrl]));
    expect((await failed.json()).results[0].retryable).toBe(true);
    expect(mockWriteCache).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('keeps the initial detection when optional refinement would exceed the batch budget', async () => {
    global.fetch = jest.fn().mockImplementation(async (url) => {
      await new Promise((resolve) => setTimeout(resolve, url === fastUrl ? 7500 : 14500));
      return url === fastUrl ? image : gemini([{ ...garment, label: 'sunglasses' }]);
    });
    const result = handler(request([fastUrl]));
    await jest.advanceTimersByTimeAsync(22000);
    const body = await (await result).json();
    expect(body.results[0]).toMatchObject({ hotspots: [{ label: 'sunglasses' }] });
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(mockWriteCache).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('returns successfully detected hotspots even if the cache write hangs', async () => {
    global.fetch = jest.fn().mockImplementation(async (url) => url === fastUrl ? image : gemini());
    mockWriteCache.mockImplementationOnce(() => new Promise(() => {}));
    const result = handler(request([fastUrl]));
    await jest.advanceTimersByTimeAsync(1500);
    expect((await (await result).json()).results[0]).toMatchObject({ hotspots: [{ label: 'jacket' }] });
    expect(jest.getTimerCount()).toBe(0);
  });
});
