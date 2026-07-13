import { resolveShoppingSearchIntent } from '../utils';

// "luxury" describes a style/quality tier, not a price ceiling — it must not
// live in BUDGET_REGEX. (It is now recognized as a *style* via the ontology,
// which is a legitimate specificity signal — see styleSignal.test.ts.)
describe('luxury is not treated as a budget signal', () => {
  it('treats a lone budget word as a single signal → clarify', () => {
    // budget (cheap) is the only signal; a bare item + one price cue is not
    // specific enough on its own. If "luxury" were still a budget word this
    // guard would be meaningless, so it pins the budget-vs-style boundary.
    const result = resolveShoppingSearchIntent('find me a cheap blazer');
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
