import { StylistBackfillService, type BackfillDeps } from '../stylistBackfillService';

const mockDb: { row: Record<string, unknown>; updates: Array<Record<string, unknown>> } = { row: {}, updates: [] };
jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: mockDb.row, error: null }) }) }),
      update: (payload: Record<string, unknown>) => {
        mockDb.updates.push(payload);
        return { eq: async () => ({ error: null }) };
      },
    }),
  },
}));
import type { SavedWardrobeItem } from '../searchItemToWardrobeService';

const item = (n: number, stylist?: Record<string, unknown>): SavedWardrobeItem => ({
  id: `item-${n}`,
  membership_id: `m-${n}`,
  is_favorite: false,
  name: `Item ${n}`,
  image_url: '',
  source_type: 'user_upload',
  category_type: 'tops',
  style_attributes: { categorization: { colors: { primary: 'black' }, ...(stylist ? { stylist } : {}) } },
});

function harness(over: Partial<BackfillDeps> = {}) {
  const calls: string[][] = [];
  const saved = new Map<string, unknown>();
  const store = new Map<string, string>();
  const deps: BackfillDeps = {
    generate: async prompt => {
      const ids = [...prompt.matchAll(/"id":"(item-\d+)"/g)].map(m => m[1]);
      calls.push(ids);
      return { items: ids.map(id => ({ id, formality: 3, warmth: 2, confidence: 0.8 })) };
    },
    save: async (id, stylist) => {
      saved.set(id, stylist);
    },
    storage: {
      getItem: async k => store.get(k) ?? null,
      setItem: async (k, v) => {
        store.set(k, v);
      },
    },
    ...over,
  };
  return { service: new StylistBackfillService(deps), calls, saved, store };
}

const many = (n: number) => Array.from({ length: n }, (_, i) => item(i + 1));

test('needsBackfill is true without a stylist block or below stylist version 4', () => {
  const { service } = harness();
  expect(service.needsBackfill(item(1))).toBe(true);
  expect(service.needsBackfill(item(2, { formality: 3 }))).toBe(true);
  expect(service.needsBackfill(item(3, { formality: 3, stylistVersion: 1 }))).toBe(true);
  expect(service.needsBackfill(item(4, { formality: 3, stylistVersion: 6 }))).toBe(false);
});

test('a version-3 item is re-sent; a version-6 item is not', async () => {
  const { service, calls } = harness();
  await service.run([item(1, { formality: 3, warmth: 2 }), item(2, { formality: 3, stylistVersion: 6 })]);
  expect(calls).toEqual([['item-1']]);
});

test('items attempted under the version-1 key are sent once more, then remembered under v4', async () => {
  const { service, calls, store } = harness();
  store.set('gem_stylist_backfill_attempted_v1', JSON.stringify(['item-1']));
  await service.run([item(1)]);
  await service.run([item(1)]);
  expect(calls).toEqual([['item-1']]);
  expect(JSON.parse(store.get('gem_stylist_backfill_attempted_v6')!)).toEqual(['item-1']);
});

test('saved stylist data carries stylistVersion 4', async () => {
  const { service, saved } = harness();
  await service.run([item(1)]);
  expect(saved.get('item-1')).toEqual({ formality: 3, warmth: 2, confidence: 0.8, stylistVersion: 6 });
});

test('a visit sends every pending item up to the 300-item ceiling', async () => {
  const { service, calls } = harness();
  const result = await service.run(many(130));
  expect(calls.map(c => c.length)).toEqual([20, 20, 20, 20, 20, 20, 10]);
  expect(result).toEqual({ processed: 130, remaining: 0 });
});

test('the new style fields are validated before saving', async () => {
  const { service, saved } = harness({
    generate: async () => ({
      items: [{ id: 'item-1', silhouette: 'fitted', texture: 'velvet', metal: 'gold', role: 'hero', length: 'long', visualWeight: 'heavy' }],
    }),
  });
  await service.run([item(1)]);
  expect(saved.get('item-1')).toEqual({ silhouette: 'fitted', metal: 'gold', length: 'long', visualWeight: 'heavy', stylistVersion: 6 });
});

const retag = { id: 'item-1', formality: 4, warmth: 3, coverage: 'low', texture: 'knit', silhouette: 'relaxed', role: 'base', confidence: 0.7 };
const saveVia = async (row: Record<string, unknown>, stored?: Record<string, unknown>) => {
  mockDb.updates = [];
  mockDb.row = row;
  const service = new StylistBackfillService({
    generate: async () => ({ items: [retag] }),
    storage: { getItem: async () => null, setItem: async () => undefined },
  });
  await service.run([item(1, stored)]);
  return mockDb.updates;
};

test('re-tagging an existing v1 block writes only the six style fields and the version', async () => {
  const updates = await saveVia(
    {
      style_attributes: {
        extraction: { kind: 'piece' },
        categorization: {
          colors: { primary: 'black' },
          stylist: { formality: 3, formalityMax: 4, warmth: 2, coverage: 'high', confidence: 0.9 },
          stylistSource: 'vision',
        },
      },
      attribute_overrides: { formality: 4, warmth: 3, gender: 'female', colors: ['navy'] },
    },
    { formality: 3 },
  );
  expect(updates).toHaveLength(1);
  expect(Object.keys(updates[0])).toEqual(['style_attributes']);
  expect(updates[0].style_attributes).toEqual({
    extraction: { kind: 'piece' },
    categorization: {
      colors: { primary: 'black' },
      stylist: {
        formality: 3,
        formalityMax: 4,
        warmth: 2,
        coverage: 'high',
        confidence: 0.9,
        texture: 'knit',
        silhouette: 'relaxed',
        role: 'base',
        stylistVersion: 6,
      },
      stylistSource: 'vision',
    },
  });
});

