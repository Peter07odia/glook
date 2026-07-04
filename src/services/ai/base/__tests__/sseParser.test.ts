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
