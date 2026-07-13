import { shouldTruncateMessage, truncateMessage } from '../messageTruncation';

describe('shouldTruncateMessage', () => {
  it('truncates text with more than 3 line breaks', () => {
    expect(shouldTruncateMessage('a\nb\nc\nd\ne', false)).toBe(true);
  });

  it('truncates a long single line that will wrap past the limit', () => {
    const long = 'Found one option for a clean white tee — '.repeat(6);
    expect(shouldTruncateMessage(long, false)).toBe(true);
  });

  it('does not truncate short text', () => {
    expect(shouldTruncateMessage('No problem — casual or dressier?', false)).toBe(false);
  });

  it('never truncates when already expanded', () => {
    const long = 'x'.repeat(500);
    expect(shouldTruncateMessage(long, true)).toBe(false);
  });
});

describe('truncateMessage', () => {
  it('caps a long line and adds an ellipsis', () => {
    const long = 'word '.repeat(80);
    const out = truncateMessage(long);
    expect(out.length).toBeLessThan(long.length);
    expect(out.endsWith('…')).toBe(true);
  });

  it('caps by line count', () => {
    expect(truncateMessage('a\nb\nc\nd\ne')).toBe('a\nb\nc…');
  });

  it('leaves short text unchanged', () => {
    expect(truncateMessage('casual or dressier?')).toBe('casual or dressier?');
  });
});
