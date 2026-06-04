import {
  createInitialCropSelection,
  moveCropSelection,
  resizeCropSelection,
} from '../cropSelectionState';

describe('Discover crop selection geometry', () => {
  it('starts from the active hotspot and otherwise seeds an inset full-look selection', () => {
    expect(createInitialCropSelection({ x: 0.2, y: 0.15, w: 0.4, h: 0.5 })).toEqual({
      x: 0.2,
      y: 0.15,
      w: 0.4,
      h: 0.5,
    });
    expect(createInitialCropSelection()).toEqual({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
  });

  it('moves a crop while keeping it entirely inside the image', () => {
    expect(moveCropSelection({ x: 0.7, y: 0.7, w: 0.25, h: 0.25 }, 0.3, 0.3)).toEqual({
      x: 0.75,
      y: 0.75,
      w: 0.25,
      h: 0.25,
    });
  });

  it('resizes from a corner without making the confirmed selection too small', () => {
    expect(
      resizeCropSelection({ x: 0.2, y: 0.2, w: 0.3, h: 0.3 }, 'bottomRight', -0.5, -0.5),
    ).toEqual({ x: 0.2, y: 0.2, w: 0.05, h: 0.05 });
  });
});
