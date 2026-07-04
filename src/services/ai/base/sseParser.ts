/**
 * Accumulates raw SSE text from Gemini's `streamGenerateContent?alt=sse`
 * and yields plain text deltas. Chunks may split anywhere (mid-line,
 * mid-JSON); frames are delimited by a blank line (\n\n or \r\n\r\n).
 */
export function createSseAccumulator(): { push(chunk: string): string[] } {
  let buffer = '';

  const extractDelta = (payload: string): string => {
    try {
      const json = JSON.parse(payload);
      const parts: Array<{ text?: string }> = json?.candidates?.[0]?.content?.parts ?? [];
      return parts.map(part => part?.text ?? '').join('');
    } catch {
      return '';
    }
  };

  return {
    push(chunk: string): string[] {
      buffer += chunk;
      const deltas: string[] = [];
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary).replace(/^\r?\n\r?\n/, '');
        for (const line of frame.split(/\r?\n/)) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          const delta = extractDelta(payload);
          if (delta) deltas.push(delta);
        }
        boundary = buffer.search(/\r?\n\r?\n/);
      }
      return deltas;
    },
  };
}
