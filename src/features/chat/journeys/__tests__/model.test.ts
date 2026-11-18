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
    expect(s.step).toBe('currency');
    s = answer(s, 'CAD', '90');
    expect(s.step).toBe('review');
    expect(journeyBudget(s)).toEqual({ currency: 'CAD', ceiling: 90 });

    expect(answerJourney(createJourney('shopping'), 'Linen shirts for a beach wedding, any price').step).toBe('review');
    const full = answerJourney(createJourney('shopping'), 'Sandals for my Bali trip, under 80 CAD each');
    expect(full.step).toBe('review');
    expect(journeyBudget(full)).toEqual({ currency: 'CAD', ceiling: 80 });
    const total = answerJourney(createJourney('shopping'), 'Office outfits, total budget 300 USD');
    expect(total.answers).toMatchObject({ budgetMode: 'A total for this trip', currency: 'USD', amount: '300' });
  });
  it('never guesses the currency of a typed amount and skips comfort for typed requests', () => {
    let s = answerJourney(createJourney('shopping', { comfort: 'No tight tops' } as any), 'Jeans under $100');
    expect(s.step).toBe('lifestyle'); // nothing says what they are for
    expect(s.answers.comfort).toBe('No tight tops');
    s = answerJourney(s, 'Weekends and downtime');
    expect(s.step).toBe('currency');
    expect(journeyQuestion(s).text).toContain('Is that 100 in USD or CAD?');
    s = answerJourney(s, 'USD');
    expect(s.step).toBe('review');
    expect(journeyBudget(s)).toEqual({ currency: 'USD', ceiling: 100 });
    expect(answerJourney(createJourney('signature'), 'Polished but relaxed').step).toBe('lifestyle');
  });
  it('does not invent currency or interpret an ambiguous budget', () => {
    let s = answer(createJourney('shopping'), 'Shop for work', 'Work', 'Comfort');
    expect(answerJourney(s, '150').step).toBe('budgetMode');
    s = answer(s, 'A limit per piece');
    expect(answerJourney(s, 'EUR').error).toBeTruthy();
    s = answer(s, 'CAD');
    expect(s.step).toBe('amount');
    for (const value of ['-5', '0', '100 and 200', 'NaN', 'Infinity']) expect(answerJourney(s, value).error).toBeTruthy();
    s = answer(s, '150');
    expect(journeyBudget(s)).toEqual({ currency: 'CAD', ceiling: 150 });
  });
  it('allocates a total without exceeding it, and can explore all price levels', () => {
    const s = answer(createJourney('shopping'), 'Help me find useful additions', 'Work', 'Relaxed', 'A total for this trip', 'USD', '100');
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
