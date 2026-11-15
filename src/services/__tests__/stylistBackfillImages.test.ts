/**
 * Photo re-tag (stylist version 3): items with a photo are sent as images in
 * batches of six, each labelled with its id. Fakes only; no model calls.
 */
import { mergeBackfillStylist, StylistBackfillService, type BackfillDeps, type BackfillPart } from '../stylistBackfillService';
import type { SavedWardrobeItem } from '../searchItemToWardrobeService';

jest.mock('../../lib/supabase', () => ({ supabase: {} }));

const item = (n: number, over: Partial<SavedWardrobeItem> = {}, stylist?: Record<string, unknown>): SavedWardrobeItem =>
  ({
    id: `item-${n}`,
    membership_id: `m-${n}`,
    is_favorite: false,
    name: `Item ${n}`,
    image_url: `https://abc.supabase.co/storage/v1/object/public/w/${n}.jpg`,
    source_type: 'user_upload',
    category_type: 'tops',
    style_attributes: { categorization: { colors: { primary: 'black' }, ...(stylist ? { stylist } : {}) } },
    ...over,
  }) as SavedWardrobeItem;

const idsIn = (parts: BackfillPart[]) =>
  parts
    .filter((p): p is { text: string } => 'text' in p)
    .map(p => /^Item id "(item-\d+)"/.exec(p.text)?.[1])
    .filter((id): id is string => !!id);

const clock = { now: Date.UTC(2026, 10, 14, 12) };
beforeEach(() => {
  clock.now = Date.UTC(2026, 10, 14, 12);
});

function harness(over: Partial<BackfillDeps> = {}) {
  const imageCalls: BackfillPart[][] = [];
  const textCalls: string[][] = [];
  const saved = new Map<string, { stylist: unknown; source?: string }>();
  const store = new Map<string, string>();
  const deps: BackfillDeps = {
    generate: async prompt => {
      const ids = [...prompt.matchAll(/"id":"(item-\d+)"/g)].map(m => m[1]);
      textCalls.push(ids);
      return { items: ids.map(id => ({ id, formality: 2 })) };
    },
    generateWithImages: async parts => {
      imageCalls.push(parts);
      return {
        items: idsIn(parts).map(id => ({ id, aesthetic: 'sporty', colorFamily: 'green', hasLogoPrint: false, formality: 2 })),
      };
    },
    loadImage: async url => ({ data: `b64:${url}`, mimeType: 'image/jpeg' }),
    save: async (id, stylist, source) => {
      saved.set(id, { stylist, source });
    },
    now: () => clock.now,
    storage: {
      getItem: async k => store.get(k) ?? null,
      setItem: async (k, v) => {
        store.set(k, v);
      },
    },
    ...over,
  };
  return { service: new StylistBackfillService(deps), imageCalls, textCalls, saved, store };
}

test('items with a photo are sent as images, six per call, each labelled with its id', async () => {
  const { service, imageCalls, textCalls } = harness();
  await service.run(Array.from({ length: 13 }, (_, i) => item(i + 1)));
  expect(imageCalls.map(idsIn).map(ids => ids.length)).toEqual([6, 6, 1]);
  expect(textCalls).toEqual([]);
  const parts = imageCalls[0];
  parts.forEach((p, i) => {
    if ('text' in p && p.text.startsWith('Item id')) expect('inlineData' in parts[i + 1]).toBe(true);
  });
  expect(parts.filter(p => 'inlineData' in p)).toHaveLength(6);
});

test('the flat lay is preferred and the image prompt asks for the photo fields', async () => {
  const loadImage = jest.fn(async (url: string) => ({ data: url, mimeType: 'image/jpeg' }));
  const { service, imageCalls } = harness({ loadImage });
  await service.run([item(1, { flat_lay_url: 'https://abc.supabase.co/storage/v1/object/public/w/flat-1.png' })]);
  expect(loadImage).toHaveBeenCalledWith('https://abc.supabase.co/storage/v1/object/public/w/flat-1.png');
  const prompt = (imageCalls[0][0] as { text: string }).text;
  for (const field of ['aesthetic', 'hasLogoPrint', 'colorFamily', 'isNeutral', 'setContents']) expect(prompt).toContain(field);
  expect(prompt).toContain('from the photo');
});

