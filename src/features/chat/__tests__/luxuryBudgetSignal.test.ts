import { resolveShoppingSearchIntent } from '../utils';

// "luxury" describes a style/quality tier, not a price ceiling. When it was
// part of BUDGET_REGEX, a quiet-luxury shopping request counted "luxury" as a
// budget signal — inflating specificity and mislabeling the intent.
describe('luxury is not treated as a budget signal', () => {
  it('does not let "luxury" stand in as a second specificity signal', () => {
    // occasion (dinner) is the only real signal. With "luxury" counted as a
    // budget signal this wrongly reached 2 signals → search; it should clarify.
    const result = resolveShoppingSearchIntent('find me a luxury blazer for dinner');
    expect(result.action).toBe('clarify');
  });

  it('still searches when a genuine second signal is present', () => {
    // color (navy) + occasion (dinner) = two real signals → search.
    const result = resolveShoppingSearchIntent('find me a navy blazer for dinner');
    expect(result.action).toBe('search');
  });

  it('still treats real budget words as a signal', () => {
    // fit (relaxed) + budget (affordable) = two real signals → search.
    const result = resolveShoppingSearchIntent('find me an affordable relaxed blazer');
    expect(result.action).toBe('search');
  });
});