test('an item with no stylist block gets the full set of fields', async () => {
  const updates = await saveVia({ style_attributes: { categorization: { colors: { primary: 'black' } } } });
  const { id: _id, ...fields } = retag;
  expect(updates[0].style_attributes).toEqual({
    categorization: {
      colors: { primary: 'black' },
      stylist: { ...fields, stylistVersion: 6 },
      stylistSource: 'text_backfill',
    },
  });
});

test('45 items with defaults: 3 calls of 20, 20 and 5', async () => {
  const { service, calls, saved } = harness();
  const result = await service.run(many(45));
  expect(calls.map(c => c.length)).toEqual([20, 20, 5]);
  expect(saved.size).toBe(45);
  expect(result).toEqual({ processed: 45, remaining: 0 });
});

test('maxBatches 1 processes 20 and reports 25 remaining', async () => {
  const { service } = harness();
  expect(await service.run(many(45), { maxBatches: 1 })).toEqual({ processed: 20, remaining: 25 });
});

test('items that already have stylist attributes are not sent', async () => {
  const { service, calls } = harness();
  await service.run([item(1, { formality: 2, stylistVersion: 6 }), item(2)]);
  expect(calls).toEqual([['item-2']]);
});

test('a response naming an unknown id is ignored', async () => {
  const { service, saved } = harness({
    generate: async () => ({ items: [{ id: 'ghost', formality: 3 }, { id: 'item-1', formality: 2 }] }),
  });
  await service.run([item(1)]);
  expect([...saved.keys()]).toEqual(['item-1']);
});

test('out-of-range values are dropped before saving', async () => {
  const { service, saved } = harness({
    generate: async () => ({ items: [{ id: 'item-1', formality: 9, warmth: 4 }] }),
  });
  await service.run([item(1)]);
  expect(saved.get('item-1')).toEqual({ warmth: 4, stylistVersion: 6 });
});

test('a failing batch is skipped; the others are still saved', async () => {
  let call = 0;
  const { service, saved } = harness({
    generate: async prompt => {
      call += 1;
      if (call === 2) throw new Error('model down');
      const ids = [...prompt.matchAll(/"id":"(item-\d+)"/g)].map(m => m[1]);
      return { items: ids.map(id => ({ id, formality: 3 })) };
    },
  });
  const result = await service.run(many(45));
  expect(saved.size).toBe(25);
  expect(result).toEqual({ processed: 25, remaining: 20 });
});

test('items that were attempted are not sent again, even if saving failed', async () => {
  const save = jest.fn(async () => {
    throw new Error('permission denied');
  });
  const { service, calls, store } = harness({ save });
  await service.run([item(1)]);
  await service.run([item(1)]);
  expect(calls).toHaveLength(1);
  expect(store.size).toBe(1);
});

test('a second run resumes with the items an interrupted run did not reach', async () => {
  const { service, calls } = harness();
  await service.run(many(30), { maxBatches: 1 });
  await service.run(many(30));
  expect(calls.map(c => c.length)).toEqual([20, 10]);
  expect(calls[1][0]).toBe('item-21');
});

test('concurrent runs do not double-send', async () => {
  const { service, calls } = harness();
  await Promise.all([service.run(many(5)), service.run(many(5))]);
  expect(calls).toHaveLength(1);
});

test('the wardrobe screen starts the backfill once per mount after loading', () => {
  const { readFileSync } = require('fs');
  const { join } = require('path');
  const source: string = readFileSync(join(__dirname, '../../components/screens/WardrobeScreen.tsx'), 'utf8');
  expect(source).toMatch(/if \(!stylistBackfillStartedRef\.current\) \{\s*stylistBackfillStartedRef\.current = true;\s*void stylistBackfillService\.run\(loadedItems\);/);
});

test('the prompt and schema ask for formalityMax', async () => {
  let prompt = '';
  let schema: Record<string, any> = {};
  const { service } = harness({
    generate: async (p, sc) => {
      prompt = p;
      schema = sc;
      return { items: [] };
    },
  });
  await service.run([item(1)]);
  expect(prompt).toContain('formalityMax: highest level this item can be styled up to; equal to formality if single-purpose');
  expect(schema.properties.items.items.properties.formalityMax).toEqual({ type: 'integer', minimum: 1, maximum: 5 });
});

test('the prompt and schema ask for the six style fields', async () => {
  let prompt = '';
  let schema: Record<string, any> = {};
  const { service } = harness({
    generate: async (p, sc) => {
      prompt = p;
      schema = sc;
      return { items: [] };
    },
  });
  await service.run([item(1)]);
  for (const field of ['silhouette', 'length', 'texture', 'visualWeight', 'metal', 'role']) {
    expect(prompt).toContain(`- ${field} `);
    expect(schema.properties.items.items.properties[field]).toMatchObject({ type: 'string', enum: expect.any(Array) });
  }
  expect(prompt).toContain('fitted|regular|relaxed|oversized');
  expect(prompt).toContain('sequin_embellished');
});
