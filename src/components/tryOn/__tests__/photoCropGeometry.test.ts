import {
  clampTranslation,
  computeCropRect,
  computeSelectionCropRect,
  fitImageWithin,
  getCoverScale,
} from '../photoCropGeometry';

const WINDOW = { width: 300, height: 400 }; // 3:4 crop window

describe('getCoverScale', () => {
  it('scales the image so it fully covers the crop window', () => {
    // Tall image: width is the binding side.
    expect(getCoverScale({ width: 1000, height: 2000 }, WINDOW)).toBe(0.3);
    // Wide image: height is the binding side.
    expect(getCoverScale({ width: 2000, height: 1000 }, WINDOW)).toBe(0.4);
    // Same aspect: both sides bind equally.
    expect(getCoverScale({ width: 600, height: 800 }, WINDOW)).toBe(0.5);
  });
});

describe('fitImageWithin', () => {
  it('fits portrait and landscape images without changing their aspect ratio', () => {
    expect(fitImageWithin({ width: 600, height: 1200 }, { width: 300, height: 400 })).toEqual({
      width: 200,
      height: 400,
    });
    expect(fitImageWithin({ width: 1200, height: 600 }, { width: 300, height: 400 })).toEqual({
      width: 300,
      height: 150,
    });
  });
});

describe('clampTranslation', () => {
  it('allows no panning when the image exactly fills the window', () => {
    const image = { width: 600, height: 800 }; // same 3:4 aspect
    expect(
      clampTranslation({ scale: 1, translateX: 50, translateY: -80 }, image, WINDOW)
    ).toEqual({ x: 0, y: 0 });
  });

  it('allows panning only along the axis with slack', () => {
    const image = { width: 1000, height: 2000 }; // displays 300x600 at scale 1
    const clamped = clampTranslation(
      { scale: 1, translateX: 40, translateY: -500 },
      image,
      WINDOW
    );
    expect(clamped.x).toBe(0); // no horizontal slack
    expect(clamped.y).toBe(-100); // (600-400)/2 max vertical pan
  });

  it('grows the pan range with zoom', () => {
    const image = { width: 600, height: 800 };
    const clamped = clampTranslation(
      { scale: 2, translateX: 9999, translateY: -9999 },
      image,
      WINDOW
    );
    // Displayed size at 2x is 600x800 (cover scale 0.5 * zoom 2 = 1).
    expect(clamped.x).toBe(150); // (600-300)/2
    expect(clamped.y).toBe(-200); // (800-400)/2
  });
});

describe('computeCropRect', () => {
  const image = { width: 600, height: 800 }; // same aspect as window

  it('returns the full image for the untouched cover fit', () => {
    expect(
      computeCropRect({ scale: 1, translateX: 0, translateY: 0 }, image, WINDOW)
    ).toEqual({ originX: 0, originY: 0, width: 600, height: 800 });
  });

  it('returns the centered half of the image at 2x zoom', () => {
    expect(
      computeCropRect({ scale: 2, translateX: 0, translateY: 0 }, image, WINDOW)
    ).toEqual({ originX: 150, originY: 200, width: 300, height: 400 });
  });

  it('follows panning: dragging the image right reveals its left edge', () => {
    // At 2x, max pan right is +150 screen px -> crop starts at the left edge.
    expect(
      computeCropRect({ scale: 2, translateX: 150, translateY: 0 }, image, WINDOW)
    ).toEqual({ originX: 0, originY: 200, width: 300, height: 400 });
  });

  it('never produces a rect outside the image bounds, even unclamped', () => {
    const rect = computeCropRect(
      { scale: 1.37, translateX: 5000, translateY: -5000 },
      { width: 613, height: 811 },
      WINDOW
    );
    expect(rect.originX).toBeGreaterThanOrEqual(0);
    expect(rect.originY).toBeGreaterThanOrEqual(0);
    expect(rect.originX + rect.width).toBeLessThanOrEqual(613);
    expect(rect.originY + rect.height).toBeLessThanOrEqual(811);
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.height).toBeGreaterThan(0);
  });

  it('uses whole pixels (image manipulator requires integers)', () => {
    const rect = computeCropRect(
      { scale: 1.33, translateX: 7, translateY: -12 },
      { width: 1013, height: 1511 },
      WINDOW
    );
    for (const value of Object.values(rect)) {
      expect(Number.isInteger(value)).toBe(true);
    }
  });
});

describe('computeSelectionCropRect', () => {
  const image = { width: 600, height: 800 };

  it('maps independently adjusted edges to an arbitrary source crop', () => {
    expect(
      computeSelectionCropRect(
        { scale: 1, translateX: 0, translateY: 0 },
        { x: 60, y: 40, width: 180, height: 280 },
        image,
        WINDOW,
      ),
    ).toEqual({ originX: 120, originY: 80, width: 360, height: 560 });
  });

  it('accounts for photo zoom and pan as well as the free-form frame', () => {
    expect(
      computeSelectionCropRect(
        { scale: 2, translateX: 150, translateY: 0 },
        { x: 75, y: 100, width: 150, height: 200 },
        image,
        WINDOW,
      ),
    ).toEqual({ originX: 75, originY: 300, width: 150, height: 200 });
  });
});