test('saved image tags carry stylistVersion 3 and the photo fields, validated', async () => {
  const { service, saved } = harness({
    generateWithImages: async parts => ({
      items: idsIn(parts).map(id => ({ id, aesthetic: 'cottagecore', colorFamily: 'green', isNeutral: false, setContents: ['outerwear', 'hat'] })),
    }),
  });
  await service.run([item(1, { category_type: 'outfit_set' })]);
  expect(saved.get('item-1')).toEqual({
    stylist: { colorFamily: 'green', isNeutral: false, setContents: ['outerwear'], stylistVersion: 6 },
    source: 'image',
  });
});

test('an item whose photo will not load is not text-tagged and stays eligible for a photo attempt', async () => {
  let broken = true;
  const { service, imageCalls, textCalls, saved } = harness({
    loadImage: async url => (broken && url.endsWith('/2.jpg') ? null : { data: 'x', mimeType: 'image/jpeg' }),
  });
  await service.run([item(1), item(2), item(3, { image_url: '' })]);
  expect(imageCalls.map(idsIn)).toEqual([['item-1']]);
  expect(textCalls).toEqual([['item-3']]);
  expect(saved.has('item-2')).toBe(false);
  broken = false;
  await service.run([item(1), item(2), item(3, { image_url: '' })]);
  expect(imageCalls.map(idsIn)).toEqual([['item-1'], ['item-2']]);
});

test('103 pending photo items are all processed in one visit', async () => {
  const { service, imageCalls } = harness();
  const result = await service.run(Array.from({ length: 103 }, (_, i) => item(i + 1)));
  expect(imageCalls.map(idsIn).flat()).toHaveLength(103);
  expect(Math.max(...imageCalls.map(c => idsIn(c).length))).toBe(6);
  expect(result).toEqual({ processed: 103, remaining: 0 });
});

test('a visit has a hard ceiling of 300 items', async () => {
  const { service, imageCalls, textCalls } = harness();
  const result = await service.run(Array.from({ length: 330 }, (_, i) => item(i + 1)));
  expect(imageCalls.map(idsIn).flat().length + textCalls.flat().length).toBe(300);
  expect(result).toEqual({ processed: 300, remaining: 30 });
});

test('the photo category is asked for and stored', async () => {
  const { service, imageCalls, saved } = harness({
    generateWithImages: async parts => {
      imageCalls.push(parts);
      return { items: idsIn(parts).map(id => ({ id, category: 'outfit_set', setContents: ['top', 'bottom'] })) };
    },
  });
  await service.run([item(1, { category_type: 'bottoms', name: 'Plaid Button Up Shirt' })]);
  expect((imageCalls[0][0] as { text: string }).text).toContain('- category tops|bottoms|dresses|outfit_set|outerwear|footwear|accessories');
  expect(saved.get('item-1')).toEqual({ stylist: { photoCategory: 'outfit_set', setContents: ['top', 'bottom'], stylistVersion: 6 }, source: 'image' });
});

test('each item is sent at most once per version, under the v3 key', async () => {
  const { service, imageCalls, store } = harness();
  await service.run([item(1)]);
  await service.run([item(1)]);
  expect(imageCalls).toHaveLength(1);
  expect(JSON.parse(store.get('gem_stylist_backfill_attempted_v6')!)).toEqual(['item-1']);
});

test('a version-3 item is re-tagged; a version-6 item is not', async () => {
  const { service, imageCalls } = harness();
  await service.run([item(1, {}, { formality: 3, stylistVersion: 3 }), item(2, {}, { formality: 3, stylistVersion: 6 })]);
  expect(imageCalls.map(idsIn)).toEqual([['item-1']]);
});

