import { createSseAccumulator } from '../sseParser';

const frame = (text: string) =>
  `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`;

describe('createSseAccumulator', () => {
  it('extracts the text delta from a complete SSE frame', () => {
    const acc = createSseAccumulator();
    expect(acc.push(frame('Hello'))).toEqual(['Hello']);
  });

  it('buffers frames split across chunks at arbitrary boundaries', () => {
    const acc = createSseAccumulator();
    const full = frame('Hello world');
    expect(acc.push(full.slice(0, 25))).toEqual([]);
    expect(acc.push(full.slice(25))).toEqual(['Hello world']);
  });

  it('returns multiple deltas when one chunk holds several frames', () => {
    const acc = createSseAccumulator();
    expect(acc.push(frame('a') + frame('b'))).toEqual(['a', 'b']);
  });

  it('handles CRLF frame delimiters', () => {
    const acc = createSseAccumulator();
    const crlf = frame('hey').replace(/\n/g, '\r\n');
    expect(acc.push(crlf)).toEqual(['hey']);
  });

  it('ignores non-data lines, [DONE], and frames without text parts', () => {
    const acc = createSseAccumulator();
    const noise =
      ': keepalive\n\n' +
      'data: [DONE]\n\n' +
      `data: ${JSON.stringify({ candidates: [{ finishReason: 'STOP' }] })}\n\n`;
    expect(acc.push(noise)).toEqual([]);
  });

  it('joins multiple text parts inside one frame', () => {
    const acc = createSseAccumulator();
    const multi = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }] })}\n\n`;
    expect(acc.push(multi)).toEqual(['ab']);
  });
});

describe('createSseEventAccumulator', () => {
  const { createSseEventAccumulator } = require('../sseParser');
  const dataFrame = (candidate: Record<string, unknown>) =>
    `data: ${JSON.stringify({ candidates: [candidate] })}\n\n`;

  it('yields one event with the text part of a frame', () => {
    const acc = createSseEventAccumulator();
    expect(acc.push(dataFrame({ content: { parts: [{ text: 'Hi' }] } }))).toEqual([
      { parts: [{ text: 'Hi' }] },
    ]);
  });

  it('keeps a functionCall part with name and args intact', () => {
    const acc = createSseEventAccumulator();
    const call = { functionCall: { name: 'build_outfit', args: { occasion: 'dinner', mustIncludeItemIds: ['a1'] } } };
    const [event] = acc.push(dataFrame({ content: { parts: [call] }, finishReason: 'STOP' }));
    expect(event.parts).toEqual([call]);
    expect(event.finishReason).toBe('STOP');
  });

  it('yields one event only after a frame split mid-JSON is completed', () => {
    const acc = createSseEventAccumulator();
    const full = dataFrame({ content: { parts: [{ functionCall: { name: 'ask_choice', args: { options: ['a', 'b'] } } }] } });
    const cut = full.indexOf('ask_choice') + 4;
    expect(acc.push(full.slice(0, cut))).toEqual([]);
    const events = acc.push(full.slice(cut));
    expect(events).toHaveLength(1);
    expect(events[0].parts[0]).toEqual({ functionCall: { name: 'ask_choice', args: { options: ['a', 'b'] } } });
  });

  it('yields text and function call parts of one frame in order', () => {
    const acc = createSseEventAccumulator();
    const parts = [{ text: 'Here is a look.' }, { functionCall: { name: 'present_outfit', args: { itemIds: ['x'] } } }];
    expect(acc.push(dataFrame({ content: { parts } }))).toEqual([{ parts }]);
  });

  it('preserves part fields it does not understand, such as thought signatures', () => {
    const acc = createSseEventAccumulator();
    const part = { functionCall: { name: 'get_weather', args: {} }, thoughtSignature: 'c2ln', futureField: { a: 1 } };
    expect(acc.push(dataFrame({ content: { parts: [part] } }))[0].parts[0]).toEqual(part);
  });

  it('emits a finish-only frame as an event with no parts and skips noise', () => {
    const acc = createSseEventAccumulator();
    const noise = ': keepalive\n\ndata: [DONE]\n\ndata: {not json\n\n';
    expect(acc.push(noise + dataFrame({ finishReason: 'STOP' }))).toEqual([{ parts: [], finishReason: 'STOP' }]);
  });

  it('surfaces a promptFeedback block as a BLOCKED finish event', () => {
    const acc = createSseEventAccumulator();
    const blocked = `data: ${JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } })}\n\n`;
    expect(acc.push(blocked)).toEqual([{ parts: [], finishReason: 'BLOCKED' }]);
  });
});
