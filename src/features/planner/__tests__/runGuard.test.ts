import { createRunGuard } from '../runGuard';

describe('createRunGuard', () => {
  it('a run started before invalidate is stale after it', () => {
    const guard = createRunGuard();
    const run = guard.start();
    expect(guard.isCurrent(run)).toBe(true);
    guard.invalidate(); // sheet closed or unmounted
    expect(guard.isCurrent(run)).toBe(false);
    const next = guard.start(); // reopened
    expect(guard.isCurrent(next)).toBe(true);
    expect(guard.isCurrent(run)).toBe(false);
  });

  it('a newer run does not invalidate an older one on its own', () => {
    const guard = createRunGuard();
    const a = guard.start();
    guard.start();
    expect(guard.isCurrent(a)).toBe(true);
  });
});
