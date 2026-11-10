const mockCreateClient = jest.fn((..._args: any[]) => ({}));
jest.mock('react-native-url-polyfill/auto', () => ({}));
jest.mock('@supabase/supabase-js', () => ({ createClient: (...args: any[]) => mockCreateClient(...args) }));
jest.mock('react-native', () => ({ Platform: { OS: 'ios', Version: 'test' } }));
jest.mock('../networkDebug', () => ({ NetworkDebugger: { logRequest: jest.fn() } }));

describe('Supabase request cancellation and retries', () => {
  const originalFetch = global.fetch;
  let request: typeof fetch;

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
    mockCreateClient.mockClear();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    require('../supabase');
    request = (mockCreateClient.mock.calls[0] as any)[2].global.fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const failWhenAborted = (_url: any, { signal }: any) => new Promise<Response>((_resolve, reject) => {
    const abort = () => { const error = new Error('Aborted'); error.name = 'AbortError'; reject(error); };
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });

  it('uses a fresh uncancelled signal after a timed-out first attempt', async () => {
    const response = { ok: true, status: 200 } as Response;
    global.fetch = jest.fn().mockImplementationOnce(failWhenAborted).mockResolvedValueOnce(response);
    const result = request('https://example.supabase.co/rest/v1/image_hotspots');
    await jest.advanceTimersByTimeAsync(31000);
    await expect(result).resolves.toBe(response);
    const calls = (global.fetch as jest.Mock).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][1].signal.aborted).toBe(true);
    expect(calls[1][1].signal.aborted).toBe(false);
    expect(calls[0][1].signal).not.toBe(calls[1][1].signal);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not start duplicate AI work when garment detection times out', async () => {
    global.fetch = jest.fn(failWhenAborted);
    const result = request('https://example.supabase.co/functions/v1/garment-detection');
    const assertion = expect(result).rejects.toThrow('Request timed out after 45000ms');
    await jest.advanceTimersByTimeAsync(45000);
    await assertion;
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('honours caller cancellation without retrying', async () => {
    global.fetch = jest.fn(failWhenAborted);
    const controller = new AbortController();
    const result = request('https://example.supabase.co/rest/v1/image_hotspots', { signal: controller.signal });
    const assertion = expect(result).rejects.toThrow('Aborted');
    await jest.advanceTimersByTimeAsync(0);
    controller.abort();
    await assertion;
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it.each(['gemini-virtual-tryon', 'veo-video-generation'])('keeps %s requests free of automatic retries', async (slug) => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Network failed'));
    await expect(request(`https://example.supabase.co/functions/v1/${slug}`)).rejects.toThrow('Network failed');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});
