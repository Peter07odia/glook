/**
 * Parses raw SSE text from Gemini's `streamGenerateContent?alt=sse`.
 * Chunks may split anywhere (mid-line, mid-JSON); frames are delimited by a
 * blank line (\n\n or \r\n\r\n). Each `data:` frame is one GenerateContentResponse.
 */

export interface GeminiStreamEvent {
  /** `candidates[0].content.parts` exactly as received, unknown fields included. */
  parts: Array<Record<string, unknown>>;
  finishReason?: string;
}

const toEvent = (payload: string): GeminiStreamEvent | null => {
  let json: any;
  try {
    json = JSON.parse(payload);
  } catch {
    return null;
  }
  const candidate = json?.candidates?.[0];
  if (!candidate || typeof candidate !== 'object') {
    // A prompt rejected before generation carries only promptFeedback.blockReason.
    return json?.promptFeedback?.blockReason ? { parts: [], finishReason: 'BLOCKED' } : null;
  }
  const rawParts = candidate.content?.parts;
  const parts = Array.isArray(rawParts)
    ? rawParts.filter((part: unknown): part is Record<string, unknown> => typeof part === 'object' && part !== null)
    : [];
  const event: GeminiStreamEvent = { parts };
  if (typeof candidate.finishReason === 'string') event.finishReason = candidate.finishReason;
  return event;
};

/** Yields one event per complete SSE data frame. */
export function createSseEventAccumulator(): { push(chunk: string): GeminiStreamEvent[] } {
  let buffer = '';

  return {
    push(chunk: string): GeminiStreamEvent[] {
      buffer += chunk;
      const events: GeminiStreamEvent[] = [];
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary).replace(/^\r?\n\r?\n/, '');
        for (const line of frame.split(/\r?\n/)) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          const event = toEvent(payload);
          if (event) events.push(event);
        }
        boundary = buffer.search(/\r?\n\r?\n/);
      }
      return events;
    },
  };
}

/** Text-only view: yields the concatenated text of each frame that has any. */
export function createSseAccumulator(): { push(chunk: string): string[] } {
  const events = createSseEventAccumulator();
  return {
    push(chunk: string): string[] {
      const deltas: string[] = [];
      for (const event of events.push(chunk)) {
        const delta = event.parts.map(part => (typeof part.text === 'string' ? part.text : '')).join('');
        if (delta) deltas.push(delta);
      }
      return deltas;
    },
  };
}
