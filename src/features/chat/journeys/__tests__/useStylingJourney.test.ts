import React from 'react';
import { shopSummary, useStylingJourney } from '../useStylingJourney';
import { blueprintFromJourney, createJourney } from '../model';
import type { ChatMessage } from '../../types';
const { create, act } = require('react-test-renderer');
const mockGet = jest.fn(), mockSave = jest.fn(), mockPropose = jest.fn(), mockCatalog = jest.fn(), mockPick = jest.fn();
const mockOnline = jest.fn();
jest.mock('../../../../services/signatureStyleService', () => ({ signatureStyleService: { get: (...args: unknown[]) => mockGet(...args), save: (...args: unknown[]) => mockSave(...args) } }));
jest.mock('../../../../services/catalogBrowseService', () => ({ catalogBrowseService: { loadIndex: () => mockCatalog() } }));
jest.mock('../guidedShoppingSearch', () => ({ searchShoppingPriority: (...args: unknown[]) => mockOnline(...args) }));
jest.mock('../journeyService', () => ({ proposeJourney: (...args: unknown[]) => mockPropose(...args), allocateShoppingBudgets: () => undefined, pickCatalogOptions: (...args: unknown[]) => mockPick(...args) }));
let controller: ReturnType<typeof useStylingJourney>;
let messages: ChatMessage[] = [];
let clear: () => void;
const persist = jest.fn(async () => 'session');
let root: any;
const final = () => messages.filter(m => m.stylingJourney).at(-1)!;
function Harness({ initial = [] as ChatMessage[], userId = 'user-a' }) {
  const [state, setState] = React.useState(initial);
  messages = state;
  clear = () => setState([]);
  controller = useStylingJourney({ userId, gender: 'male', messages: state, appendMessage: m => setState(previous => [...previous, m]), persistMessage: persist, loadWardrobe: async () => [] });
  return null;
}
const doAction = (id: string) => act(async () => { await controller.action(final(), id); });
const say = (text: string) => act(async () => { await controller.reply(text); });
beforeEach(async () => {
  jest.clearAllMocks(); messages = []; mockPick.mockReturnValue([]);
  mockGet.mockResolvedValue(null); mockSave.mockResolvedValue({}); mockCatalog.mockResolvedValue([]);
  mockOnline.mockResolvedValue([]);
  mockPropose.mockImplementation(async (s: any) => ({ intro: 'Choose your direction', priorities: s.kind === 'shopping' ? [{ id: 'p', title: 'Loafers', reason: 'An option to confirm', query: 'black loafers', category: 'footwear', wardrobeIds: [] }] : [], directions: s.kind === 'signature' ? [{ id: 'd', styleId: 'minimalist', title: 'Clean lines', reason: 'Simple colors', products: [] }] : [] }));
  await act(async () => { root = create(React.createElement(Harness)); });
});
afterEach(async () => { await act(async () => root.unmount()); });
describe('styling journey conversations', () => {
  it('keeps shopping inside chat, waits for the brief, and searches only after confirmation', async () => {
    await act(async () => { await controller.start('shopping'); });
    await say('Shop for work'); await say('Weekends'); await say('Relaxed');
    expect(mockPropose).not.toHaveBeenCalled();
    await say('Explore all price levels');
    expect(mockPropose).toHaveBeenCalledWith(expect.objectContaining({ answers: expect.objectContaining({ goal: 'Shop for work' }) }), [], 'male');
    expect(mockCatalog).not.toHaveBeenCalled();
    expect(mockOnline).not.toHaveBeenCalled();
    await doAction('shop');
    expect(mockCatalog).toHaveBeenCalledTimes(1);
    expect(mockOnline).toHaveBeenCalledTimes(1);
    expect(final().stylingJourney?.plan?.priorities[0].searchStatus).toBe('empty');
    expect(persist).toHaveBeenCalled();
  });
  it('answers a typed shopping request, asking only what it leaves out', async () => {
    await act(async () => { await controller.start('shopping'); });
    await say('Items for a 3 day vacation to Bali');
    expect(mockPropose).not.toHaveBeenCalled();
    expect(final().text).toBe('Got it. Is there a budget I should keep to?');
    await say('Explore all price levels');
    expect(mockPropose).toHaveBeenCalledTimes(1);
    expect(mockPropose).toHaveBeenCalledWith(expect.objectContaining({ step: 'review', answers: expect.objectContaining({ goal: 'Items for a 3 day vacation to Bali' }) }), [], 'male');
    expect(final().text).toBe('Choose your direction');
  });
  it('saves only after choosing a direction, giving a reason and explicitly confirming', async () => {
    await act(async () => { await controller.start('signature'); });
    for (const answer of ['Polished', 'Work', 'No tight tops', 'Earth tones']) await say(answer);
    const stale = final();
    await doAction('like:minimalist');
    expect(mockSave).not.toHaveBeenCalled();
    await say('I like the palette but want relaxed trousers');
    await act(async () => { await controller.action(stale, 'not-me:minimalist'); });
    expect(final().stylingJourney?.step).toBe('review');
    await doAction('save');
    expect(mockSave).toHaveBeenCalledWith('user-a', expect.objectContaining({ preferredStyles: ['minimalist'], comfort: 'No tight tops', feedback: [expect.objectContaining({ verdict: 'like', reason: 'I like the palette but want relaxed trousers' })] }));
    expect(final().stylingJourney?.saved).toBe(true);
  });
  it('saves explicit negative feedback even when none of the directions feels right', async () => {
    await act(async () => { await controller.start('signature'); });
    for (const answer of ['Polished', 'Work', 'Relaxed', 'Neutrals']) await say(answer);
    await doAction('not-me:minimalist'); await say('It feels too plain'); await doAction('save');
    expect(mockSave).toHaveBeenCalledWith('user-a', expect.objectContaining({ preferredStyles: [], feedback: [expect.objectContaining({ verdict: 'not_me', reason: 'It feels too plain' })] }));
  });
  it('refines the plan the shopper saw instead of starting over', async () => {
    await act(async () => { await controller.start('shopping'); });
    await say('Shoes for the weekend, any price'); // answers where and budget, so straight to suggestions
    await say('I like these, but why are they all black?');
    const sent = mockPropose.mock.calls[mockPropose.mock.calls.length - 1][0];
    expect(sent.refinements).toEqual(['I like these, but why are they all black?']);
    expect(sent.refineFrom).toEqual([expect.objectContaining({ title: 'Loafers', query: 'black loafers', category: 'footwear' })]);
    expect(sent.answers.goal).toBe('Shoes for the weekend, any price');
    expect(messages.map(m => m.text)).toContain('Let me adjust those picks.');
  });
  it('names the additions that came back empty instead of calling them real options', () => {
    expect(shopSummary([{ title: 'Red Top', searchStatus: 'loaded' }, { title: 'Pink Dress', searchStatus: 'empty' }, { title: 'Heeled Sandals', searchStatus: 'empty' }])).toBe('Here are real options for Red Top. I couldn’t find a good match for Pink Dress and Heeled Sandals in your budget—tell me what to change, like another colour or style, or explore all price levels.');
    expect(shopSummary([{ title: 'A', searchStatus: 'loaded' }])).toContain('real options for each addition');
    expect(shopSummary([{ title: 'A', searchStatus: 'empty' }])).toMatch(/^I couldn’t find good matches for A/);
  });
  it('does not leave the previous proposal active after a failed refinement', async () => {
    await act(async () => { await controller.start('shopping'); });
    await say('Shoes for the weekend, any price'); // answers where and budget, so straight to suggestions
    mockPropose.mockRejectedValue(new Error('offline'));
    await say('Actually, I only want white sneakers');
    expect(final().stylingJourney?.plan).toBeUndefined();
    expect(final().stylingJourney?.refinements).toEqual(['Actually, I only want white sneakers']);
    expect(final().stylingJourney?.answers.goal).toBe('Shoes for the weekend, any price');
  });
  it('retains choices and offers retry if a profile write fails', async () => {
    mockSave.mockRejectedValue(new Error('offline'));
    await act(async () => { await controller.start('signature'); });
    for (const answer of ['Polished', 'Work', 'Relaxed', 'Neutrals']) await say(answer);
    await doAction('like:minimalist'); await say('The fit'); await doAction('save');
    expect(final().stylingJourney?.saved).not.toBe(true);
    expect(final().stylingJourney?.selectedStyles).toEqual(['minimalist']);
    expect(final().stylingJourney?.error).toContain('hasn’t been saved');
    mockSave.mockResolvedValue({}); await doAction('save');
    expect(final().stylingJourney?.saved).toBe(true);
  });
  it('does not apply a late generation after the conversation was cleared', async () => {
    let resolve: (v: unknown) => void = () => {};
    mockPropose.mockImplementation(() => new Promise(r => { resolve = r; }));
    await act(async () => { await controller.start('shopping'); });
    for (const answer of ['Shop for work', 'Work', 'Relaxed']) await say(answer);
    let pending: Promise<void>;
    await act(async () => { pending = controller.reply('Explore all price levels'); await Promise.resolve(); });
    await act(async () => { controller.reset(); clear(); });
    await act(async () => { resolve({ intro: 'Late', priorities: [], directions: [] }); await pending!; });
    expect(messages).toEqual([]);
  });
  it('reopens the latest saved question without restarting and permits cancellation', async () => {
    const profile = blueprintFromJourney(createJourney('signature'));
    const s = { ...createJourney('signature', profile), step: 'comfort' as const, answers: { goal: 'Polished', lifestyle: 'Work' } };
    await act(async () => { root.unmount(); root = create(React.createElement(Harness, { initial: [{ id: 'restored', text: 'Comfort?', isUser: false, timestamp: new Date(), stylingJourney: s }] })); });
    expect(controller.active?.step).toBe('comfort');
    await say('cancel');
    expect(controller.active).toBeNull();
    expect(mockPropose).not.toHaveBeenCalled();
  });
});


