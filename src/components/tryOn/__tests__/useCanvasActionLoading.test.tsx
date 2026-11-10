import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useCanvasActionLoading } from '../useCanvasActionLoading';

describe('shared canvas action loading lifecycle', () => {
  let tree: ReactTestRenderer;
  let loading: ReturnType<typeof useCanvasActionLoading>;
  const items = [{ name: 'Jacket', imageUrl: 'jacket.jpg' }];
  function Probe() { loading = useCanvasActionLoading(); return null; }
  beforeEach(() => { act(() => { tree = create(<Probe />); }); });
  afterEach(() => { act(() => tree.unmount()); });

  it.each(['color', 'pose', 'location'] as const)('keeps %s pending until its image has downloaded', async kind => {
    let id!: number;
    act(() => { id = loading.start(kind, items); });
    expect(loading.session).toMatchObject({ kind, phase: 'creating', items });
    let resolve!: (ready: boolean) => void;
    let completion!: Promise<void>;
    act(() => { completion = loading.completeImage(id, () => new Promise(done => { resolve = done; })); });
    expect(loading.session?.phase).toBe('saving');
    await act(async () => { resolve(true); await completion; });
    expect(loading.session?.phase).toBe('done');
    act(() => loading.finish(id));
    expect(loading.session).toBeNull();
  });

  it('minimizes and restores the same request without resetting its start time', () => {
    act(() => { loading.start('pose', items); });
    const before = loading.session;
    act(() => loading.minimize());
    expect(loading.minimized).toBe(true);
    expect(loading.session).toBe(before);
    act(() => loading.restore());
    expect(loading.minimized).toBe(false);
    expect(loading.session).toBe(before);
  });

  it('ignores a stale image completion after reset and a new request', async () => {
    let oldId!: number;
    let resolve!: (ready: boolean) => void;
    let completion!: Promise<void>;
    act(() => { oldId = loading.start('color', items); });
    act(() => { completion = loading.completeImage(oldId, () => new Promise(done => { resolve = done; })); });
    act(() => { loading.cancel(); loading.start('location', items); });
    await act(async () => { resolve(true); await completion; });
    expect(loading.session).toMatchObject({ kind: 'location', phase: 'creating' });
    expect(loading.isCurrent(oldId)).toBe(false);
  });

  it('does not report a failed image download as completed', async () => {
    let id!: number;
    act(() => { id = loading.start('pose', items); });
    await act(async () => { await expect(loading.completeImage(id, async () => false)).rejects.toThrow('could not be loaded'); });
    expect(loading.session?.phase).toBe('saving');
    act(() => loading.finish(id));
    expect(loading.session).toBeNull();
  });

  it('keeps video saving until media readiness and ignores events after dismissal', () => {
    let id!: number;
    act(() => { id = loading.start('video', items); loading.setPhase(id, 'saving'); });
    expect(loading.session?.phase).toBe('saving');
    act(() => loading.setPhase(id, 'done'));
    expect(loading.session?.phase).toBe('done');
    act(() => loading.cancel(id));
    act(() => loading.setPhase(id, 'done'));
    expect(loading.session).toBeNull();
  });
});
