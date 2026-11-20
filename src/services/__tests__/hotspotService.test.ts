import AsyncStorage from '@react-native-async-storage/async-storage';

const mockInvoke = jest.fn();
const mockIn = jest.fn();
const mockSelect = jest.fn(() => ({ in: mockIn }));
const mockFrom = jest.fn(() => ({ select: mockSelect }));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: mockInvoke },
    from: mockFrom,
  },
}));

describe('hotspotService garment detection requests', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockInvoke.mockReset();
    await AsyncStorage.clear();
    mockIn.mockResolvedValue({ data: [], error: null });
    mockInvoke.mockResolvedValue({
      data: { success: true, results: [] },
      error: null,
    });
  });

  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

  it('limits detection to two batches of four images and drains the queue', async () => {
    const resolvers: Array<() => void> = [];
    mockInvoke.mockImplementation((_slug, { body }) => new Promise((resolve) => {
      resolvers.push(() => resolve({ data: {
        success: true,
        results: body.imageUrls.map((imageUrl: string) => ({ imageUrl, hotspots: [], detectorVersion: 5 })),
      }, error: null }));
    }));
    const { hotspotService } = require('../hotspotService');
    const urls = Array.from({ length: 13 }, (_, i) => `https://serpapi.com/images/queue-${i}.jpg`);
    const pending = hotspotService.getHotspotsForImages(urls);
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(2);
    expect(mockInvoke.mock.calls.map((call) => call[1].body.imageUrls.length)).toEqual([4, 4]);
    resolvers[0]();
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(3);
    resolvers[1]();
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(4);
    resolvers[2]();
    resolvers[3]();
    expect((await pending).size).toBe(13);
  });

  it('shares the same image detection across overlapping callers', async () => {
    let finish: () => void;
    const imageUrl = 'https://serpapi.com/images/shared.jpg';
    mockInvoke.mockImplementation(() => new Promise((resolve) => {
      finish = () => resolve({ data: { success: true, results: [{ imageUrl, hotspots: [], detectorVersion: 5 }] }, error: null });
    }));
    const { hotspotService } = require('../hotspotService');
    const first = hotspotService.getHotspotsForImage(imageUrl);
    const second = hotspotService.getHotspotsForImage(imageUrl);
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    finish!();
    await Promise.all([first, second]);
  });

  it('retries transient failures on a later view instead of caching them as empty for seven days', async () => {
    const imageUrl = 'https://serpapi.com/images/retry.jpg';
    mockInvoke.mockResolvedValueOnce({ data: { success: true, results: [
      { imageUrl, hotspots: [], detectorVersion: 5, retryable: true },
    ] }, error: null });
    const { hotspotService } = require('../hotspotService');
    await expect(hotspotService.getHotspotsForImage(imageUrl)).resolves.toEqual([]);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    mockInvoke.mockResolvedValueOnce({ data: { success: true, results: [
      { imageUrl, hotspots: [], detectorVersion: 5 },
    ] }, error: null });
    await hotspotService.getHotspotsForImage(imageUrl);
    await hotspotService.getHotspotsForImage(imageUrl);
    expect(mockInvoke).toHaveBeenCalledTimes(2);
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  });

  it('processes all images when a caller supplies more than the old 24-image cap', async () => {
    const { hotspotService } = require('../hotspotService');
    const urls = Array.from({ length: 29 }, (_, i) => `https://serpapi.com/images/all-${i}.jpg`);
    await hotspotService.getHotspotsForImages(urls);
    const sent = mockInvoke.mock.calls.flatMap((call) => call[1].body.imageUrls);
    expect(sent).toHaveLength(29);
    expect(new Set(sent)).toEqual(new Set(urls));
    expect(mockInvoke.mock.calls.every((call) => call[1].body.imageUrls.length <= 4)).toBe(true);
  });

  it('rechecks legacy local cache entries that may contain old detection failures', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(JSON.stringify({
      ts: Date.now(), detectorVersion: 5, hotspots: [],
    }));
    const { hotspotService } = require('../hotspotService');
    await hotspotService.getHotspotsForImage('https://serpapi.com/images/legacy-cache.jpg');
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('sends imageUrls using the deployed Edge Function contract', async () => {
    const firstUrl = 'https://serpapi.com/images/look-one.jpg';
    const secondUrl = 'https://cdn.shopify.com/look-two.jpg';
    const { hotspotService } = require('../hotspotService');

    await hotspotService.getHotspotsForImages([
      {
        imageUrl: firstUrl,
        authorization: { expiresAt: 123, signature: 'source-metadata' },
      },
      secondUrl,
    ]);

    expect(mockInvoke).toHaveBeenCalledWith('garment-detection', {
      body: { imageUrls: [firstUrl, secondUrl] },
    });
  });
});
