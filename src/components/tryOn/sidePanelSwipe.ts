// Swipe-to-close rules for the Try On side panels: the wardrobe panel on the
// left closes with a swipe left, the avatar panel on the right with a swipe right.

export type SidePanelSide = 'left' | 'right';

// Finger travel before the swipe takes over from taps and scrolling.
export const SIDE_PANEL_SWIPE_ACTIVATION_PX = 20;
// Vertical travel that marks the gesture as a scroll instead of a swipe.
export const SIDE_PANEL_SWIPE_VERTICAL_FAIL_PX = 18;
const CLOSE_DISTANCE_PX = 50;
const CLOSE_VELOCITY_PX_PER_S = 500;

// Gesture-handler activeOffsetX: a negative value activates only on a leftward
// move, a positive one only on a rightward move.
export const sidePanelActivationOffsetX = (side: SidePanelSide): number => (
  side === 'left' ? -SIDE_PANEL_SWIPE_ACTIVATION_PX : SIDE_PANEL_SWIPE_ACTIVATION_PX
);

export function shouldCloseSidePanel(
  side: SidePanelSide,
  translationX: number,
  velocityX: number,
): boolean {
  // Measure travel toward the panel's own edge.
  const direction = side === 'left' ? -1 : 1;
  const distance = translationX * direction;
  const speed = velocityX * direction;
  return distance >= CLOSE_DISTANCE_PX || (distance > 0 && speed >= CLOSE_VELOCITY_PX_PER_S);
}
