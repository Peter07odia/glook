import { virtualTryOnService } from '../virtualTryOnService';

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

    const polling = virtualTryOnService.pollVideoGeneration('result-1', 1);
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

    await expect(virtualTryOnService.pollVideoGeneration('result-1', 1)).resolves.toBe(result);
    expect(jest.getTimerCount()).toBe(0);
  });
});
