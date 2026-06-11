import {
  ClarificationStep,
  DONE_CONFIRMATION_MESSAGE,
  applyClarificationChip,
  applyTypedClarificationReply,
  buildClarifiedSearchQuery,
  detectFilledSlots,
  getSlotOrderForItem,
  resolveShoppingSearchIntent,
  startShoppingClarification,
} from '../utils';
import { ClarificationChip, ShoppingClarificationState } from '../types';

const expectAskSlot = (step: ClarificationStep) => {
  expect(step.kind).toBe('ask_slot');
  if (step.kind !== 'ask_slot') throw new Error('expected ask_slot step');
  return step;
};

const expectConfirm = (step: ClarificationStep) => {
  expect(step.kind).toBe('confirm_done');
  if (step.kind !== 'confirm_done') throw new Error('expected confirm_done step');
  return step;
};

const expectSearch = (step: ClarificationStep) => {
  expect(step.kind).toBe('search');
  if (step.kind !== 'search') throw new Error('expected search step');
  return step;
};

const chipByLabel = (chips: ClarificationChip[], label: string): ClarificationChip => {
  const chip = chips.find(candidate => candidate.label === label);
  if (!chip) throw new Error(`chip "${label}" not found in [${chips.map(c => c.label).join(', ')}]`);
  return chip;
};

describe('startShoppingClarification', () => {
  it('starts a vague jeans request with the fit question and fit chips', () => {
    const step = expectAskSlot(startShoppingClarification('jeans', 'I want to buy a jean'));

    expect(step.message).toBe('What fit are you looking for?');
    expect(step.chips.map(chip => chip.label)).toEqual([
      'Relaxed fit',
      'Straight fit',
      'Slim fit',
      'Bootcut',
    ]);
    expect(step.chips.every(chip => chip.action === 'select_slot' && chip.slot === 'fit')).toBe(true);
    expect(step.state.pendingSlot).toBe('fit');
    expect(step.state.askedSlots).toContain('fit');
  });

  it('skips slots already present in the original message', () => {
    const step = expectAskSlot(startShoppingClarification('jeans', 'I want to buy relaxed jeans'));

    expect(step.state.selectedSlots.fit).toBe('relaxed');
    expect(step.message).toMatch(/where do you want to wear/i);
    expect(step.state.pendingSlot).toBe('occasion');
  });

  it('never asks footwear for a fit', () => {
    const step = expectAskSlot(startShoppingClarification('sneakers', 'I want to buy sneakers'));

    expect(getSlotOrderForItem('sneakers')).not.toContain('fit');
    expect(step.state.pendingSlot).toBe('occasion');
  });
});

describe('applyClarificationChip', () => {
  const begin = () => expectAskSlot(startShoppingClarification('jeans', 'I want to buy a jean'));

  it('follows every slot selection with the Yes/No done confirmation', () => {
    const fitStep = begin();
    const confirm = expectConfirm(
      applyClarificationChip(fitStep.state, chipByLabel(fitStep.chips, 'Relaxed fit'))
    );

    expect(confirm.message).toBe(DONE_CONFIRMATION_MESSAGE);
    expect(confirm.chips.map(chip => chip.label)).toEqual(['Yes', 'No']);
    expect(confirm.state.selectedSlots.fit).toBe('relaxed fit');
    expect(confirm.state.awaitingDoneConfirmation).toBe(true);
  });

  it('builds the accumulated search query when the user taps Yes', () => {
    const fitStep = begin();
    const confirm = expectConfirm(
      applyClarificationChip(fitStep.state, chipByLabel(fitStep.chips, 'Relaxed fit'))
    );
    const search = expectSearch(
      applyClarificationChip(confirm.state, chipByLabel(confirm.chips, 'Yes'))
    );

    expect(search.searchQuery).toBe('relaxed fit jeans');
  });

  it('asks the next missing slot on No and never repeats fit', () => {
    const fitStep = begin();
    const confirm = expectConfirm(
      applyClarificationChip(fitStep.state, chipByLabel(fitStep.chips, 'Relaxed fit'))
    );
    const next = expectAskSlot(
      applyClarificationChip(confirm.state, chipByLabel(confirm.chips, 'No'))
    );

    expect(next.state.pendingSlot).toBe('occasion');
    expect(next.message).toMatch(/where do you want to wear/i);
    expect(next.chips.map(chip => chip.label)).toEqual(['Casual', 'Work', 'Night out', 'Travel']);
  });

  it('walks fit, occasion, color, budget in order and searches once everything is collected', () => {
    let step: ClarificationStep = begin();
    const visited: string[] = [];
    const answers: Record<string, string> = {
      fit: 'Relaxed fit',
      occasion: 'Work',
      color: 'Dark wash',
      budget: 'Under $100',
    };

    for (let i = 0; i < 4; i += 1) {
      const ask = expectAskSlot(step);
      const slot = ask.state.pendingSlot as string;
      expect(visited).not.toContain(slot);
      visited.push(slot);

      const confirm = expectConfirm(
        applyClarificationChip(ask.state, chipByLabel(ask.chips, answers[slot]))
      );
      step = applyClarificationChip(confirm.state, chipByLabel(confirm.chips, 'No'));
    }

    expect(visited).toEqual(['fit', 'occasion', 'color', 'budget']);
    const search = expectSearch(step);
    expect(search.searchQuery).toBe('dark wash relaxed fit jeans for work under $100');
  });

  it('omits budget from the query when the user picks No budget', () => {
    const fitStep = begin();
    const fitConfirm = expectConfirm(
      applyClarificationChip(fitStep.state, chipByLabel(fitStep.chips, 'Slim fit'))
    );
    const budgetAsk = expectAskSlot(
      applyClarificationChip(
        { ...fitConfirm.state, askedSlots: ['fit', 'occasion', 'color'] },
        chipByLabel(fitConfirm.chips, 'No')
      )
    );
    expect(budgetAsk.state.pendingSlot).toBe('budget');

    const budgetConfirm = expectConfirm(
      applyClarificationChip(budgetAsk.state, chipByLabel(budgetAsk.chips, 'No budget'))
    );
    const search = expectSearch(
      applyClarificationChip(budgetConfirm.state, chipByLabel(budgetConfirm.chips, 'Yes'))
    );

    expect(search.searchQuery).toBe('slim fit jeans');
  });
});

