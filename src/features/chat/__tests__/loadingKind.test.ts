import {
  CHAT_OCCASIONS,
  classifyExpectedResponseKind,
  getChatFailureMessage,
  resolveShoppingSearchIntent,
  OCCASION_DETAIL_QUESTIONS,
} from '../utils';

describe('classifyExpectedResponseKind', () => {
  it('keeps regular greetings out of outfit loading', () => {
    expect(classifyExpectedResponseKind('Hi', false)).toBe('regular');
  });

  it('classifies occasion styling as outfit loading', () => {
    expect(classifyExpectedResponseKind('Help me put together a polished office outfit', false)).toBe('outfit');
  });

  it('keeps outfit requests as outfit loading even if search also triggers', () => {
    expect(classifyExpectedResponseKind('I need an outfit for a wedding', true)).toBe('outfit');
  });

  it('classifies weekly planning separately', () => {
    expect(classifyExpectedResponseKind('Plan my weekly fits', false)).toBe('weekly_plan');
  });

  it('classifies direct search as search loading', () => {
    expect(classifyExpectedResponseKind('Find black heels', true)).toBe('search');
  });
});

describe('resolveShoppingSearchIntent', () => {
  it('asks for clarification before searching vague item-only shopping requests', () => {
    const result = resolveShoppingSearchIntent('I want to buy a new jeans');

    expect(result.action).toBe('clarify');
    expect(result.baseItem).toBe('jeans');
    expect(result.searchQuery).toBeUndefined();
  });

  it('searches immediately when the shopping request includes enough intent', () => {
    const result = resolveShoppingSearchIntent('Find straight-leg dark wash jeans under $100 for work');

    expect(result.action).toBe('search');
    expect(result.searchQuery).toBe('Find straight-leg dark wash jeans under $100 for work');
  });

  it('clarifies single-detail shopping requests instead of searching immediately', () => {
    const result = resolveShoppingSearchIntent('I want to buy relaxed jeans');

    expect(result.action).toBe('clarify');
    expect(result.baseItem).toBe('jeans');
  });

  it('keeps occasion outfit requests in the styling lane', () => {
    const result = resolveShoppingSearchIntent('I need an outfit for a wedding');

    expect(result.action).toBe('inspiration');
  });

  it.each(['Hi', 'Hello', 'nonse', 'thanks', 'ok'])(
    'never turns the generic message "%s" into a search',
    message => {
      expect(resolveShoppingSearchIntent(message).action).toBe('inspiration');
    }
  );

  it('keeps vague shopping requests out of search loading', () => {
    const result = resolveShoppingSearchIntent('I want to buy a new jeans');

    expect(classifyExpectedResponseKind('I want to buy a new jeans', result.action === 'search')).toBe('regular');
  });
});

describe('getChatFailureMessage', () => {
  it('hides backend provider payloads behind a graceful retry message', () => {
    const backendMessage = '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}';

    expect(getChatFailureMessage(backendMessage)).toBe(
      'Gem is busy right now. Please try again in a moment.'
    );
  });

  it('uses the graceful retry message when a failed chat response carries backend details', () => {
    const response = {
      success: false,
      message: 'I apologize, but I encountered an issue processing your request. Please try again.',
      error: '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    };

    expect(getChatFailureMessage(response)).toBe(
      'Gem is busy right now. Please try again in a moment.'
    );
  });
});

describe('CHAT_OCCASIONS', () => {
  it('keeps the wedding prompt shopper-directed instead of deciding upstaging constraints', () => {
    const wedding = CHAT_OCCASIONS.find(occasion => occasion.id === 'wedding');

    expect(wedding?.prompt).toBe('I need an outfit for a wedding.');
    expect(wedding?.prompt).not.toMatch(/upstag|couple/i);
  });
});

describe('OCCASION_DETAIL_QUESTIONS', () => {
  it('defines one follow-up question with 2-4 options for every occasion', () => {
    for (const occasion of CHAT_OCCASIONS) {
      const detail = OCCASION_DETAIL_QUESTIONS[occasion.id];
      expect(detail.question.length).toBeGreaterThan(0);
      expect(detail.options.length).toBeGreaterThanOrEqual(2);
      expect(detail.options.length).toBeLessThanOrEqual(4);
      for (const option of detail.options) {
        expect(option.promptSuffix.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
