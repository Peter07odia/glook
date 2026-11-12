import { isConnectionDropError, virtualTryOnService } from '../virtualTryOnService';
import { getCurrentUser, supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({
  getCurrentUser: jest.fn(),
  supabase: {
    functions: { invoke: jest.fn() },
    from: jest.fn(),
  },
}));

jest.mock('../../lib/networkDebug', () => ({
  NetworkDebugger: { logRequest: jest.fn(), checkNetworkHealth: jest.fn() },
}));

const savedRow = {
  id: 'variation-9',
  tryon_result_id: 'result-1',
  variation_type: 'pose',
  variation_value: 'Walking',
  image_url: 'https://img/pose.png',
  metadata: { pose: 'Walking', request_id: 'x' },
};

// virtual_tryon_variations lookup: returns `rows` in order, one per poll.
function mockVariationLookups(rows: Array<any>) {
  let call = 0;
  (supabase.from as jest.Mock).mockImplementation(() => {
    const chain: any = {
      select: () => chain, eq: () => chain, limit: () => chain,
      maybeSingle: async () => ({ data: rows[Math.min(call++, rows.length - 1)] ?? null, error: null }),
    };
    return chain;
  });
}

describe('isConnectionDropError', () => {
  it('treats a request that never got a response as a dropped connection', () => {
    expect(isConnectionDropError({ name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' })).toBe(true);
    expect(isConnectionDropError(new TypeError('Network request failed'))).toBe(true);
    expect(isConnectionDropError(new Error('The network connection was lost.'))).toBe(true);
  });

  it('does not treat a server error response as a dropped connection', () => {
    expect(isConnectionDropError({ name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status: 500 } })).toBe(false);
    expect(isConnectionDropError(new Error('VARIATION_LIMIT_EXCEEDED'))).toBe(false);
    expect(isConnectionDropError(null)).toBe(false);
  });
});

describe('pose change survives the app being backgrounded', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getCurrentUser as jest.Mock).mockResolvedValue({ id: 'user-1' });
    jest.spyOn(virtualTryOnService, 'getTryOnResult').mockResolvedValue({
      id: 'result-1', result_image_url: 'https://img/current.png',
    } as any);
    jest.spyOn(virtualTryOnService as any, 'ensureBaseVariation').mockResolvedValue(null);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    (supabase.functions.invoke as jest.Mock).mockReset();
    (supabase.from as jest.Mock).mockReset();
  });

  it('asks the server to save the result under a request id', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { success: true, data: { variationImageUrl: savedRow.image_url, persisted: true, variation: savedRow } },
      error: null,
    });
    const saveSpy = jest.spyOn(virtualTryOnService as any, 'saveVariationSnapshot');

    const result = await virtualTryOnService.generatePoseVariation('result-1', 'Walking');

    const body = (supabase.functions.invoke as jest.Mock).mock.calls[0][1].body;
    expect(body).toEqual(expect.objectContaining({
      operation: 'generate_variation',
      targetPose: 'Walking',
      tryonResultId: 'result-1',
      persistResult: true,
      variationType: 'pose',
      variationValue: 'Walking',
    }));
    expect(body.requestId).toMatch(/^var_/);
    expect(result).toEqual(expect.objectContaining({ success: true, variationImageUrl: savedRow.image_url, variation: savedRow }));
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it('recovers the server-saved image when the connection drops mid-request', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: null,
      error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' },
    });
    mockVariationLookups([null, null, savedRow]);

    const pending = virtualTryOnService.generatePoseVariation('result-1', 'Walking');
    await jest.runAllTimersAsync();
    const result = await pending;

    expect(result).toEqual(expect.objectContaining({ success: true, variationImageUrl: savedRow.image_url, variation: savedRow }));
  });

  it('says the change is still being made, not that it failed, if nothing is saved in time', async () => {
    (supabase.functions.invoke as jest.Mock).mockRejectedValue(new TypeError('Network request failed'));
    mockVariationLookups([null]);

    const pending = virtualTryOnService.generatePoseVariation('result-1', 'Walking');
    await jest.runAllTimersAsync();
    const result = await pending;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/still being made/);
  });

  it('still saves locally when an older server returns the image only', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { success: true, data: { variationImageUrl: 'https://img/old-server.png' } },
      error: null,
    });
    const saveSpy = jest.spyOn(virtualTryOnService as any, 'saveVariationSnapshot').mockResolvedValue({ id: 'local-1' });
    const updateSpy = jest.spyOn(virtualTryOnService, 'updateTryOnImage').mockResolvedValue(undefined);

    const result = await virtualTryOnService.generatePoseVariation('result-1', 'Walking');

    expect(saveSpy).toHaveBeenCalledWith('user-1', 'result-1', 'pose', 'Walking', 'https://img/old-server.png', { pose: 'Walking' });
    expect(updateSpy).toHaveBeenCalledWith('result-1', 'https://img/old-server.png');
    expect(result.success).toBe(true);
  });
});
