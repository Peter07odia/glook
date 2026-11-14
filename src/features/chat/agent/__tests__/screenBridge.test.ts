import {
  agentFooterState,
  hasSuggestionItems,
  isEmptyAgentMessage,
  parseGemAgentFlag,
  shouldUseGemAgent,
} from '../screenBridge';
import type { ChatMessage } from '../../types';

const msg = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'gem-1', text: '', isUser: false, timestamp: new Date(0), ...over,
});

describe('parseGemAgentFlag', () => {
  it('is on only for the string "true"', () => {
    expect(parseGemAgentFlag('true')).toBe(true);
    expect(parseGemAgentFlag(undefined)).toBe(false);
    expect(parseGemAgentFlag('')).toBe(false);
    expect(parseGemAgentFlag('1')).toBe(false);
    expect(parseGemAgentFlag('TRUE')).toBe(false);
  });
});

describe('shouldUseGemAgent', () => {
  const base = { enabled: true, hasAttachment: false, hasActiveWeeklyIntake: false };
  it('routes plain text to the agent when the flag is on', () => {
    expect(shouldUseGemAgent(base)).toBe(true);
  });
  it('keeps the old path when the flag is off', () => {
    expect(shouldUseGemAgent({ ...base, enabled: false })).toBe(false);
  });
  it('keeps the old path for an image attachment or an active weekly intake', () => {
    expect(shouldUseGemAgent({ ...base, hasAttachment: true })).toBe(false);
    expect(shouldUseGemAgent({ ...base, hasActiveWeeklyIntake: true })).toBe(false);
  });
});

describe('isEmptyAgentMessage', () => {
  it('is empty with no text and no card', () => {
    expect(isEmptyAgentMessage(msg())).toBe(true);
    expect(isEmptyAgentMessage(msg({ text: '   \n' }))).toBe(true);
  });
  it('is not empty with text or any card', () => {
    expect(isEmptyAgentMessage(msg({ text: 'Hi' }))).toBe(false);
    expect(isEmptyAgentMessage(msg({ outfitData: { name: 'Look', items: [] } as any }))).toBe(false);
    expect(isEmptyAgentMessage(msg({ searchResults: [{ id: 'p', title: 'T', url: 'u' } as any] }))).toBe(false);
    expect(isEmptyAgentMessage(msg({ quickPrompts: ['Casual'] }))).toBe(false);
  });
  it('ignores an empty results array', () => {
    expect(isEmptyAgentMessage(msg({ searchResults: [], quickPrompts: [] }))).toBe(true);
  });
});

describe('agentFooterState', () => {
  it('shows nothing when no turn is running', () => {
    expect(agentFooterState({ isRunning: false, statusLabel: 'Searching', placeholderText: '' })).toBeNull();
  });
  it('shows typing before text arrives', () => {
    expect(agentFooterState({ isRunning: true, statusLabel: null, placeholderText: '' })).toEqual({ label: null });
  });
  it('hides once text streams, unless a tool is running', () => {
    expect(agentFooterState({ isRunning: true, statusLabel: null, placeholderText: 'Here' })).toBeNull();
    expect(agentFooterState({ isRunning: true, statusLabel: 'Building your outfit', placeholderText: 'Here' }))
      .toEqual({ label: 'Building your outfit' });
  });
});

describe('hasSuggestionItems', () => {
  it('is true only for an outfit with a suggested piece', () => {
    expect(hasSuggestionItems(msg())).toBe(false);
    expect(hasSuggestionItems(msg({ outfitData: { name: 'L', items: [{ id: 'a', name: 'Shirt', source: 'wardrobe' }] } as any }))).toBe(false);
    expect(hasSuggestionItems(msg({ outfitData: { name: 'L', items: [{ id: 'b', name: 'Belt', source: 'suggestion' }] } as any }))).toBe(true);
  });
});
