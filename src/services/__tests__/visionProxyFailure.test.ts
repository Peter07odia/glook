// Mock supabase so importing visionAnalysisService doesn't touch native/env deps.
jest.mock('../../lib/supabase', () => ({ supabase: { functions: { invoke: jest.fn() } } }));

import { describeVisionProxyFailure } from '../visionAnalysisService';

describe('describeVisionProxyFailure', () => {
  it('surfaces the upstream code and error so the capacity retry classifier can match', () => {
    const message = describeVisionProxyFailure(502, {
      code: 'UPSTREAM_ERROR',
      error: 'Gemini returned HTTP 503',
    });

    // Client-visible proxy status...
    expect(message).toContain('502');
    // ...AND the real upstream status the retry loop keys on ("503").
    expect(message).toContain('503');
  });

  it('falls back to "network" when status and body are absent', () => {
    expect(describeVisionProxyFailure(undefined, null)).toBe('Vision request failed (HTTP network)');
  });
});
