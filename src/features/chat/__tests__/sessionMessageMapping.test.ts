import { fromSessionMessage, toSessionMessage } from '../sessionMessageMapping';
import { buildAgentHistory } from '../agent/modelContext';
import type { ChatMessage } from '../types';

const at = new Date('2026-11-14T10:00:00.000Z');

describe('session message mapping', () => {
  it('persists modelContext in metadata and restores it', () => {
    const message: ChatMessage = {
      id: 'a1',
      text: 'Here is a look.',
      isUser: false,
      timestamp: at,
      modelContext: '[Showed outfit "Office": #abcdef12 White shirt (tops)]',
    };
    const saved = toSessionMessage(message);
    expect(saved.metadata?.modelContext).toBe(message.modelContext);
    expect(saved.role).toBe('assistant');
    expect(saved.timestamp).toBe(at.toISOString());

    const restored = fromSessionMessage(saved, 0);
    expect(restored.modelContext).toBe(message.modelContext);
    expect(restored.text).toBe('Here is a look.');
    expect(restored.isUser).toBe(false);
  });

  it('leaves modelContext out when the message has none', () => {
    const saved = toSessionMessage({ id: 'u1', text: 'hi', isUser: true, timestamp: at });
    expect(saved.metadata && 'modelContext' in saved.metadata ? saved.metadata.modelContext : undefined).toBeUndefined();
    expect(fromSessionMessage(saved, 0).modelContext).toBeUndefined();
  });

  it('keeps the existing metadata fields', () => {
    const saved = toSessionMessage({
      id: 'a2',
      text: 'Shoes',
      isUser: false,
      timestamp: at,
      currentSearchTerm: 'loafers',
      showSearchFeedback: true,
      isWeeklyPlan: true,
    });
    expect(saved.metadata).toMatchObject({
      searchTerms: ['loafers'],
      hasSearchOffer: true,
      searchTriggered: true,
      isWeeklyPlan: true,
    });
  });

  it('restores messages saved before modelContext existed and history uses their text', () => {
    const legacy = fromSessionMessage({ id: '', role: 'assistant', content: 'Old answer', timestamp: at.toISOString() }, 3);
    expect(legacy.id).toBe(`${at.getTime()}-3`);
    expect(legacy.modelContext).toBeUndefined();
    const restoredUser = fromSessionMessage({ id: 'u', role: 'user', content: 'Old question', timestamp: at.toISOString() }, 0);
    expect(buildAgentHistory([restoredUser, legacy])).toEqual([
      { role: 'user', parts: [{ text: 'Old question' }] },
      { role: 'model', parts: [{ text: 'Old answer' }] },
    ]);
  });

  it('history built from restored sessions includes modelContext', () => {
    const user = fromSessionMessage({ id: 'u', role: 'user', content: 'Find loafers', timestamp: at.toISOString() }, 0);
    const assistant = fromSessionMessage(toSessionMessage({
      id: 'a', text: 'Here are some.', isUser: false, timestamp: at, modelContext: '[Showed 2 products for "loafers": 1. A; 2. B]',
    }), 1);
    expect(buildAgentHistory([user, assistant])[1]).toEqual({
      role: 'model',
      parts: [{ text: 'Here are some.\n[Showed 2 products for "loafers": 1. A; 2. B]' }],
    });
  });
});

describe('guided journey snapshots', () => {
  it('restores the exact question, answers, budget and feedback after reopening', () => {
    const stylingJourney = { version: 1 as const, id: 'journey', ownerUserId: 'user-1', kind: 'shopping' as const, step: 'amount' as const, answers: { goal: 'Shoes', budgetMode: 'A total for this trip', currency: 'CAD' }, selectedStyles: [], feedback: [] };
    const original: ChatMessage = { id: 'j1', text: 'Total budget?', isUser: false, timestamp: at, stylingJourney };
    expect(fromSessionMessage(toSessionMessage(original), 0).stylingJourney).toEqual(stylingJourney);
  });
});
