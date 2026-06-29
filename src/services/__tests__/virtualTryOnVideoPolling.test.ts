import { virtualTryOnService } from '../virtualTryOnService';
import { getCurrentUser, supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({
  getCurrentUser: jest.fn(),
  supabase: {
    functions: { invoke: jest.fn() },
  },
}));

jest.mock('../../lib/networkDebug', () => ({
  NetworkDebugger: {
    logRequest: jest.fn(),
    checkNetworkHealth: jest.fn(),
  },
}));

describe('pollVideoGeneration', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('returns the last processing result when the polling window ends', async () => {
    const processing = {
      id: 'result-1',
      result_video_url: null,
      result_image_url: 'https://images/look.png',
      processing_status: 'processing',
      processing_metadata: {},
    };
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue(processing as any);

    const polling = virtualTryOnService.pollVideoGeneration('result-1', { maxAttempts: 1 });
    await jest.runAllTimersAsync();

    await expect(polling).resolves.toBe(processing);
  });

  it.each([
    ['video success', { result_video_url: 'https://videos/clip.mp4', processing_status: 'processing' }],
    ['actual failure', { result_video_url: null, processing_status: 'failed' }],
  ])('returns immediately for %s', async (_label, terminal) => {
    const result = {
      id: 'result-1',
      result_image_url: 'https://images/look.png',
      processing_metadata: {},
      ...terminal,
    };
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue(result as any);

    await expect(virtualTryOnService.pollVideoGeneration('result-1', { maxAttempts: 1 })).resolves.toBe(result);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('aborts the polling delay without leaving a timer or starting another attempt', async () => {
    const controller = new AbortController();
    const processing = {
      id: 'result-1',
      result_video_url: null,
      result_image_url: 'https://images/look.png',
      processing_status: 'processing',
      processing_metadata: {},
    };
    const getResult = jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue(processing as any);

    const polling = virtualTryOnService.pollVideoGeneration('result-1', {
      maxAttempts: 2,
      signal: controller.signal,
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(jest.getTimerCount()).toBe(1);

    controller.abort();

    await expect(polling).resolves.toBeNull();
    expect(getResult).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not call the provider when aborted while reading the result', async () => {
    const controller = new AbortController();
    let resolveResult!: (value: any) => void;
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockImplementation(() => new Promise((resolve) => {
      resolveResult = resolve;
    }));
    const invoke = jest.spyOn(supabase.functions, 'invoke');
    const polling = virtualTryOnService.pollVideoGeneration('result-1', {
      maxAttempts: 2,
      signal: controller.signal,
    });

    controller.abort();
    resolveResult({
      id: 'result-1',
      result_video_url: null,
      result_image_url: 'https://images/look.png',
      processing_status: 'processing',
      processing_metadata: {
        video_provider: 'google_veo',
        video_generation_status: 'processing',
        veo_operation_name: 'operations/veo-123',
      },
    });

    await expect(polling).resolves.toBeNull();
    expect(invoke).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('generateVideoForResult failure propagation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retains the Edge 402 Pro message as the public service message and error', async () => {
    const edgeMessage = 'AI videos are a Pro feature. Upgrade or grab a Video Pack to continue.';
    (getCurrentUser as jest.Mock).mockResolvedValue({ id: 'user-1' });
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue({
      id: 'result-1',
      result_image_url: 'https://images/look.png',
      result_video_url: null,
      processing_status: 'completed',
      processing_metadata: {},
    } as any);
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: {
          text: async () => JSON.stringify({ error: edgeMessage }),
        },
      },
    });

    await expect(virtualTryOnService.generateVideoForResult('result-1')).resolves.toEqual({
      success: false,
      message: edgeMessage,
      error: edgeMessage,
    });
  });
});
