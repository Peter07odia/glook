import { useCallback, useEffect, useRef, useState } from 'react';
import { preloadTryOnImage, updateTryOnLoadingPhase, type TryOnLoadingItem, type TryOnLoadingKind, type TryOnLoadingPhase, type TryOnLoadingSession } from './tryOnLoadingModel';

/** Reuses the try-on renderer while each canvas operation retains its own service flow. */
export function useCanvasActionLoading() {
  const [session, setSession] = useState<TryOnLoadingSession | null>(null);
  const [minimized, setMinimized] = useState(false);
  const sequence = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; sequence.current += 1; }; }, []);
  const isCurrent = useCallback((id: number) => mounted.current && sequence.current === id, []);
  const start = useCallback((kind: Exclude<TryOnLoadingKind, 'tryon'>, items: TryOnLoadingItem[]) => {
    const id = ++sequence.current;
    const now = Date.now();
    setMinimized(false);
    setSession({ id, kind, items: items.slice(0, 8), startedAt: now, phaseStartedAt: now, creatingStartedAt: now, phase: 'creating' });
    return id;
  }, []);
  const setPhase = useCallback((id: number, phase: TryOnLoadingPhase) => {
    if (!isCurrent(id)) return;
    setSession(current => current?.id === id ? updateTryOnLoadingPhase(current, phase, Date.now()) : current);
  }, [isCurrent]);
  const finish = useCallback((id: number) => {
    if (!isCurrent(id)) return;
    setSession(current => current?.id === id ? null : current);
    setMinimized(false);
  }, [isCurrent]);
  const cancel = useCallback((id?: number) => {
    if (id !== undefined && !isCurrent(id)) return;
    sequence.current += 1;
    setSession(null);
    setMinimized(false);
  }, [isCurrent]);
  const completeImage = useCallback(async (id: number, load: () => Promise<boolean>) => {
    if (!isCurrent(id)) return;
    setPhase(id, 'saving');
    await preloadTryOnImage(load);
    if (isCurrent(id)) setPhase(id, 'done');
  }, [isCurrent, setPhase]);
  const minimize = useCallback(() => setMinimized(true), []);
  const restore = useCallback(() => setMinimized(false), []);
  return { session, minimized, start, setPhase, finish, cancel, completeImage, minimize, restore, isCurrent };
}
