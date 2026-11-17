import type { Content } from '@google/genai';
import { runGemTurn, TURN_FALLBACK_TEXT, type GemTurnInput } from '../gemAgent';
import { GEM_TOOLS } from '../tools';
import type { GemTool, ToolContext } from '../types';
import type { ModelTurn, StreamTurnRequest } from '../../../../services/ai/base/GeminiService';
import { getFixtureWardrobe } from '../../../stylist/__evals__/fixtures/wardrobes';

const ctx: ToolContext = {
  userId: 'user-1',
  userGender: 'female',
  wardrobe: getFixtureWardrobe('female-full').items,
  prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() },
  today: '2026-11-16',
  plannerDays: {},
  searchProducts: async () => [],
  getForecast: async () => ({ tempHighF: 68, tempLowF: 58, chanceOfRain: 0, condition: 'Sunny' }),
};

type Call = { name: string; args: Record<string, unknown>; id?: string };

const turn = (text: string, calls: Call[] = [], extra: Array<Record<string, unknown>> = []): ModelTurn => ({
  parts: [
    ...(text ? [{ text }] : []),
    ...extra,
    ...calls.map((c, i) => ({ functionCall: c, ...(i === 0 ? { thoughtSignature: 'sig-abc' } : {}) })),
  ],
  text,
  functionCalls: calls,
  aborted: false,
});

/** A fake streamTurn that replays scripted turns and records each request (contents copied). */
function scripted(turns: Array<ModelTurn | ((req: StreamTurnRequest) => ModelTurn)>) {
  const requests: Array<StreamTurnRequest & { contents: Content[] }> = [];
  const streamTurn = jest.fn(async (req: StreamTurnRequest) => {
    requests.push({ ...req, contents: JSON.parse(JSON.stringify(req.contents)) });
    const next = turns[Math.min(requests.length - 1, turns.length - 1)];
    const result = typeof next === 'function' ? next(req) : next;
    req.onText?.(result.text, result.text);
    return result;
  });
  return { streamTurn, requests };
}

const input = (over: Partial<GemTurnInput>): GemTurnInput => ({
  systemInstruction: 'You are Gem.',
  history: [],
  userText: 'hello',
  tools: GEM_TOOLS,
  ctx,
  streamTurn: async () => turn('unused'),
  ...over,
});

const INTERVIEW_ITEMS = ['ff-004', 'ff-014', 'ff-031'];