describe('applyTypedClarificationReply', () => {
  const pendingFit = (): ShoppingClarificationState =>
    expectAskSlot(startShoppingClarification('jeans', 'I want to buy a jean')).state;

  it('fills multiple slots from a typed reply like "dark wash under $100"', () => {
    const confirm = expectConfirm(applyTypedClarificationReply(pendingFit(), 'dark wash under $100'));

    expect(confirm.state.selectedSlots.color).toBe('dark wash');
    expect(confirm.state.selectedSlots.budget).toBe('under $100');
    expect(confirm.message).toBe(DONE_CONFIRMATION_MESSAGE);
  });

  it('searches with everything collected after a typed yes', () => {
    const confirm = expectConfirm(applyTypedClarificationReply(pendingFit(), 'dark wash under $100'));
    const search = expectSearch(applyTypedClarificationReply(confirm.state, 'yes'));

    expect(search.searchQuery).toBe('dark wash jeans under $100');
  });

  it('moves to the next question after a typed no', () => {
    const confirm = expectConfirm(applyTypedClarificationReply(pendingFit(), 'relaxed fit please'));
    const next = expectAskSlot(applyTypedClarificationReply(confirm.state, 'no'));

    expect(next.state.pendingSlot).toBe('occasion');
  });

  it.each(['Hi', 'Hello', 'nonse', 'thanks', 'ok'])(
    'exits the clarification flow for the generic message "%s" instead of searching',
    message => {
      expect(applyTypedClarificationReply(pendingFit(), message).kind).toBe('exit');
    }
  );

  it('recognises wash names as color answers even mid-clarification', () => {
    const confirm = expectConfirm(applyTypedClarificationReply(pendingFit(), 'stone wash'));

    expect(confirm.state.selectedSlots.color).toBe('stone wash');
  });

  it('exits for questions so Gemini handles them, even when they mention slot words', () => {
    expect(applyTypedClarificationReply(pendingFit(), 'what should I wear to a wedding?').kind).toBe('exit');
  });

  it('exits for unrecognised free text instead of polluting the search query', () => {
    expect(applyTypedClarificationReply(pendingFit(), 'random gibberish words').kind).toBe('exit');
  });
});

describe('detectFilledSlots / buildClarifiedSearchQuery', () => {
  it('extracts fit, color, occasion, and budget from free text', () => {
    expect(detectFilledSlots('relaxed dark wash for work under $100')).toEqual({
      fit: 'relaxed',
      color: 'dark wash',
      occasion: 'work',
      budget: 'under $100',
    });
  });

  it('keeps prefix occasions in front of the item', () => {
    const state: ShoppingClarificationState = {
      baseItem: 'jeans',
      originalQuery: '',
      selectedSlots: { fit: 'straight fit', occasion: 'casual' },
      askedSlots: [],
      pendingSlot: null,
      awaitingDoneConfirmation: false,
    };

    expect(buildClarifiedSearchQuery(state)).toBe('casual straight fit jeans');
  });
});

describe('end-to-end vague request handling', () => {
  it('routes "I want to buy a jean" into clarification, not search', () => {
    const resolution = resolveShoppingSearchIntent('I want to buy a jean');

    expect(resolution.action).toBe('clarify');
    if (resolution.action !== 'clarify') throw new Error('expected clarify');

    const first = expectAskSlot(
      startShoppingClarification(resolution.baseItem, resolution.originalQuery)
    );
    expect(first.state.baseItem).toBe('jeans');
  });
});
