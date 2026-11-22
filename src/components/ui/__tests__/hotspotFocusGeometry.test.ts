import { buildFocusMaskRects, hotspotAtPoint, layoutHotspotDots } from '../hotspotFocusGeometry';

describe('hotspot focus mask geometry', () => {
  it('separates overlapping garment markers while keeping each inside its item', () => {
    const hotspots = [{ bbox: { x: .1, y: .2, w: .6, h: .5 } }, { bbox: { x: .2, y: .3, w: .5, h: .4 } }];
    const dots = layoutHotspotDots(hotspots, { x: 0, y: 0, w: 300, h: 500 });
    expect(Math.hypot(dots[0].x - dots[1].x, dots[0].y - dots[1].y)).toBeGreaterThanOrEqual(44);
    dots.forEach((point, i) => {
      const b = hotspots[i].bbox;
      expect(point.x).toBeGreaterThanOrEqual(b.x * 300); expect(point.x).toBeLessThanOrEqual((b.x + b.w) * 300);
      expect(point.y).toBeGreaterThanOrEqual(b.y * 500); expect(point.y).toBeLessThanOrEqual((b.y + b.h) * 500);
    });
  });
  it('puts the dot on the detector point, not the box centre', () => {
    const coat = { bbox: { x: .2, y: .1, w: .6, h: .8 }, anchor: { x: .7, y: .35 } };
    expect(layoutHotspotDots([coat], { x: 10, y: 0, w: 300, h: 500 })).toEqual([{ x: 220, y: 175 }]);
  });
  it('prefers a specific garment over a containing outfit set and ignores outside taps', () => {
    const set = { bbox: { x: .1, y: .1, w: .8, h: .8 } };
    const garment = { bbox: { x: .2, y: .2, w: .2, h: .2 } };
    expect(hotspotAtPoint([set, garment], .3, .3)).toBe(garment);
    expect(hotspotAtPoint([set, garment], 0, 0)).toBeNull();
  });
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
