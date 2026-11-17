import { useEffect, useRef } from 'react';
import { InteractionManager } from 'react-native';

/** Open the existing chooser after navigation settles, once for each shortcut tap. */
export function usePhotoSearchEntry(requestId: number | undefined, onOpen: () => void, onConsume: () => void) {
  const handled = useRef<number | undefined>(undefined);
  const callbacks = useRef({ onOpen, onConsume });
  callbacks.current = { onOpen, onConsume };
  useEffect(() => {
    if (!requestId || handled.current === requestId) return;
    let active = true;
    const task = InteractionManager.runAfterInteractions(() => {
      if (!active || handled.current === requestId) return;
      handled.current = requestId;
      callbacks.current.onConsume();
      callbacks.current.onOpen();
    });
    return () => { active = false; task.cancel(); };
  }, [requestId]);
}
