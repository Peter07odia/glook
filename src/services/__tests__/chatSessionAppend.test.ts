const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

import { chatSessionService, ChatSessionMessage } from '../chatSessionService';

const SESSION_ID = '3f7b4a1c-9d2e-4c5a-8b6f-1a2b3c4d5e6f';

const message: ChatSessionMessage = {
  id: 'msg-1',
  role: 'user',
  content: 'I want an affordable quiet luxury outfit',
  timestamp: '2026-07-12T10:00:00.000Z',
};

describe('chatSessionService message append', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRpc.mockResolvedValue({ error: null });
  });

  it('appends a new message atomically via RPC without read-modify-write', async () => {
    const result = await chatSessionService.updateSession({
      sessionId: SESSION_ID,
      newMessage: message,
    });

    expect(result.success).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith('append_chat_session_message', {
      p_session_id: SESSION_ID,
      p_message: message,
    });
    // The racy path fetched messages and overwrote the whole column;
    // a message-only update must not touch the table directly at all.
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('returns the RPC error when the append fails', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'permission denied' } });

    const result = await chatSessionService.updateSession({
      sessionId: SESSION_ID,
      newMessage: message,
    });

    expect(result).toEqual({ success: false, error: 'permission denied' });
  });

  it('still merges userContext through fetch + update', async () => {
    const single = jest.fn().mockResolvedValue({
      data: { messages: [], user_context: { existing: true } },
      error: null,
    });
    const update = jest.fn((_payload: Record<string, unknown>) => ({
      eq: jest.fn().mockResolvedValue({ error: null }),
    }));
    mockFrom.mockImplementation(() => ({
      select: jest.fn(() => ({ eq: jest.fn(() => ({ single })) })),
      update,
    }));

    const result = await chatSessionService.updateSession({
      sessionId: SESSION_ID,
      userContext: { lastSearchQuery: 'linen trousers' },
    });

    expect(result.success).toBe(true);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        user_context: { existing: true, lastSearchQuery: 'linen trousers' },
      })
    );
    // Never rewrite the messages column from a stale snapshot.
    expect(update.mock.calls[0][0]).not.toHaveProperty('messages');
  });
});
