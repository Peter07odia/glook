const mockFrom = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: jest.fn(() => Promise.reject(new Error('no network in tests'))) }));
jest.mock('../../lib/supabase', () => ({ supabase: { from: (...args: unknown[]) => mockFrom(...args) } }));

import { GemMemoryService } from '../gemMemoryService';

const row = (overrides = {}) => ({
  summary: '', facts: [], pending_turns: [], turns_since_update: 0, ...overrides,
});
const tableReturning = (data: unknown) => ({
  select: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  maybeSingle: jest.fn(async () => ({ data, error: null })),
  upsert: jest.fn(async () => ({ error: null })),
});

describe('GemMemoryService', () => {
  beforeEach(() => mockFrom.mockReset());

  it('formats memory for the context brief and hides empty memory', () => {
    const service = new GemMemoryService();
    expect(service.formatForContext(null)).toBeNull();
    expect(service.formatForContext({ summary: '', facts: [] })).toBeNull();
    const text = service.formatForContext({ summary: 'Prefers dark tones.', facts: ['size M'] });
    expect(text).toContain('Prefers dark tones.');
    expect(text).toContain('size M');
    expect(text).toContain('never recite');
  });

  it('records an exchange without summarizing below the threshold', async () => {
    const table = tableReturning(row({ turns_since_update: 1 }));
    mockFrom.mockReturnValue(table);
    const summarize = jest.fn();
    const service = new GemMemoryService({ summarize });
    await service.recordExchange('u1', 'hello', 'hi there');
    expect(table.upsert).toHaveBeenCalled();
    expect(summarize).not.toHaveBeenCalled();
  });

  it('summarizes and clears pending turns at the threshold', async () => {
    const table = tableReturning(row({
      turns_since_update: 3,
      pending_turns: [{ u: 'a', a: 'b' }, { u: 'c', a: 'd' }, { u: 'e', a: 'f' }],
      summary: 'old summary',
    }));
    mockFrom.mockReturnValue(table);
    const summarize = jest.fn(async () => ({ summary: 'new summary', facts: ['likes linen'] }));
    const service = new GemMemoryService({ summarize });
    await service.recordExchange('u1', 'fourth message', 'fourth reply');
    expect(summarize).toHaveBeenCalled();
    const lastUpsert = (table.upsert.mock.calls.at(-1) as any[])[0];
    expect(lastUpsert.summary).toBe('new summary');
    expect(lastUpsert.pending_turns).toEqual([]);
    expect(lastUpsert.turns_since_update).toBe(0);
  });

  it('truncates long turns before storing them', async () => {
    const table = tableReturning(row());
    mockFrom.mockReturnValue(table);
    const service = new GemMemoryService({ summarize: jest.fn() });
    await service.recordExchange('u1', 'x'.repeat(2000), 'y'.repeat(2000));
    const stored = (table.upsert.mock.calls.at(-1) as any[])[0].pending_turns[0];
    expect(stored.u.length).toBeLessThanOrEqual(280);
    expect(stored.a.length).toBeLessThanOrEqual(280);
  });
});
