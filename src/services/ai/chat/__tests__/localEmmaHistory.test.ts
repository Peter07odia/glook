const mockStreamMessage = jest.fn();
const mockAnalyzeForSearchTriggers = jest.fn();
const mockSingle = jest.fn();

jest.mock('../../base', () => ({
  GeminiService: jest.fn().mockImplementation(() => ({
    streamMessage: mockStreamMessage,
    analyzeForSearchTriggers: mockAnalyzeForSearchTriggers,
  })),
  AIDataService: jest.fn().mockImplementation(() => ({})),
  AIServiceConfig: { generateRequestId: () => 'test-request-id' },
  progressTracker: {
    createProgressSession: () => ({
      updateProgress: jest.fn(),
      complete: jest.fn(),
      fail: jest.fn(),
    }),
  },
}));

jest.mock('../../../../lib/supabase', () => {
  const query: any = {
    select: jest.fn(() => query),
    eq: jest.fn(() => query),
    single: (...args: unknown[]) => mockSingle(...args),
  };
  return { supabase: { from: jest.fn(() => query) } };
});

import { LocalEmmaService } from '../LocalEmmaService';

const SESSION_ID = '3f7b4a1c-9d2e-4c5a-8b6f-1a2b3c4d5e6f';

describe('LocalEmmaService conversation history', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStreamMessage.mockResolvedValue({ message: 'Here is an idea.' });
    mockAnalyzeForSearchTriggers.mockReturnValue({
      shouldSearch: false,
      queries: [],
      searchType: 'general',
      confidence: 0,
    });
  });

  const sessionWithMessages = (messages: unknown[]) => ({
    data: { id: SESSION_ID, user_id: 'user-1', messages },
    error: null,
  });

  it('excludes the just-persisted in-flight user turn from model history', async () => {
    mockSingle.mockResolvedValue(
      sessionWithMessages([
        { role: 'user', content: 'I need a dinner outfit', timestamp: '2026-07-12T10:00:00Z' },
        { role: 'assistant', content: 'How about your black trousers?', timestamp: '2026-07-12T10:00:05Z' },
        // The chat screen persists the current turn before generation:
        { role: 'user', content: 'Make it quiet luxury', timestamp: '2026-07-12T10:01:00Z' },
      ])
    );

    const service = new LocalEmmaService();
    const result = await service.handleStreamingConversation(
      { userId: 'user-1', message: 'Make it quiet luxury', conversationId: SESSION_ID },
      jest.fn()
    );

    expect(result.success).toBe(true);
    const chatRequest = mockStreamMessage.mock.calls[0][0];
    const historyContents = chatRequest.context.previousMessages.map((m: any) => m.content);
    expect(historyContents).toEqual([
      'I need a dinner outfit',
      'How about your black trousers?',
    ]);
  });

  it('keeps history intact when the trailing message is not the in-flight turn', async () => {
    mockSingle.mockResolvedValue(
      sessionWithMessages([
        { role: 'user', content: 'Make it quiet luxury', timestamp: '2026-07-12T10:00:00Z' },
        { role: 'assistant', content: 'Understated it is.', timestamp: '2026-07-12T10:00:05Z' },
      ])
    );

    const service = new LocalEmmaService();
    await service.handleStreamingConversation(
      { userId: 'user-1', message: 'Make it quiet luxury', conversationId: SESSION_ID },
      jest.fn()
    );

    const chatRequest = mockStreamMessage.mock.calls[0][0];
    const historyContents = chatRequest.context.previousMessages.map((m: any) => m.content);
    expect(historyContents).toEqual([
      'Make it quiet luxury',
      'Understated it is.',
    ]);
  });
});
