import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { getTryOnLoadingPresentation, type TryOnLoadingSession } from './tryOnLoadingModel';

export function useTryOnLoadingPresentation(session: TryOnLoadingSession, visible: boolean) {
  const [reduceMotion, setReduceMotion] = useState(true);
  const [now, setNow] = useState(Date.now);
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  useEffect(() => {
    const listener = AppState.addEventListener('change', value => setAppActive(value === 'active'));
    return () => listener.remove();
  }, []);
  const previous = useRef({ id: session.id, progress: 0 });
  if (previous.current.id !== session.id) previous.current = { id: session.id, progress: 0 };

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) setReduceMotion(value);
    }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; listener.remove(); };
  }, []);

  useEffect(() => {
    setNow(Date.now());
    if (!visible || !appActive || session.phase === 'done' || session.phase === 'failed') return;
    // Only presentation estimates update here; Skia motion runs on the UI thread.
    const timer = setInterval(() => setNow(Date.now()), reduceMotion ? 1000 : 100);
    return () => clearInterval(timer);
  }, [visible, appActive, session.id, session.phase, reduceMotion]);

  const presentation = getTryOnLoadingPresentation(session, Math.max(now, session.phaseStartedAt), previous.current.progress);
  previous.current.progress = presentation.progress;
  return { ...presentation, reduceMotion, appActive };
}
