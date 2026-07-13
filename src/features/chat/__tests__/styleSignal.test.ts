import { resolveShoppingSearchIntent } from '../utils';

// A recognized style (from the shared ontology) is a real specificity signal.
describe('style as a shopping specificity signal', () => {
  it('style + occasion = two signals → search', () => {
    expect(
      resolveShoppingSearchIntent('find me a quiet luxury blazer for dinner').action
    ).toBe('search');
  });

  it('a style alone is one signal → clarify', () => {
    expect(
      resolveShoppingSearchIntent('find me a quiet luxury blazer').action
    ).toBe('clarify');
  });

  it('a recognized style + color = two signals → search', () => {
    expect(
      resolveShoppingSearchIntent('find me a navy minimalist coat').action
    ).toBe('search');
  });
});
