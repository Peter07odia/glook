import {
  WardrobeImportQueue,
  type WardrobeImportEntry,
  type WardrobeImportStage,
} from '../wardrobeImportQueue';

const asset = (name: string) => ({
  uri: `file://${name}.jpg`,
  fileName: `${name}.jpg`,
  mimeType: 'image/jpeg',
  width: 1200,
  height: 1600,
});

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('WardrobeImportQueue', () => {
  it('limits each enqueue operation to ten photos', () => {
    const queue = new WardrobeImportQueue(async () => ({ itemId: 'unused' }));

    expect(() => queue.enqueue([], 'bulk')).toThrow('Select at least one photo');
    expect(() => queue.enqueue(Array.from({ length: 11 }, (_, index) => asset(`item-${index}`)), 'bulk'))
      .toThrow('You can add up to 10 photos at once');
  });

  it('runs at most two imports concurrently and preserves queued order', async () => {
    const started: string[] = [];
    const jobs = new Map<string, ReturnType<typeof deferred<{ itemId: string }>>>();
    const queue = new WardrobeImportQueue(async entry => {
      started.push(entry.asset.fileName || entry.importId);
      const job = deferred<{ itemId: string }>();
      jobs.set(entry.importId, job);
      return job.promise;
    });

    queue.enqueue([asset('one'), asset('two'), asset('three')], 'bulk');

    expect(started).toEqual(['one.jpg', 'two.jpg']);
    expect(queue.getSnapshot().activeCount).toBe(2);
    expect(queue.getSnapshot().entries.map(entry => entry.status)).toEqual([
      'uploading',
      'uploading',
      'queued',
    ]);

    const first = queue.getSnapshot().entries[0];
    jobs.get(first.importId)?.resolve({ itemId: 'saved-one' });
    await flush();

    expect(started).toEqual(['one.jpg', 'two.jpg', 'three.jpg']);
    expect(queue.getSnapshot().activeCount).toBe(2);
  });

  it('tracks upload and save stages and increments persistence revision on success', async () => {
    const stages: WardrobeImportStage[] = [];
    const queue = new WardrobeImportQueue(async (_entry, onStage) => {
      onStage('saving');
      stages.push('saving');
      return { itemId: 'saved-item' };
    });

    queue.enqueue([asset('shirt')], 'camera');
    await flush();

    expect(stages).toEqual(['saving']);
    expect(queue.getSnapshot().entries[0]).toMatchObject({
      status: 'completed',
      itemId: 'saved-item',
    });
    expect(queue.getSnapshot().persistenceRevision).toBe(1);
    expect(queue.getSnapshot().batchSummaries[0]).toMatchObject({
      total: 1,
      completed: 1,
      failed: 0,
      settled: true,
    });
  });

  it('continues after an item fails and retries only the failed entry', async () => {
    const attempts = new Map<string, number>();
    const queue = new WardrobeImportQueue(async (entry: WardrobeImportEntry) => {
      const name = entry.asset.fileName || '';
      attempts.set(name, (attempts.get(name) || 0) + 1);
      if (name === 'bad.jpg' && attempts.get(name) === 1) {
        throw new Error('Network unavailable');
      }
      return { itemId: `saved-${name}` };
    });

    queue.enqueue([asset('bad'), asset('good'), asset('last')], 'bulk');
    await flush();
    await flush();

    const failed = queue.getSnapshot().entries.find(entry => entry.status === 'failed');
    expect(failed).toMatchObject({ errorMessage: 'Network unavailable' });
    expect(queue.getSnapshot().entries.filter(entry => entry.status === 'completed')).toHaveLength(2);

    queue.retry(failed!.importId);
    await flush();

    expect(attempts.get('bad.jpg')).toBe(2);
    expect(attempts.get('good.jpg')).toBe(1);
    expect(queue.getSnapshot().entries.every(entry => entry.status === 'completed')).toBe(true);
  });

  it('creates independent summaries for overlapping batches', async () => {
    const queue = new WardrobeImportQueue(async entry => ({ itemId: `saved-${entry.importId}` }));

    const firstBatchId = queue.enqueue([asset('one'), asset('two')], 'bulk');
    const secondBatchId = queue.enqueue([asset('three')], 'library');
    await flush();
    await flush();

    expect(firstBatchId).not.toBe(secondBatchId);
    expect(queue.getSnapshot().batchSummaries).toEqual(expect.arrayContaining([
      expect.objectContaining({ batchId: firstBatchId, total: 2, completed: 2, settled: true }),
      expect.objectContaining({ batchId: secondBatchId, total: 1, completed: 1, settled: true }),
    ]));
  });

  it('clears queue state and ignores work that settles after reset', async () => {
    const job = deferred<{ itemId: string }>();
    const queue = new WardrobeImportQueue(async () => job.promise);

    queue.enqueue([asset('one')], 'library');
    queue.reset();
    job.resolve({ itemId: 'late-item' });
    await flush();

    expect(queue.getSnapshot()).toMatchObject({
      entries: [],
      batchSummaries: [],
      activeCount: 0,
      persistenceRevision: 0,
    });
  });
});