describe('runGemTurn', () => {
  it('plain text finishes in one round', async () => {
    const { streamTurn, requests } = scripted([turn('Hi! What are you dressing for?')]);
    const onText = jest.fn();
    const result = await runGemTurn(input({ streamTurn, onText }));
    expect(result).toEqual({ text: 'Hi! What are you dressing for?', ui: [], toolCalls: [], aborted: false, rounds: 1 });
    expect(onText).toHaveBeenLastCalledWith('Hi! What are you dressing for?');
    expect(requests[0].systemInstruction).toBe('You are Gem.');
    expect(requests[0].contents).toEqual([{ role: 'user', parts: [{ text: 'hello' }] }]);
    const declared = (requests[0].tools?.[0].functionDeclarations ?? []) as Array<{ name: string }>;
    expect(declared.map(d => d.name)).toEqual(GEM_TOOLS.map(t => t.name));
  });

  it('build_outfit then present_outfit: two rounds, one outfit block, no third call', async () => {
    const { streamTurn, requests } = scripted([
      turn('', [{ name: 'build_outfit', args: { occasion: 'interview' }, id: 'call-1' }]),
      turn('Here is a polished option.', [
        { name: 'present_outfit', args: { title: 'Interview', itemIds: INTERVIEW_ITEMS, rationale: 'Crisp.' }, id: 'call-2' },
      ]),
      turn('should never be requested'),
    ]);
    const labels: string[] = [];
    const result = await runGemTurn(input({ streamTurn, userText: 'interview outfit', onToolStart: l => labels.push(l) }));
    expect(streamTurn).toHaveBeenCalledTimes(2);
    expect(result.rounds).toBe(2);
    expect(result.ui).toHaveLength(1);
    expect(result.ui[0].kind).toBe('outfit');
    expect(result.text).toBe('Here is a polished option.');
    expect(result.toolCalls.map(c => [c.name, c.ok])).toEqual([['build_outfit', true], ['present_outfit', true]]);
    expect(labels).toEqual(['Putting a look together', 'Styling your outfit']);

    // The second request carries the first round's model parts verbatim, then the echoed function response.
    const second = requests[1].contents;
    expect(second[1]).toEqual({ role: 'model', parts: turn('', [{ name: 'build_outfit', args: { occasion: 'interview' }, id: 'call-1' }]).parts });
    const fr = (second[2].parts ?? [])[0] as { functionResponse: { name: string; id?: string; response: Record<string, unknown> } };
    expect(second[2].role).toBe('user');
    expect(fr.functionResponse.name).toBe('build_outfit');
    expect(fr.functionResponse.id).toBe('call-1');
    expect(Array.isArray(fr.functionResponse.response.options)).toBe(true);
  });

  it('after a successful build_outfit the next round must call a tool, so a lead-in cannot end the turn', async () => {
    // Live failure 2026-11-17: "Swap the shoes" got build_outfit, then a text-only round and no card.
    const { requests, streamTurn } = scripted([
      turn("Here's another look with different shoes.", [{ name: 'build_outfit', args: { occasion: 'dancing' } }]),
      turn('', [{ name: 'present_outfit', args: { title: 'Dancing', itemIds: INTERVIEW_ITEMS, rationale: 'Fun.' } }]),
    ]);
    const result = await runGemTurn(input({ streamTurn }));
    expect(requests[0].toolConfig).toBeUndefined();
    expect(requests[1].toolConfig).toEqual({
      functionCallingConfig: {
        mode: 'ANY',
        allowedFunctionNames: ['present_outfit', 'build_outfit', 'search_wardrobe', 'ask_choice'],
      },
    });
    expect(result.ui.map(b => b.kind)).toEqual(['outfit']);
  });

  it('a failed build_outfit does not force the next round', async () => {
    const { requests, streamTurn } = scripted([
      turn('', [{ name: 'build_outfit', args: {} }]),
      turn('What is the occasion?'),
    ]);
    await runGemTurn(input({ streamTurn }));
    expect(requests[1].toolConfig).toBeUndefined();
  });

  it('a failing present_outfit leads to a third round', async () => {
    const { streamTurn, requests } = scripted([
      turn('', [{ name: 'build_outfit', args: { occasion: 'interview' } }]),
      turn('', [{ name: 'present_outfit', args: { title: 'x', itemIds: ['made-up'], rationale: '' } }]),
      turn('Here it is.', [{ name: 'present_outfit', args: { title: 'x', itemIds: INTERVIEW_ITEMS, rationale: '' } }]),
    ]);
    const result = await runGemTurn(input({ streamTurn }));
    expect(result.rounds).toBe(3);
    expect(result.ui).toHaveLength(1);
    expect(result.toolCalls.map(c => c.ok)).toEqual([true, false, true]);
    const errorPart = (requests[2].contents[4].parts ?? [])[0] as { functionResponse: { response: Record<string, unknown> } };
    expect(errorPart.functionResponse.response).toEqual({ error: 'Unknown item ids: made-up' });
  });

  it('stops after 4 rounds with the fallback sentence', async () => {
    const { streamTurn } = scripted([turn('', [{ name: 'get_weather', args: {} }])]);
    const result = await runGemTurn(input({ streamTurn }));
    expect(streamTurn).toHaveBeenCalledTimes(4);
    expect(result.rounds).toBe(4);
    expect(result.text).toBe(TURN_FALLBACK_TEXT);
    expect(TURN_FALLBACK_TEXT).toBe("I couldn't finish that. Try rephrasing?");
  });

  it('keeps existing text instead of the fallback at the round limit', async () => {
    const { streamTurn } = scripted([turn('Let me check.', [{ name: 'get_weather', args: {} }])]);
    const result = await runGemTurn(input({ streamTurn, maxRounds: 2 }));
    expect(result.text).toBe('Let me check.\n\nLet me check.');
  });

  it('abort after round 1 executes no tool and returns aborted', async () => {
    const controller = new AbortController();
    const execute = jest.fn(async () => ({ response: { ok: true } }));
    const tool: GemTool = { name: 'probe', declaration: { name: 'probe', description: 'probe tool', parameters: { type: 'object', properties: {} } }, statusLabel: () => 'Probing', execute };
    const { streamTurn } = scripted([
      () => {
        controller.abort();
        return turn('Partial reply', [{ name: 'probe', args: {} }]);
      },
    ]);
    const result = await runGemTurn(input({ streamTurn, tools: [tool], signal: controller.signal }));
    expect(execute).not.toHaveBeenCalled();
    expect(result).toMatchObject({ aborted: true, text: 'Partial reply', rounds: 1, ui: [] });
    expect(streamTurn).toHaveBeenCalledTimes(1);
  });

  it('a streamTurn that reports aborted ends the turn with the partial text', async () => {
    const { streamTurn } = scripted([{ ...turn('Half a sen'), aborted: true }]);
    const result = await runGemTurn(input({ streamTurn }));
    expect(result).toMatchObject({ aborted: true, text: 'Half a sen', rounds: 1 });
  });

  it('does not call the model when already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const { streamTurn } = scripted([turn('x')]);
    const result = await runGemTurn(input({ streamTurn, signal: controller.signal }));
    expect(streamTurn).not.toHaveBeenCalled();
    expect(result).toMatchObject({ aborted: true, rounds: 0, text: '' });
  });

  it('a throwing tool and an unknown tool are reported to the model as errors', async () => {
    const tool: GemTool = {
      name: 'boom',
      declaration: { name: 'boom', description: 'always throws', parameters: { type: 'object', properties: {} } },
      statusLabel: () => 'Boom',
      execute: async () => {
        throw new Error('kaboom');
      },
    };
    const { streamTurn, requests } = scripted([
      turn('', [{ name: 'boom', args: {} }, { name: 'nope', args: {} }]),
      turn('Sorry about that.'),
    ]);
    const result = await runGemTurn(input({ streamTurn, tools: [tool] }));
    const parts = (requests[1].contents[2].parts ?? []) as Array<{ functionResponse: { name: string; response: unknown } }>;
    expect(parts.map(p => p.functionResponse)).toEqual([
      { name: 'boom', response: { error: 'kaboom' } },
      { name: 'nope', response: { error: 'Unknown tool' } },
    ]);
    expect(result.toolCalls).toEqual([
      { name: 'boom', args: {}, ok: false },
      { name: 'nope', args: {}, ok: false },
    ]);
    expect(result.text).toBe('Sorry about that.');
  });

  it('merges the user text into a trailing user turn in history', async () => {
    const { streamTurn, requests } = scripted([turn('ok')]);
    const history: Content[] = [{ role: 'user', parts: [{ text: 'earlier' }] }];
    await runGemTurn(input({ streamTurn, history, userText: 'now' }));
    expect(requests[0].contents).toEqual([{ role: 'user', parts: [{ text: 'earlier\n\nnow' }] }]);
    expect(history).toEqual([{ role: 'user', parts: [{ text: 'earlier' }] }]);
  });

  it('streams accumulated text across rounds', async () => {
    const { streamTurn } = scripted([
      turn('One moment.', [{ name: 'get_weather', args: {} }]),
      turn('It is sunny.'),
    ]);
    const seen: string[] = [];
    await runGemTurn(input({ streamTurn, onText: t => seen.push(t) }));
    expect(seen[seen.length - 1]).toBe('One moment.\n\nIt is sunny.');
  });

  it('keeps a shown card when a later round fails', async () => {
    const streamTurn = jest
      .fn()
      .mockResolvedValueOnce(turn('Lead-in.', [{ name: 'ask_choice', args: { question: 'Q?', options: ['a'] } }, { name: 'start_week_plan', args: {} }]))
      .mockRejectedValueOnce(new Error('network'));
    const result = await runGemTurn(input({ streamTurn }));
    expect(result.ui).toEqual([{ kind: 'week_plan_intake' }]);
    expect(result.text).toBe('Lead-in.');
  });

  it('answers calls beyond 4 in one round with an error, in order', async () => {
    const calls = Array.from({ length: 6 }, (_, i) => ({ name: 'get_weather', args: { date: `2026-11-1${i}` }, id: `c${i}` }));
    const forecast = jest.fn(async () => null);
    const { streamTurn, requests } = scripted([turn('', calls), turn('Done.')]);
    await runGemTurn(input({ streamTurn, ctx: { ...ctx, getForecast: forecast } }));
    expect(forecast).toHaveBeenCalledTimes(4);
    const parts = (requests[1].contents[2].parts ?? []) as Array<{ functionResponse: { id?: string; response: unknown } }>;
    expect(parts.map(p => p.functionResponse.id)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5']);
    expect(parts.slice(0, 4).every(p => (p.functionResponse.response as { unavailable?: boolean }).unavailable)).toBe(true);
    expect(parts.slice(4).map(p => p.functionResponse.response)).toEqual([
      { error: 'Too many calls in one step' },
      { error: 'Too many calls in one step' },
    ]);
  });

  it('allows at most 2 search_products calls per turn', async () => {
    const searchProducts = jest.fn(async () => []);
    const search = (q: string) => ({ name: 'search_products', args: { query: q } });
    const { streamTurn, requests } = scripted([
      turn('', [search('a'), search('b')]),
      turn('', [search('c')]),
      turn('Nothing found.'),
    ]);
    const result = await runGemTurn(input({ streamTurn, ctx: { ...ctx, searchProducts } }));
    expect(searchProducts).toHaveBeenCalledTimes(2);
    const third = (requests[2].contents[4].parts ?? [])[0] as { functionResponse: { response: unknown } };
    expect(third.functionResponse.response).toEqual({ error: 'Search limit reached for this message' });
    expect(result.toolCalls.map(c => c.ok)).toEqual([true, true, false]);
  });

  it('does not execute tools in the final round', async () => {
    const execute = jest.fn(async () => ({ response: { ok: true } }));
    const tool: GemTool = { name: 'probe', declaration: { name: 'probe', description: 'probe tool', parameters: { type: 'object', properties: {} } }, statusLabel: () => 'Probing', execute };
    const { streamTurn } = scripted([turn('', [{ name: 'probe', args: {} }])]);
    const result = await runGemTurn(input({ streamTurn, tools: [tool] }));
    expect(streamTurn).toHaveBeenCalledTimes(4);
    expect(execute).toHaveBeenCalledTimes(3);
    expect(result.toolCalls[3]).toEqual({ name: 'probe', args: {}, ok: false });
  });

  it('empty text and no UI falls back even when the model finished', async () => {
    const { streamTurn } = scripted([turn('')]);
    const result = await runGemTurn(input({ streamTurn }));
    expect(result.text).toBe(TURN_FALLBACK_TEXT);
  });

  it('a later-round failure after stop reports aborted', async () => {
    const controller = new AbortController();
    const streamTurn = jest
      .fn()
      .mockResolvedValueOnce(turn('Lead-in.', [{ name: 'get_weather', args: {} }]))
      .mockImplementationOnce(async () => {
        controller.abort();
        throw new Error('aborted');
      });
    const result = await runGemTurn(input({ streamTurn, signal: controller.signal }));
    expect(result).toMatchObject({ aborted: true, text: 'Lead-in.' });
  });

  it('rethrows a first-round failure', async () => {
    const streamTurn = jest.fn().mockRejectedValue(new Error('429'));
    await expect(runGemTurn(input({ streamTurn }))).rejects.toThrow('429');
  });
});