describe('shopping refinements', () => {
  const startBali = async () => {
    await act(async () => { await controller.start('shopping'); });
    for (const answer of ['Items for a three day vacation to Bali', 'A total for this trip', '200 CAD']) await say(answer);
    await doAction('shop');
  };
  it('applies 200 -> 400 to the actual product filter without regenerating the trip', async () => {
    await startBali();
    const plan = final().stylingJourney!.plan;
    mockPropose.mockClear(); mockCatalog.mockClear(); mockPick.mockClear();
    await say('Increase my budget to 400');
    expect(final().stylingJourney!.answers).toMatchObject({ amount: '400', currency: 'CAD', budgetMode: 'A total for this trip', goal: 'Items for a three day vacation to Bali' });
    expect(final().stylingJourney!.plan!.priorities[0].query).toBe(plan!.priorities[0].query);
    expect(mockPropose).not.toHaveBeenCalled();
    expect(mockCatalog).toHaveBeenCalledTimes(1);
    expect(mockPick).toHaveBeenCalledWith([], expect.anything(), expect.objectContaining({ answers: expect.objectContaining({ amount: '400', currency: 'CAD' }) }), 'male', 1, 6, []);
    expect(final().text).toContain('total budget is now CAD 400');
  });
  it('retains the new budget on a failed refresh and retries without another AI proposal', async () => {
    await startBali();
    mockCatalog.mockRejectedValueOnce(new Error('offline'));
    mockOnline.mockRejectedValueOnce(new Error('offline'));
    await say('Increase my budget to 400');
    expect(final().stylingJourney!.answers.amount).toBe('400');
    expect(final().stylingJourney!.plan!.priorities[0].products).toBeUndefined();
    expect(final().stylingJourney!.error).toContain('Retry options');
    await doAction('shop');
    expect(final().stylingJourney!.error).toBeUndefined();
    expect(final().stylingJourney!.answers.amount).toBe('400');
  });
  it('keeps catalog matches and offers retry when online search fails', async () => {
    mockOnline.mockRejectedValueOnce(new Error('online search unavailable'));
    mockPick.mockReturnValueOnce([{ id: 'catalog-loafers' }]);
    await startBali();
    expect(mockOnline).toHaveBeenCalledWith(expect.objectContaining({ query: 'black loafers' }), 'male', 'ca', expect.anything());
    expect(final().stylingJourney?.plan?.priorities[0]).toMatchObject({ searchStatus: 'loaded', products: [{ id: 'catalog-loafers' }] });
    expect(final().stylingJourney?.error).toContain('Retry options');
  });
  it('edits only the budget and preserves it on reopening', async () => {
    await startBali();
    await doAction('budget'); await say('400');
    const restored = [...messages];
    await act(async () => { root.unmount(); root = create(React.createElement(Harness, { initial: restored })); });
    expect(controller.active!.answers).toMatchObject({ amount: '400', currency: 'CAD', goal: 'Items for a three day vacation to Bali' });
    await say('Reduce my budget by 50');
    expect(final().stylingJourney!.answers.amount).toBe('350');
  });
  it('keeps skipped additions skipped when changing the budget', async () => {
    await startBali();
    await doAction('dismiss:p');
    mockPick.mockClear();
    await say('Increase my budget to 400');
    expect(final().stylingJourney!.dismissedPriorityIds).toContain('p');
    expect(mockPick).not.toHaveBeenCalled();
  });
  it('changes preferences without restarting and automatically loads revised options', async () => {
    await startBali();
    await doAction('edit');
    expect(controller.active!.step).toBe('review');
    expect(controller.active!.answers.amount).toBe('200');
    mockCatalog.mockClear();
    await say('No heels, only flat sandals');
    expect(mockCatalog).toHaveBeenCalledTimes(1);
    expect(final().stylingJourney!.answers.comfort).toContain('No heels');
    expect(final().stylingJourney!.answers.amount).toBe('200');
  });
  it('never applies a skipped positional ID to a different regenerated addition', async () => {
    await startBali();
    await doAction('dismiss:p');
    mockPropose.mockResolvedValueOnce({ intro: 'Updated', priorities: [{ id: 'p', title: 'Shirt', query: 'linen shirt', category: 'tops', reason: 'An option', wardrobeIds: [] }], directions: [] });
    await say('Find a linen shirt instead');
    expect(final().stylingJourney!.dismissedPriorityIds).toEqual([]);
    expect(final().stylingJourney!.skippedAdditions).toEqual([expect.objectContaining({ title: 'Loafers' })]);
    expect(final().stylingJourney!.plan!.priorities[0].searchStatus).toBe('empty');
  });
  it('handles a combined budget and preference change', async () => {
    await startBali();
    await say('Increase my budget to 400 and no heels');
    expect(final().stylingJourney!.answers).toMatchObject({ amount: '400', currency: 'CAD' });
    expect(final().stylingJourney!.answers.comfort).toContain('no heels');
    expect(final().stylingJourney!.plan!.priorities[0].searchStatus).toBe('empty');
  });
  it('does not publish a late product refresh after the conversation is cleared', async () => {
    await startBali();
    let resolve!: (value: unknown[]) => void;
    mockCatalog.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    let pending!: Promise<void>;
    await act(async () => { pending = controller.reply('Increase my budget to 400'); });
    await act(async () => { controller.reset(); clear(); });
    await act(async () => { resolve([]); await pending; });
    expect(messages).toEqual([]);
  });
});
