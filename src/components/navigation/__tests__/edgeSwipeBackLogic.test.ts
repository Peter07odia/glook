import {
  EDGE_SWIPE_WIDTH,
  hasCrossedBackThreshold,
  requestBack,
  shouldTriggerBack,
} from '../edgeSwipeBackLogic';

const width = 400; // threshold distance is 140

describe('shouldTriggerBack', () => {
  it('goes back when released past 35% of the width from the left edge', () => {
    expect(shouldTriggerBack({ startX: 5, dx: 141, vx: 0, width })).toBe(true);
    expect(shouldTriggerBack({ startX: 5, dx: 140, vx: 0, width })).toBe(true);
  });

  it('springs back when released short of the threshold without a fling', () => {
    expect(shouldTriggerBack({ startX: 5, dx: 139, vx: 300, width })).toBe(false);
  });

  it('goes back on a fast rightward fling even when short of the threshold', () => {
    expect(shouldTriggerBack({ startX: 10, dx: 60, vx: 900, width })).toBe(true);
  });

  it('ignores a fling that has barely moved', () => {
    expect(shouldTriggerBack({ startX: 10, dx: 8, vx: 1500, width })).toBe(false);
  });

  it('never triggers when the touch started outside the left edge zone', () => {
    expect(shouldTriggerBack({ startX: EDGE_SWIPE_WIDTH + 1, dx: 300, vx: 2000, width })).toBe(false);
    expect(shouldTriggerBack({ startX: 200, dx: 180, vx: 0, width })).toBe(false);
  });

  it('accepts a start exactly on the edge-zone boundary', () => {
    expect(shouldTriggerBack({ startX: EDGE_SWIPE_WIDTH, dx: 200, vx: 0, width })).toBe(true);
  });

  it('never triggers on a leftward move', () => {
    expect(shouldTriggerBack({ startX: 5, dx: -200, vx: -2000, width })).toBe(false);
  });

  it('cancels when the finger is flung back left after passing the threshold', () => {
    expect(shouldTriggerBack({ startX: 5, dx: 200, vx: -900, width })).toBe(false);
  });

  it('never triggers without a usable width', () => {
    expect(shouldTriggerBack({ startX: 5, dx: 200, vx: 0, width: 0 })).toBe(false);
  });
});

describe('hasCrossedBackThreshold', () => {
  it('is true from 35% of the width', () => {
    expect(hasCrossedBackThreshold(139, width)).toBe(false);
    expect(hasCrossedBackThreshold(140, width)).toBe(true);
  });
});

describe('requestBack', () => {
  it('goes back directly when there is no guard', () => {
    const onBack = jest.fn();
    requestBack(onBack);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('hands going back to the guard, which decides', () => {
    const onBack = jest.fn();
    const guard = jest.fn();
    requestBack(onBack, guard);
    expect(guard).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();

    const proceed = guard.mock.calls[0][0] as () => void;
    proceed();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
