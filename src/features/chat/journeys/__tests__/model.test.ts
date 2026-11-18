import { answerJourney, blueprintFromJourney, createJourney, journeyBudget, journeyQuestion, parseSignatureStyle, signatureStyleContext } from '../model';

const answer = (s: ReturnType<typeof createJourney>, ...values: string[]) => values.reduce(answerJourney, s);
describe('guided styling intake', () => {
  it('asks one question at a time and waits for an optional budget decision', () => {
    let s = createJourney('shopping');
    expect(journeyQuestion(s).text).toContain('add to your wardrobe');
    s = answer(s, 'Refresh my everyday wardrobe', 'Weekends', 'Roomy fits');
    expect(s.step).toBe('budgetMode');
    expect(journeyBudget(s)).toBeNull();
    s = answer(s, 'Explore all price levels');
    expect(s.step).toBe('review');
    expect(s.answers.goal).toBe('Refresh my everyday wardrobe');
    expect(journeyBudget(s)).toBeNull();
  });
  it('asks only what a typed request leaves out', () => {
    const bali = 'I want some items for a 3 days vacation to Bali. It should be a good selection for the location';
    let s = answerJourney(createJourney('shopping'), bali);
    expect(s.step).toBe('budgetMode'); // the trip answers "where"; the budget is still open
    expect(journeyQuestion(s).text).toBe('Got it. Is there a budget I should keep to?');
    expect(s.answers.goal).toBe(bali);
    s = answerJourney(s, 'A limit per piece');
    expect(s.step).toBe('amount');
    s = answer(s, '90 CAD');
    expect(s.step).toBe('review');
    expect(journeyBudget(s)).toEqual({ currency: 'CAD', ceiling: 90 });

    expect(answerJourney(createJourney('shopping'), 'Linen shirts for a beach wedding, any price').step).toBe('review');
    const full = answerJourney(createJourney('shopping'), 'Sandals for my Bali trip, under 80 CAD each');
    expect(full.step).toBe('review');
    expect(journeyBudget(full)).toEqual({ currency: 'CAD', ceiling: 80 });
    const total = answerJourney(createJourney('shopping'), 'Office outfits, total budget 300 USD');
    expect(total.answers).toMatchObject({ budgetMode: 'A total for this trip', currency: 'USD', amount: '300' });
  });
  it('uses the session currency without asking a separate question and skips comfort for typed requests', () => {
    let s = answerJourney(createJourney('shopping', { comfort: 'No tight tops' } as any), 'Jeans under $100');
    expect(s.step).toBe('lifestyle'); // nothing says what they are for
    expect(s.answers.comfort).toBe('No tight tops');
    s = answerJourney(s, 'Weekends and downtime');
    expect(s.answers.currency).toBe('USD');
    expect(s.step).toBe('review');
    expect(journeyBudget(s)).toEqual({ currency: 'USD', ceiling: 100 });
    expect(answerJourney(createJourney('signature'), 'Polished but relaxed').step).toBe('lifestyle');
  });
  it('does not invent currency or interpret an ambiguous budget', () => {
    let s = answer(createJourney('shopping'), 'Shop for work', 'Work', 'Comfort');
    expect(answerJourney(s, '150').step).toBe('budgetMode');
    s = answer(s, 'A limit per piece');
    expect(answerJourney(s, 'EUR').error).toBeTruthy();
    s = { ...s, answers: { ...s.answers, currency: 'CAD' } };
    expect(s.step).toBe('amount');
    for (const value of ['-5', '-5 CAD', '0', '100 and 200', '200 CAD and 400', 'NaN', 'Infinity']) expect(answerJourney(s, value).error).toBeTruthy();
    s = answer(s, '150');
    expect(journeyBudget(s)).toEqual({ currency: 'CAD', ceiling: 150 });
  });
  it('allocates a total without exceeding it, and can explore all price levels', () => {
    const s = answer(createJourney('shopping'), 'Help me find useful additions', 'Work', 'Relaxed', 'A total for this trip', '100 USD');
    expect(journeyBudget(s, 3)).toEqual({ currency: 'USD', ceiling: 33.33 });
    expect(journeyBudget({ ...s, answers: { ...s.answers, budgetMode: 'Explore all price levels' } }, 3)).toBeNull();
  });
  it('retains editable user words and distinguishes visual feedback from wear', () => {
    const s = answer(createJourney('signature'), 'Polished without feeling formal', 'Office and weekends', 'No tight tops', 'Earth tones');
    const profile = blueprintFromJourney({ ...s, selectedStyles: ['minimalist'], feedback: [
      { id: 'a', styleId: 'minimalist', verdict: 'like', reason: 'The colors', itemIds: ['shirt'], at: '2026-11-16' },
      { id: 'b', styleId: 'minimalist', verdict: 'worn', reason: 'The trousers felt uncomfortable', itemIds: ['trousers'], at: '2026-11-16' },
    ] });
    expect(s.step).toBe('review');
    expect(parseSignatureStyle(profile)).toEqual(profile);
    expect(signatureStyleContext(profile)).toContain('Visually liked minimalist');
    expect(signatureStyleContext(profile)).toContain('User reported wearing minimalist: The trousers felt uncomfortable');
    expect(signatureStyleContext(profile)).toContain('current request can override');
    expect(profile.comfort).toBe('No tight tops');
    expect(parseSignatureStyle({ version: 999 })).toBeNull();
  });
});


describe('budget refinements', () => {
  const { refineShoppingBudget } = require('../model');
  const state = { ...createJourney('shopping'), step: 'review' as const, answers: { goal: 'Bali for three days', amount: '200', currency: 'CAD', budgetMode: 'A total for this trip' } };
  it.each([['Increase my budget to 400', '400'], ['Set my budget to 1,200.50', '1200.5'], ['Increase my budget by 50', '250'], ['Reduce my budget by 50', '150']])('parses %s', (text, amount) => {
    expect(refineShoppingBudget(state, text).answers).toMatchObject({ amount, currency: 'CAD', goal: state.answers.goal, budgetMode: state.answers.budgetMode });
  });
  it.each(['Budget -400', 'Budget 0', 'Budget 200 or 400', 'Do not increase my budget to 400', 'Budget 400.555', 'Increase my budget'])('clarifies %s without changing the amount', text => {
    const result = refineShoppingBudget(state, text);
    expect(result.error).toBeTruthy(); expect(result.answers.amount).toBe('200');
  });
  it('does not mistake a trip duration or a size for money', () => {
    expect(refineShoppingBudget(state, 'Make it a 4 day trip')).toBeNull();
    expect(refineShoppingBudget(state, 'Size 8 sandals')).toBeNull();
  });
});


describe('currency question removal', () => {
  it('preserves CAD while proceeding directly from budget type to amount', () => {
    const s = answer(createJourney('shopping', undefined, 'CAD'), 'A three day Bali vacation', 'A total for this trip');
    expect(s.step).toBe('amount');
    expect(journeyQuestion(s).text).toBe('What is your total budget in CAD?');
    expect(answerJourney(s, '200').answers.currency).toBe('CAD');
  });
  it('resumes a legacy currency question as an amount question', () => {
    const legacy = { ...createJourney('shopping'), step: 'currency' as const, typedBrief: true, answers: { goal: 'Bali vacation', lifestyle: 'Trip', budgetMode: 'A total for this trip', currency: 'CAD' } };
    const next = answerJourney(legacy, '200');
    expect(next.step).toBe('review');
    expect(next.answers).toMatchObject({ currency: 'CAD', amount: '200' });
  });
});
