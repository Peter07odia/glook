// Tracks the spinner on try-on wardrobe cards.
// true = still loading, false = finished at least once, missing = not started.
export type ImageLoadingStates = Record<string, boolean>;

// iOS can report a load "start" for a cached photo without ever reporting the
// "end", so a photo that already finished never shows the spinner again.
export function markImageLoadStarted(states: ImageLoadingStates, key: string): ImageLoadingStates {
  if (key in states) return states;
  return { ...states, [key]: true };
}

export function markImageLoadFinished(states: ImageLoadingStates, key: string): ImageLoadingStates {
  if (states[key] === false) return states;
  return { ...states, [key]: false };
}
