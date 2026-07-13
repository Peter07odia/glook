const mockMaybeSingle = jest.fn();
const mockSingle = jest.fn();

jest.mock('../../lib/supabase', () => {
  const query: any = {
    select: jest.fn(() => query),
    eq: jest.fn(() => query),
    single: (...args: unknown[]) => mockSingle(...args),
    maybeSingle: (...args: unknown[]) => mockMaybeSingle(...args),
  };
  return { supabase: { from: jest.fn(() => query) } };
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

import { chatSessionService } from '../chatSessionService';

const SESSION_ID = '3f7b4a1c-9d2e-4c5a-8b6f-1a2b3c4d5e6f';

describe('chatSessionService.getSession', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns a clean not-found result when the session no longer exists', async () => {
    // .maybeSingle() returns null data / null error for zero rows,
    // instead of .single() which throws PGRST116.
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const result = await chatSessionService.getSession(SESSION_ID);

    expect(result.success).toBe(false);
    expect(mockSingle).not.toHaveBeenCalled();
    // Must never forward a raw PostgREST error string to the caller.
    expect(result.error ?? '').not.toMatch(/JSON object requested/i);
  });

  it('returns the session when it exists', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: { id: SESSION_ID, messages: [] },
      error: null,
    });

    const result = await chatSessionService.getSession(SESSION_ID);

    expect(result.success).toBe(true);
    expect(result.session?.id).toBe(SESSION_ID);
  });
});
