import {
  selectionToPixelCrop,
  validateSelection,
} from './selection';

describe('flat-lay source selection', () => {
  it('validates a normalized selected region', () => {
    expect(
      validateSelection({
        mode: 'hotspot',
        bbox: { x: 0.2, y: 0.1, w: 0.4, h: 0.5 },
      }),
    ).toEqual({ x: 0.2, y: 0.1, w: 0.4, h: 0.5 });
  });

  it('rejects selections smaller than five percent or outside the source', () => {
    expect(() => validateSelection({
      mode: 'custom_crop',
      bbox: { x: 0.2, y: 0.1, w: 0.04, h: 0.5 },
    })).toThrow('Selected region is too small');
    expect(() => validateSelection({
      mode: 'hotspot',
      bbox: { x: 0.8, y: 0.1, w: 0.3, h: 0.5 },
    })).toThrow('Selected region must be inside the image');
  });

  it('maps normalized bounds into exact pixel crop geometry', () => {
    expect(
      selectionToPixelCrop(
        { x: 0.2, y: 0.1, w: 0.4, h: 0.5 },
        { width: 1000, height: 1200 },
      ),
    ).toEqual({ x: 200, y: 120, width: 400, height: 600 });
  });
});
