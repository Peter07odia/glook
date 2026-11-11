import { shouldCloseSidePanel, sidePanelActivationOffsetX } from '../sidePanelSwipe';

describe('side panel swipe to close', () => {
  it('closes the left panel on a swipe left and the right panel on a swipe right', () => {
    expect(shouldCloseSidePanel('left', -80, -100)).toBe(true);
    expect(shouldCloseSidePanel('right', 80, 100)).toBe(true);
  });

  it('ignores swipes toward the middle of the screen', () => {
    expect(shouldCloseSidePanel('left', 120, 900)).toBe(false);
    expect(shouldCloseSidePanel('right', -120, -900)).toBe(false);
  });

  it('closes on a short but quick flick', () => {
    expect(shouldCloseSidePanel('left', -20, -800)).toBe(true);
    expect(shouldCloseSidePanel('right', 20, 800)).toBe(true);
  });

  it('stays open for a short, slow drag', () => {
    expect(shouldCloseSidePanel('left', -30, -100)).toBe(false);
  });

  it('only starts the swipe in the closing direction', () => {
    expect(sidePanelActivationOffsetX('left')).toBeLessThan(0);
    expect(sidePanelActivationOffsetX('right')).toBeGreaterThan(0);
  });
});
