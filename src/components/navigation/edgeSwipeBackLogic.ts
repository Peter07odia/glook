/**
 * Decision rules for the edge swipe-back gesture. Pure, and marked as
 * worklets so the gesture can call them on the UI thread.
 */

/** The gesture only starts within this many points of the left edge. */
export const EDGE_SWIPE_WIDTH = 24;
/** Releasing past this share of the screen width goes back. */
export const BACK_DISTANCE_RATIO = 0.35;
/** A rightward fling at least this fast (pt/s) goes back even when short of the distance. */
export const BACK_FLING_VELOCITY = 800;
/** A fling must still travel this far, so a twitch at the edge does nothing. */
export const MIN_FLING_DISTANCE = 24;

export interface BackSwipeRelease {
  /** Where the touch began, in points from the left edge of the screen. */
  startX: number;
  /** Horizontal travel at release (positive is rightward). */
  dx: number;
  /** Horizontal velocity at release in pt/s (positive is rightward). */
  vx: number;
  /** Screen width in points. */
  width: number;
}

export function hasCrossedBackThreshold(dx: number, width: number): boolean {
  'worklet';
  return width > 0 && dx >= width * BACK_DISTANCE_RATIO;
}

export function shouldTriggerBack({ startX, dx, vx, width }: BackSwipeRelease): boolean {
  'worklet';
  if (width <= 0 || startX > EDGE_SWIPE_WIDTH || dx <= 0) return false;
  // Flung back toward the edge: the user changed their mind.
  if (vx <= -BACK_FLING_VELOCITY) return false;
  if (hasCrossedBackThreshold(dx, width)) return true;
  return vx >= BACK_FLING_VELOCITY && dx >= MIN_FLING_DISTANCE;
}

/** Asks before going back; calls `proceed` only if going back is fine (e.g. "Discard"). */
export type BackGuard = (proceed: () => void) => void;

/** Goes back, through the guard when one is given. */
export function requestBack(onBack: () => void, guard?: BackGuard): void {
  if (guard) {
    guard(onBack);
    return;
  }
  onBack();
}
