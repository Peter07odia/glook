import { frostedBlobRadius, frostedLensFrame, frostedLoaderLayout } from '../frostedLoaderGeometry';

describe('responsive lens geometry', () => {
  it('scales the reference card consistently without treating source pixels as points', () => {
    const size = frostedLoaderLayout(1162 / 3, 660);
    expect(size.tile).toBeCloseTo(124 / 3);
    expect(size.blur).toBeCloseTo(34 / 3);
    expect(size.textSize).toBeCloseTo(40 / 3);
  });
  it('keeps the waiting lens center over the middle body region through a long wait', () => {
    for (let time = 0; time < 600; time += 1.3) {
      const lens = frostedLensFrame(360, 600, time, 1, 0, false);
      expect(lens.cx).toBeGreaterThan(360 * .24); expect(lens.cx).toBeLessThan(360 * .76);
      expect(lens.cy).toBeGreaterThan(600 * .21); expect(lens.cy).toBeLessThan(600 * .66);
      expect(lens.radius).toBeGreaterThan(0);
    }
  });
  it('uses an unmoving lens for Reduce Motion and expands far enough to cover every card corner', () => {
    expect(frostedLensFrame(360, 600, 0, 1, 0, true)).toEqual(frostedLensFrame(360, 600, 100, 1, 0, true));
    const { cx, cy, radius } = frostedLensFrame(360, 600, 3, 1, 1, false);
    for (const [x, y] of [[0, 0], [360, 0], [0, 600], [360, 600]]) {
      expect(radius * .835).toBeGreaterThan(Math.hypot(x - cx, y - cy));
    }
  });
  it('closes the organic outline without a discontinuity at the angular seam', () => {
    expect(frostedBlobRadius(0, 90, 4)).toBeCloseTo(frostedBlobRadius(2 * Math.PI, 90, 4));
  });
});
