import { virtualTryOnService } from '../virtualTryOnService';
import { getCurrentUser, supabase } from '../../lib/supabase';
import { buildVideoSourceMetadata } from '../../../supabase/functions/veo-video-generation/video-source';
import { AppState } from 'react-native';

jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
}));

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
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.replaceProperty(AppState, 'currentState', 'active');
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

  it('waits in the background without using the polling budget, then resumes the saved job', async () => {
    const state = jest.replaceProperty(AppState, 'currentState', 'background');
    let onChange: (state: string) => void;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
      onChange = callback;
      return { remove };
    });
    const ready = { id: 'result-1', result_video_url: 'https://videos/clip.mp4' };
    const getResult = jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue(ready as any);
    const polling = virtualTryOnService.pollVideoGeneration('result-1', { maxAttempts: 1 });
    await jest.advanceTimersByTimeAsync(60_000);
    expect(getResult).not.toHaveBeenCalled();
    state.replaceValue('active');
    onChange!('active');
    await expect(polling).resolves.toBe(ready);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('can cancel while backgrounded without leaving an app-state listener', async () => {
    jest.replaceProperty(AppState, 'currentState', 'background');
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove });
    const getResult = jest.spyOn(virtualTryOnService, 'getTryOnResult');
    const controller = new AbortController();
    const polling = virtualTryOnService.pollVideoGeneration('result-1', { signal: controller.signal });
    controller.abort();
    await expect(polling).resolves.toBeNull();
    expect(getResult).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('retries an interrupted status read rather than treating it as generation failure', async () => {
    const ready = { id: 'result-1', result_video_url: 'https://videos/clip.mp4' };
    jest.spyOn(virtualTryOnService, 'getTryOnResult')
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValue(ready as any);
    const polling = virtualTryOnService.pollVideoGeneration('result-1', { maxAttempts: 2 });
    await jest.runAllTimersAsync();
    await expect(polling).resolves.toBe(ready);
  });

  it('ignores an older failed job after losing the new start response and checks only the new operation', async () => {
    const old = { id: 'result-1', processing_status: 'failed', processing_metadata: {
      video_provider: 'google_veo', video_generation_status: 'failed', video_requested_at: 'old-request',
      veo_operation_name: 'operations/old',
    } };
    const processing = { ...old, processing_status: 'processing', processing_metadata: {
      video_provider: 'google_veo', video_generation_status: 'processing', video_requested_at: 'new-request',
      veo_operation_name: 'operations/new',
    } };
    const ready = { ...processing, result_video_url: 'https://videos/ready.mp4' };
    jest.spyOn(virtualTryOnService, 'getTryOnResult')
      .mockResolvedValueOnce(old as any).mockResolvedValueOnce(processing as any).mockResolvedValue(ready as any);
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({ data: { data: { status: 'completed' } }, error: null });
    const polling = virtualTryOnService.pollVideoGeneration('result-1', {
      maxAttempts: 3, startRecovery: { previousRequestedAt: 'old-request' },
    });
    await jest.runAllTimersAsync();
    await expect(polling).resolves.toBe(ready);
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
    expect(supabase.functions.invoke).toHaveBeenCalledWith('veo-video-generation', {
      body: { action: 'check', tryOnResultId: 'result-1' },
    });
  });

  it('leaves an unconfirmed start unknown rather than returning the previous failure', async () => {
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue({
      id: 'result-1', processing_status: 'failed',
      processing_metadata: { video_requested_at: 'old-request', video_generation_status: 'failed' },
    } as any);
    await expect(virtualTryOnService.pollVideoGeneration('result-1', {
      maxAttempts: 1, startRecovery: { previousRequestedAt: 'old-request' },
    })).resolves.toBeNull();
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

    await jest.advanceTimersByTimeAsync(0);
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

  it('keeps the canonical base image while polling a selected variation video', async () => {
    const baseImageUrl = 'https://images/base.png';
    const variationImageUrl = 'https://images/variation.png';
    const processing = {
      id: 'result-1',
      result_video_url: null,
      result_image_url: baseImageUrl,
      processing_status: 'processing',
      processing_metadata: {
        video_provider: 'google_veo',
        video_generation_status: 'processing',
        veo_operation_name: 'operations/veo-123',
        ...buildVideoSourceMetadata({
          imageUrl: variationImageUrl,
          originalImageUrl: baseImageUrl,
          variationId: 'variation-1',
          variationType: 'scene',
          variationValue: 'rooftop',
          variationLabel: 'Rooftop',
        }),
      },
    };
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue(processing as any);
    const updateImage = jest.spyOn(virtualTryOnService, 'updateTryOnImage').mockResolvedValue();
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { success: true, data: { status: 'processing' } },
      error: null,
    });

    await expect(virtualTryOnService.pollVideoGeneration('result-1', {
      maxAttempts: 1,
    })).resolves.toBe(processing);

    expect(updateImage).not.toHaveBeenCalled();
    expect(processing.result_image_url).toBe(baseImageUrl);
  });
});

