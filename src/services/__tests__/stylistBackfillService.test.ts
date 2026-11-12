import { StylistBackfillService, type BackfillDeps } from '../stylistBackfillService';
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

test('needsBackfill is true only without a stylist block', () => {
  const { service } = harness();
  expect(service.needsBackfill(item(1))).toBe(true);
  expect(service.needsBackfill(item(2, { formality: 3 }))).toBe(false);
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
  await service.run([item(1, { formality: 2 }), item(2)]);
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
  expect(saved.get('item-1')).toEqual({ warmth: 4 });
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
