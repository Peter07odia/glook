import { AppState } from 'react-native';

const isForeground = () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive';

/** iOS can suspend requests and timers; resume observation when active again. */
export function waitForVideoForeground(signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  if (isForeground()) return Promise.resolve(true);
  return new Promise(resolve => {
    let settled = false;
    const finish = (active: boolean) => {
      if (settled) return;
      settled = true;
      subscription.remove();
      signal?.removeEventListener('abort', onAbort);
      resolve(active);
    };
    const onAbort = () => finish(false);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') finish(true);
    });
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) finish(false);
    else if (isForeground()) finish(true);
  });
}