describe('generateVideoForResult', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(['returned', 'thrown'])('recovers a %s connection drop without submitting another paid start', async mode => {
    (getCurrentUser as jest.Mock).mockResolvedValue({ id: 'user-1' });
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue({
      id: 'result-1', result_image_url: 'https://images/look.png', result_video_url: null,
      processing_status: 'failed', processing_metadata: { video_requested_at: 'previous-attempt' },
    } as any);
    const dropped = { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' };
    if (mode === 'thrown') (supabase.functions.invoke as jest.Mock).mockRejectedValue(dropped);
    else (supabase.functions.invoke as jest.Mock).mockResolvedValue({ data: null, error: dropped });

    await expect(virtualTryOnService.generateVideoForResult('result-1')).resolves.toEqual(expect.objectContaining({
      success: true, startRecovery: { previousRequestedAt: 'previous-attempt' },
    }));
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
  });

  it('resumes the saved operation even when its parent try-on is completed', async () => {
    (getCurrentUser as jest.Mock).mockResolvedValue({ id: 'user-1' });
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue({
      id: 'result-1', result_image_url: 'https://images/look.png', result_video_url: null,
      processing_status: 'completed', processing_metadata: {
        video_provider: 'google_veo', video_generation_status: 'processing', veo_operation_name: 'operations/existing',
      },
    } as any);
    await expect(virtualTryOnService.generateVideoForResult('result-1')).resolves.toEqual(expect.objectContaining({ success: true }));
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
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

  it('infers the owned active variation from its exact image and restores the canonical base image', async () => {
    const baseImageUrl = 'https://images/base.png';
    const variationImageUrl = 'https://images/rooftop.png';
    const result = {
      id: 'result-1',
      user_id: 'user-1',
      result_image_url: variationImageUrl,
      result_video_url: null,
      processing_status: 'completed',
      processing_metadata: {},
      variations: [
        {
          id: 'base-owned-1',
          user_id: 'user-1',
          tryon_result_id: 'result-1',
          variation_type: 'base',
          variation_value: 'Original',
          image_url: baseImageUrl,
          created_at: '2026-06-29T12:00:00.000Z',
        },
        {
          id: 'variation-owned-1',
          user_id: 'user-1',
          tryon_result_id: 'result-1',
          variation_type: 'scene',
          variation_value: 'rooftop',
          image_url: variationImageUrl,
          created_at: '2026-06-29T12:01:00.000Z',
        },
      ],
    };
    (getCurrentUser as jest.Mock).mockResolvedValue({ id: 'user-1' });
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue(result as any);
    const restore = jest.spyOn(virtualTryOnService, 'updateTryOnImage').mockResolvedValue();
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        data: {
          operationName: 'operations/veo-123',
          operationPersisted: true,
        },
      },
      error: null,
    });

    await expect(virtualTryOnService.generateVideoForResult('result-1', {
      imageUrl: variationImageUrl,
    })).resolves.toEqual(expect.objectContaining({ success: true }));

    expect(supabase.functions.invoke).toHaveBeenCalledWith('veo-video-generation', {
      body: {
        action: 'start',
        tryOnResultId: 'result-1',
        imageUrl: variationImageUrl,
        variationId: 'variation-owned-1',
        variationType: 'scene',
        variationValue: 'rooftop',
        variationLabel: 'rooftop',
      },
    });
    expect(restore).toHaveBeenCalledWith('result-1', baseImageUrl);
  });

  it('does not manufacture a selected variation identity from a base image match', async () => {
    const baseImageUrl = 'https://images/base.png';
    const result = {
      id: 'result-1',
      user_id: 'user-1',
      result_image_url: baseImageUrl,
      result_video_url: null,
      processing_status: 'completed',
      processing_metadata: {},
      variations: [
        {
          id: 'base-result-1',
          user_id: 'user-1',
          tryon_result_id: 'result-1',
          variation_type: 'base',
          variation_value: 'Original',
          image_url: baseImageUrl,
          metadata: { synthetic: true },
          created_at: '2026-06-29T12:00:00.000Z',
        },
      ],
    };
    (getCurrentUser as jest.Mock).mockResolvedValue({ id: 'user-1' });
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue(result as any);
    const restore = jest.spyOn(virtualTryOnService, 'updateTryOnImage').mockResolvedValue();
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { success: true, data: { operationName: 'operations/veo-123' } },
      error: null,
    });

    await virtualTryOnService.generateVideoForResult('result-1', { imageUrl: baseImageUrl });

    expect(supabase.functions.invoke).toHaveBeenCalledWith('veo-video-generation', {
      body: expect.objectContaining({
        imageUrl: baseImageUrl,
        variationId: null,
        variationType: null,
        variationValue: null,
        variationLabel: null,
      }),
    });
    expect(restore).not.toHaveBeenCalled();
  });
});
