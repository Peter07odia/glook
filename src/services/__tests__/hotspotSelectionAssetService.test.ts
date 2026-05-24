import { normalizedBboxToCrop } from '../hotspotSelectionGeometry';

describe('hotspot asset extraction crop', () => {
  it('converts normalized bounds to a padded pixel crop within the source image', () => {
    expect(
      normalizedBboxToCrop(
        { x: 0.2, y: 0.1, w: 0.4, h: 0.5 },
        { width: 1000, height: 1200 },
        0.05,
      ),
    ).toEqual({
      originX: 180,
      originY: 90,
      width: 440,
      height: 660,
    });
  });

  it('bounds padding at image edges for a combined set crop', () => {
    expect(
      normalizedBboxToCrop(
        { x: 0, y: 0.02, w: 0.98, h: 0.96 },
        { width: 600, height: 800 },
        0.08,
      ),
    ).toEqual({
      originX: 0,
      originY: 0,
      width: 600,
      height: 800,
    });
  });
});
