import {
  CHAT_OCCASIONS,
  classifyExpectedResponseKind,
  getChatFailureMessage,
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