test('a failing image call leaves its items eligible for a later visit', async () => {
  let first = true;
  const { service, imageCalls, saved } = harness({
    generateWithImages: async parts => {
      imageCalls.push(parts);
      if (first) {
        first = false;
        throw new Error('model down');
      }
      return { items: idsIn(parts).map(id => ({ id, aesthetic: 'classic' })) };
    },
  });
  await service.run([item(1)]);
  await service.run([item(1)]);
  expect(imageCalls).toHaveLength(2);
  expect(saved.has('item-1')).toBe(true);
});

test('each photo call stays under the 3MB base64 budget', async () => {
  const { service, imageCalls } = harness({ loadImage: async () => ({ data: 'x'.repeat(900_000), mimeType: 'image/jpeg' }) });
  await service.run(Array.from({ length: 7 }, (_, i) => item(i + 1)));
  for (const parts of imageCalls) {
    const total = parts.reduce((sum, p) => sum + ('inlineData' in p ? p.inlineData.data.length : 0), 0);
    expect(total).toBeLessThanOrEqual(3_000_000);
  }
  expect(imageCalls.map(idsIn).map(ids => ids.length)).toEqual([3, 3, 1]);
});

test('two failed photo calls stop the photo path for the visit and for 6 hours; text is unaffected', async () => {
  const generateWithImages = jest.fn(async () => {
    throw new Error('model down');
  });
  const { service, textCalls, store } = harness({ generateWithImages });
  const visit = [...Array.from({ length: 30 }, (_, i) => item(i + 1)), item(99, { image_url: '' })];
  await service.run(visit);
  expect(generateWithImages).toHaveBeenCalledTimes(2);
  expect(textCalls).toEqual([['item-99']]);
  expect(store.get('gem_stylist_backfill_photo_failed_at')).toBe(String(clock.now));

  clock.now += 5 * 3600_000;
  await service.run(visit);
  expect(generateWithImages).toHaveBeenCalledTimes(2);

  clock.now += 2 * 3600_000;
  await service.run(visit);
  expect(generateWithImages).toHaveBeenCalledTimes(4);
});

test('a single failed photo call does not stop the visit', async () => {
  let n = 0;
  const { service, imageCalls, store } = harness({
    generateWithImages: async parts => {
      imageCalls.push(parts);
      n += 1;
      if (n === 1) throw new Error('blip');
      return { items: idsIn(parts).map(id => ({ id, aesthetic: 'classic' })) };
    },
  });
  await service.run(Array.from({ length: 18 }, (_, i) => item(i + 1)));
  expect(imageCalls).toHaveLength(3);
  expect(store.has('gem_stylist_backfill_photo_failed_at')).toBe(false);
});

test('at most 6 photos load at once', async () => {
  let active = 0;
  let peak = 0;
  const { service } = harness({
    loadImage: async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(r => setTimeout(r, 2));
      active -= 1;
      return { data: 'x', mimeType: 'image/jpeg' };
    },
  });
  await service.run(Array.from({ length: 40 }, (_, i) => item(i + 1)));
  expect(peak).toBeLessThanOrEqual(6);
  expect(peak).toBeGreaterThan(1);
});

