import {
  normalizePersistRequest,
  persistVariation,
  variationTypeFromRequest,
} from './variation-persist';

// Records every call so tests can assert what was written.
function fakeClient({ existing = null as any, insertError = null as any } = {}) {
  const calls: Array<{ table: string; op: string; payload?: any; filters: any[] }> = [];
  const client = {
    calls,
    from(table: string) {
      const call: any = { table, op: 'select', filters: [] };
      calls.push(call);
      const chain: any = {
        select: () => chain,
        eq: (column: string, value: unknown) => { call.filters.push([column, value]); return chain; },
        limit: () => chain,
        maybeSingle: async () => ({ data: existing, error: null }),
        single: async () => ({ data: insertError ? null : { id: 'variation-1', ...call.payload }, error: insertError }),
        insert: (payload: any) => { call.op = 'insert'; call.payload = payload; return chain; },
        update: (payload: any) => { call.op = 'update'; call.payload = payload; return Object.assign(Promise.resolve({ error: null }), chain, { eq: (c: string, v: unknown) => { call.filters.push([c, v]); return Object.assign(Promise.resolve({ error: null }), { eq: (c2: string, v2: unknown) => { call.filters.push([c2, v2]); return Promise.resolve({ error: null }); } }); } }); },
      };
      return chain;
    },
  };
  return client;
}

const input = {
  userId: 'user-1',
  tryonResultId: 'result-1',
  requestId: 'req-123',
  variationType: 'pose' as const,
  variationValue: 'Walking towards camera',
  imageUrl: 'https://img/pose.png',
  metadata: { pose: 'Walking towards camera' },
};

describe('variation persistence', () => {
  it('only persists when the app opts in with a try-on id and request id', () => {
    expect(normalizePersistRequest({ persistResult: true, tryonResultId: 'r', requestId: 'q' }))
      .toEqual({ tryonResultId: 'r', requestId: 'q' });
    expect(normalizePersistRequest({ tryonResultId: 'r', requestId: 'q' })).toBeNull();
    expect(normalizePersistRequest({ persistResult: true, tryonResultId: 'r' })).toBeNull();
    expect(normalizePersistRequest({ persistResult: true, tryonResultId: 'r', requestId: 'x'.repeat(101) })).toBeNull();
  });

  it('works out the variation type from the request', () => {
    expect(variationTypeFromRequest({ targetPose: 'Sitting' })).toBe('pose');
    expect(variationTypeFromRequest({ targetScene: 'paris' })).toBe('scene');
    expect(variationTypeFromRequest({ targetColor: '#000' })).toBe('color');
    expect(variationTypeFromRequest({ variationType: 'scene', targetPose: 'x' })).toBe('scene');
    expect(variationTypeFromRequest({})).toBeNull();
  });

  it('saves the variation with its request id and points the try-on at the new image', async () => {
    const client = fakeClient();
    const row = await persistVariation(client, input);

    const insert = client.calls.find(c => c.op === 'insert');
    expect(insert?.table).toBe('virtual_tryon_variations');
    expect(insert?.payload).toEqual(expect.objectContaining({
      user_id: 'user-1',
      tryon_result_id: 'result-1',
      variation_type: 'pose',
      variation_value: 'Walking towards camera',
      image_url: 'https://img/pose.png',
      metadata: { pose: 'Walking towards camera', request_id: 'req-123' },
    }));
    const update = client.calls.find(c => c.op === 'update');
    expect(update?.table).toBe('virtual_tryon_results');
    expect(update?.payload).toEqual(expect.objectContaining({ result_image_url: 'https://img/pose.png' }));
    expect(update?.filters).toEqual([['id', 'result-1'], ['user_id', 'user-1']]);
    expect(row.id).toBe('variation-1');
  });

  it('returns the existing row instead of saving twice for the same request', async () => {
    const existing = { id: 'variation-0', image_url: 'https://img/old.png' };
    const client = fakeClient({ existing });
    expect(await persistVariation(client, input)).toBe(existing);
    expect(client.calls.some(c => c.op === 'insert' || c.op === 'update')).toBe(false);
  });

  it('reports a failed save', async () => {
    const client = fakeClient({ insertError: { message: 'denied' } });
    await expect(persistVariation(client, input)).rejects.toThrow('Failed to save variation: denied');
  });
});
