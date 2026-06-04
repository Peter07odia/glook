import { buildFocusMaskRects } from '../hotspotFocusGeometry';

describe('hotspot focus mask geometry', () => {
  it('dims only the area around the selected rectangle', () => {
    const regions = buildFocusMaskRects(
      { x: 0, y: 0, w: 300, h: 500 },
      { x: 60, y: 100, w: 100, h: 180 },
    );

    expect(regions).toEqual([
      { x: 0, y: 0, w: 300, h: 100 },
      { x: 0, y: 280, w: 300, h: 220 },
      { x: 0, y: 100, w: 60, h: 180 },
      { x: 160, y: 100, w: 140, h: 180 },
    ]);
  });
});
