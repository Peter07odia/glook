import { runDetectionBatch, withTimeout } from './requestLimits';

describe('detection deadlines', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('aborts a stalled operation even if it ignores cancellation', async () => {
    let signal: AbortSignal;
    const work = withTimeout('Image download', 8000, (requestSignal) => {
      signal = requestSignal;
      return new Promise(() => {});
    });
    const assertion = expect(work).rejects.toThrow('Image download timed out');
    await jest.advanceTimersByTimeAsync(8000);
    await assertion;
    expect(signal!.aborted).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('bounds response body reads as well as receipt of headers', async () => {
    const headers = Promise.resolve({ json: () => new Promise(() => {}) });
    const work = withTimeout('Gemini detection', 15000, async () => (await headers).json());
    const assertion = expect(work).rejects.toThrow('Gemini detection timed out');
    await jest.advanceTimersByTimeAsync(15000);
    await assertion;
    expect(jest.getTimerCount()).toBe(0);
  });

  it('keeps completed images and returns failures for active and queued images at the batch deadline', async () => {
    const started: number[] = [];
    const signals: AbortSignal[] = [];
    const work = runDetectionBatch([1, 2, 3, 4, 5, 6], async (item, signal) => {
      started.push(item);
      signals.push(signal);
      if (item === 1) return 'detected-1';
      return new Promise<string>(() => {});
    }, (item) => `retry-${item}`, { concurrency: 2, timeoutMs: 24000 });
    await jest.advanceTimersByTimeAsync(24000);
    expect(await work).toEqual(['detected-1', 'retry-2', 'retry-3', 'retry-4', 'retry-5', 'retry-6']);
    expect(started).toEqual([1, 2, 3]);
    expect(signals.slice(1).every((signal) => signal.aborted)).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not exceed the concurrency cap and preserves result order', async () => {
    let active = 0;
    let peak = 0;
    const work = runDetectionBatch([1, 2, 3, 4, 5, 6], async (item) => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active--;
      return item * 2;
    }, () => -1, { concurrency: 2 });
    await jest.advanceTimersByTimeAsync(30);
    expect(await work).toEqual([2, 4, 6, 8, 10, 12]);
    expect(peak).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
  });
});
