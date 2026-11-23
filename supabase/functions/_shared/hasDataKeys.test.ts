import { parseHasDataKeys, shouldTryNextKey } from './hasDataKeys';

describe('HasData key rotation', () => {
  it('reads keys from the list and the single key, in order, without repeats', () => {
    expect(parseHasDataKeys(' a, b ,,a', 'c')).toEqual(['a', 'b', 'c']);
    expect(parseHasDataKeys(undefined, 'only')).toEqual(['only']);
    expect(parseHasDataKeys(null, '')).toEqual([]);
  });

  it('moves to the next account only when another account could succeed', () => {
    for (const status of [0, 401, 402, 403, 429, 500, 503]) expect(shouldTryNextKey(status)).toBe(true);
    for (const status of [400, 404, 422]) expect(shouldTryNextKey(status)).toBe(false);
  });
});
