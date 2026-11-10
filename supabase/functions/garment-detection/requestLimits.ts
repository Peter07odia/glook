/** Bound the complete operation, including response body reads. */
export async function withTimeout<T>(
  label: string,
  timeoutMs: number,
  operation: (signal: AbortSignal) => PromiseLike<T>,
  parentSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let rejectAbort!: (reason: Error) => void;
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const abort = (reason: Error) => {
    controller.abort();
    rejectAbort(reason);
  };
  const onParentAbort = () => abort(new Error(`${label} cancelled at batch deadline`));
  const timer = setTimeout(() => abort(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  parentSignal?.addEventListener('abort', onParentAbort, { once: true });
  if (parentSignal?.aborted) onParentAbort();
  try {
    return await Promise.race([
      aborted,
      Promise.resolve().then(() => {
        if (controller.signal.aborted) throw new Error(`${label} cancelled before starting`);
        return operation(controller.signal);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

/** Return completed results plus retryable failures when the batch budget ends. */
export async function runDetectionBatch<T, R>(
  items: T[],
  detect: (item: T, signal: AbortSignal, deadlineAt: number) => Promise<R>,
  onFailure: (item: T, error: unknown) => R,
  { concurrency = 4, timeoutMs = 24000 } = {},
): Promise<R[]> {
  const controller = new AbortController();
  const deadlineAt = Date.now() + timeoutMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const results: R[] = new Array(items.length);
  let next = 0;
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        const item = items[index];
        try {
          results[index] = await withTimeout(
            'Image detection', timeoutMs, (signal) => detect(item, signal, deadlineAt), controller.signal,
          );
        } catch (error) {
          results[index] = onFailure(item, error);
        }
      }
    }));
    return results;
  } finally {
    clearTimeout(timer);
  }
}