describe('mergeBackfillStylist', () => {
  const v2 = {
    formality: 3,
    formalityMax: 4,
    warmth: 2,
    texture: 'knit',
    silhouette: 'relaxed',
    confidence: 0.9,
    stylistVersion: 2,
  };
  const tags = { formality: 5, texture: 'leather', aesthetic: 'edgy', hasLogoPrint: true, colorFamily: 'blue', isNeutral: true, stylistVersion: 6 };

  test('a v2 block gains only the photo fields and the version', () => {
    const current = { extraction: { kind: 'piece' }, categorization: { colors: { primary: 'white' }, stylist: v2, stylistSource: 'vision' } };
    expect(mergeBackfillStylist(current, tags as never)).toEqual({
      extraction: { kind: 'piece' },
      categorization: {
        colors: { primary: 'white' },
        stylist: { ...v2, aesthetic: 'edgy', hasLogoPrint: true, colorFamily: 'blue', isNeutral: true, stylistVersion: 6 },
        stylistSource: 'vision',
      },
    });
  });

  test('a photo re-tag replaces every field it returns, confidence included, and keeps the rest', () => {
    const v3 = { ...v2, confidence: 0.5, aesthetic: 'classic', colorFamily: 'white', stylistVersion: 3 };
    const photo = { ...tags, photoCategory: 'outfit_set', setContents: ['top', 'bottom'], gender: 'unisex', confidence: 0.9 };
    const merged = mergeBackfillStylist({ categorization: { stylist: v3 } }, photo as never, 'image');
    expect(merged.categorization.stylist).toEqual({
      ...v3,
      formality: 5,
      texture: 'leather',
      aesthetic: 'edgy',
      hasLogoPrint: true,
      colorFamily: 'blue',
      isNeutral: true,
      photoCategory: 'outfit_set',
      setContents: ['top', 'bottom'],
      gender: 'unisex',
      confidence: 0.9,
      stylistVersion: 6,
    });
  });

  test('a v1 block gains the style fields and the photo fields', () => {
    const v1 = { formality: 3, warmth: 2 };
    const merged = mergeBackfillStylist({ categorization: { stylist: v1 } }, tags as never);
    expect(merged.categorization.stylist).toEqual({ ...v1, texture: 'leather', aesthetic: 'edgy', hasLogoPrint: true, colorFamily: 'blue', isNeutral: true, stylistVersion: 6 });
  });

  test('an item with no block is tagged from the image source', () => {
    const merged = mergeBackfillStylist({ categorization: {} }, tags as never, 'image');
    expect(merged.categorization).toEqual({ stylist: tags, stylistSource: 'image_backfill' });
  });
});

test('the default image call uses gemini-2.5-flash as backfill with no thinking and loads thumbnails', async () => {
  jest.resetModules();
  const mockParts = jest.fn(async () => ({ items: [] }));
  const mockCtor = jest.fn(() => ({ generateStructuredWithParts: mockParts }));
  const mockThumb = jest.fn(async () => ({ data: 'x', mimeType: 'image/jpeg' }));
  jest.doMock('../ai/base/GeminiService', () => ({ GeminiService: mockCtor }));
  jest.doMock('../ai/imageInlineData', () => ({ thumbnailInlineData: mockThumb }));
  const { StylistBackfillService: Fresh } = require('../stylistBackfillService');
  const service = new Fresh({ storage: { getItem: async () => null, setItem: async () => undefined }, save: async () => undefined });
  await service.run([item(1)]);
  expect(mockThumb).toHaveBeenCalledWith('https://abc.supabase.co/storage/v1/object/public/w/1.jpg');
  expect(mockCtor).toHaveBeenCalledWith('backfill');
  const call = mockParts.mock.calls[0] as unknown[];
  expect(call[4]).toEqual({ thinkingConfig: { thinkingBudget: 0 } });
  jest.dontMock('../ai/base/GeminiService');
  jest.dontMock('../ai/imageInlineData');
});

test('the photo re-tag requires category, gender, confidence, formality and warmth', async () => {
  const generateWithImages = jest.fn(async () => ({ items: [] }));
  const svc = new StylistBackfillService({
    generateWithImages,
    loadImage: async () => ({ data: 'x', mimeType: 'image/jpeg' }),
    save: jest.fn(),
    storage: { getItem: async () => null, setItem: async () => undefined } as never,
  } as unknown as BackfillDeps);
  await svc.run([{ id: 'a', name: 'Dress', image_url: 'https://x/a.jpg' } as never]);
  const schema = (generateWithImages.mock.calls[0] as unknown as [unknown, any])[1];
  expect(schema.properties.items.items.required).toEqual(['id', 'category', 'gender', 'confidence', 'formality', 'warmth']);
});
