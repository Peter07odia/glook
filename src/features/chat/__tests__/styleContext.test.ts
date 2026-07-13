import { buildStyleDnaContext } from '../styleContext';

describe('buildStyleDnaContext', () => {
  it('returns the style DNA line when a style is named', () => {
    expect(buildStyleDnaContext('a quiet luxury dinner look')).toMatch(/quiet luxury style DNA/i);
  });

  it('resolves via an alias too', () => {
    expect(buildStyleDnaContext('give me an old money vibe')).toMatch(/quiet luxury style DNA/i);
  });

  it('returns null when no style is named', () => {
    expect(buildStyleDnaContext('find me shoes')).toBeNull();
  });
});
