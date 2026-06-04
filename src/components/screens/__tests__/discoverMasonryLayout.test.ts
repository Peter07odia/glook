import {
  DEFAULT_MASONRY_ASPECT_RATIO,
  resolveMasonryAspectRatio,
  splitMasonryColumns,
} from '../discoverMasonryLayout';

describe('Discover masonry layout', () => {
  it('flows feed order into two independent staggered columns', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];

    expect(splitMasonryColumns(items)).toEqual([
      ['a', 'c', 'e'],
      ['b', 'd'],
    ]);
  });

  it('uses each image natural ratio for variable-height cards', () => {
    expect(resolveMasonryAspectRatio(400, 800)).toBe(0.5);
    expect(resolveMasonryAspectRatio(500, 500)).toBe(1);
  });

  it('uses the portrait fallback for invalid image dimensions', () => {
    expect(resolveMasonryAspectRatio(0, 800)).toBe(DEFAULT_MASONRY_ASPECT_RATIO);
    expect(resolveMasonryAspectRatio(Number.NaN, 800)).toBe(DEFAULT_MASONRY_ASPECT_RATIO);
  });
});
