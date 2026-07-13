import { resolveShoppingSearchIntent } from '../utils';

// Regression: some ontology style aliases ("relaxed", "classic", "vintage")
// are also FIT_OR_STYLE_REGEX words. A single such word must count as ONE
// signal, not double-count as both fit and style.
describe('style/fit signal de-duplication', () => {
  it('"relaxed jeans" is a single (fit) signal → clarify', () => {
    const result = resolveShoppingSearchIntent('I want to buy relaxed jeans');
    expect(result.action).toBe('clarify');
    expect(result.baseItem).toBe('jeans');
  });

  it('a fit word + an independent named style = two signals → search', () => {
    // relaxed (fit) + quiet luxury (independent style) = two distinct signals.
    expect(
      resolveShoppingSearchIntent('find me relaxed quiet luxury pants').action
    ).toBe('search');
  });

  it('a non-overlapping style word still counts on its own with a second signal', () => {
    // minimalist (style, not a fit word) + navy (color) = two signals → search.
    expect(
      resolveShoppingSearchIntent('find me a navy minimalist coat').action
    ).toBe('search');
  });
});
