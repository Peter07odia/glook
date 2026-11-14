import { executeGemAgentTurn, type GemAgentTurnDeps } from '../useGemAgentTurn';
import type { ModelTurn, StreamTurnRequest } from '../../../../services/ai/base/GeminiService';
import type { ChatMessage } from '../../types';
import { getFixtureWardrobe } from '../../../stylist/__evals__/fixtures/wardrobes';

const turn = (text: string, calls: ModelTurn['functionCalls'] = []): ModelTurn => ({
  parts: [...(text ? [{ text }] : []), ...calls.map(c => ({ functionCall: c }))],
  text,
  functionCalls: calls,
  aborted: false,
});

const user = (text: string): ChatMessage => ({ id: `u-${text}`, text, isUser: true, timestamp: new Date(0) });

function makeDeps(turns: ModelTurn[], over: Partial<GemAgentTurnDeps> = {}) {
  const requests: StreamTurnRequest[] = [];
  let i = 0;
  const deps: GemAgentTurnDeps = {
    userId: 'user-1',
    streamTurn: jest.fn(async (req: StreamTurnRequest) => {
      requests.push({ ...req, contents: JSON.parse(JSON.stringify(req.contents)) });
      const t = turns[Math.min(i++, turns.length - 1)];
      req.onText?.(t.text, t.text);
      return t;
    }),
    getMessages: () => [user('earlier question'), { ...user('x'), id: 'a0', isUser: false, text: 'earlier answer' }, user('find loafers')],
    loadWardrobe: jest.fn(async () => getFixtureWardrobe('female-full').items),
    loadMemory: jest.fn(async () => 'Likes loafers.'),
    loadPlannerDays: jest.fn(async () => ({})),
    getProfile: () => ({
      userGender: 'female',
      profileSummary: 'Minimal style.',
      prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() },
    }),
    searchProducts: jest.fn(async () => [{ id: 'p1', title: 'Loafer', brand: 'B', url: 'https://shop.test/1' }]),
    getForecast: jest.fn(async () => null),
    today: () => '2026-11-16',
    onStreamText: jest.fn(),
    onFinal: jest.fn(),
    onWeekPlanIntake: jest.fn(),
    onError: jest.fn(),
    ...over,
  };
  return { deps, requests };
}

describe('executeGemAgentTurn', () => {
  it('loads context once, builds instruction and history, and finalises with UI blocks', async () => {
    const { deps, requests } = makeDeps([
      turn('Here are some.', [{ name: 'search_products', args: { query: 'black loafers' } }]),
    ]);
    const statuses: Array<string | null> = [];
    await executeGemAgentTurn(deps, 'find loafers', { messageId: 'gem-1', signal: new AbortController().signal, onStatus: s => statuses.push(s) });

    expect(deps.loadWardrobe).toHaveBeenCalledTimes(1);
    expect(deps.loadMemory).toHaveBeenCalledTimes(1);
    expect(deps.loadPlannerDays).toHaveBeenCalledTimes(1);
    expect(requests[0].systemInstruction).toContain('## Today\n2026-11-16');
    expect(requests[0].systemInstruction).toContain('## What you remember\nLikes loafers.');
    expect(requests[0].systemInstruction).toContain('Tops 12');
    // The just-sent user message is not duplicated.
    expect(requests[0].contents.map(c => c.parts?.[0]?.text)).toEqual(['earlier question', 'earlier answer', 'find loafers']);

    expect(deps.onStreamText).toHaveBeenCalledWith('gem-1', 'Here are some.');
    const [id, message] = (deps.onFinal as jest.Mock).mock.calls[0];
    expect(id).toBe('gem-1');
    expect(message).toMatchObject({ id: 'gem-1', isUser: false, text: 'Here are some.', currentSearchTerm: 'black loafers' });
    expect(message.modelContext).toMatch(/^\[Showed 1 products for "black loafers"/);
    expect(statuses).toEqual(['Searching for black loafers', null]);
    expect(deps.onError).not.toHaveBeenCalled();
  });

  it('calls onWeekPlanIntake for a week plan block', async () => {
    const { deps } = makeDeps([turn('Opening it.', [{ name: 'start_week_plan', args: {} }])]);
    await executeGemAgentTurn(deps, 'plan my week', { messageId: 'gem-2', signal: new AbortController().signal });
    expect(deps.onWeekPlanIntake).toHaveBeenCalledTimes(1);
    expect(deps.onFinal).toHaveBeenCalledTimes(1);
  });

  it('drops a week plan block from an aborted turn', async () => {
    const controller = new AbortController();
    const { deps } = makeDeps([], {
      streamTurn: jest.fn(async (req: StreamTurnRequest) => {
        if ((req.contents.length ?? 0) > 4) {
          controller.abort();
          return { ...turn('Stopped'), aborted: true };
        }
        return turn('Opening.', [{ name: 'start_week_plan', args: {} }, { name: 'ask_choice', args: { question: 'q', options: [] } }]);
      }),
    });
    await executeGemAgentTurn(deps, 'plan my week', { messageId: 'gem-6', signal: controller.signal });
    const message = (deps.onFinal as jest.Mock).mock.calls[0][1];
    expect(message.modelContext ?? '').not.toContain('week planner');
    expect(deps.onWeekPlanIntake).not.toHaveBeenCalled();
  });

  it('reports errors through onError', async () => {
    const { deps } = makeDeps([], { streamTurn: jest.fn(async () => { throw new Error('limit'); }) });
    await executeGemAgentTurn(deps, 'hi', { messageId: 'gem-3', signal: new AbortController().signal });
    expect(deps.onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'limit' }));
    expect(deps.onFinal).not.toHaveBeenCalled();
  });

  it('after abort, keeps partial text through onFinal and stops streaming updates', async () => {
    const controller = new AbortController();
    const { deps } = makeDeps([], {
      streamTurn: jest.fn(async (req: StreamTurnRequest) => {
        req.onText?.('Half', 'Half');
        controller.abort();
        req.onText?.(' more', 'Half more');
        return { ...turn('Half more'), aborted: true };
      }),
    });
    await executeGemAgentTurn(deps, 'hi', { messageId: 'gem-4', signal: controller.signal });
    expect(deps.onStreamText).toHaveBeenCalledTimes(1);
    expect((deps.onFinal as jest.Mock).mock.calls[0][1].text).toBe('Half more');
    expect(deps.onError).not.toHaveBeenCalled();
  });

  it('an error after abort is not reported', async () => {
    const controller = new AbortController();
    const { deps } = makeDeps([], {
      streamTurn: jest.fn(async () => {
        controller.abort();
        throw new Error('aborted');
      }),
    });
    await executeGemAgentTurn(deps, 'hi', { messageId: 'gem-5', signal: controller.signal });
    expect(deps.onError).not.toHaveBeenCalled();
  });
});
