import { buildProfileSkeletonRows } from '../profileSkeletonLayout';

describe('profile skeleton layout', () => {
  it('groups placeholders into explicit three-column rows', () => {
    expect(buildProfileSkeletonRows(8, 3)).toEqual([
      [0, 1, 2],
      [3, 4, 5],
      [6, 7],
    ]);
  });

  it('returns no rows when columns are invalid', () => {
    expect(buildProfileSkeletonRows(8, 0)).toEqual([]);
  });
});
