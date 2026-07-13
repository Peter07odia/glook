import { sanitizeStreamingText } from '../streamingText';

describe('sanitizeStreamingText', () => {
  it('renders complete item tags as their names', () => {
    expect(sanitizeStreamingText('Try [w:Black Blazer] with jeans')).toBe(
      'Try Black Blazer with jeans'
    );
    expect(sanitizeStreamingText('Consider [s:Linen midi skirt] too')).toBe(
      'Consider Linen midi skirt too'
    );
  });

  it('hides an incomplete trailing tag still being streamed', () => {
    // The closing bracket has not arrived yet — do not flash raw "[w:Black Mini Dre".
    expect(sanitizeStreamingText('A relaxed look: [w:Black Mini Dre')).toBe(
      'A relaxed look:'
    );
  });

  it('hides a trailing tag that only just opened', () => {
    expect(sanitizeStreamingText('Pair it with [')).toBe('Pair it with');
    expect(sanitizeStreamingText('Pair it with [w:')).toBe('Pair it with');
  });

  it('leaves plain streamed text untouched', () => {
    expect(sanitizeStreamingText('Here is a quiet luxury idea')).toBe(
      'Here is a quiet luxury idea'
    );
  });

  it('handles empty input', () => {
    expect(sanitizeStreamingText('')).toBe('');
  });
});
