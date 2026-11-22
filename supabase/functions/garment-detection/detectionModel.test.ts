import {
  DETECTOR_VERSION,
  getAccessoryRefinementCandidates,
  mergeAccessoryRefinementResults,
  mergeSetValidationResults,
  normalizeDetectedHotspots,
  normalizePoseInstruction,
} from './detectionModel';

const bbox = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };

describe('garment detection model normalization', () => {
  it('keeps every worn item up to ten, including layers, ties and shoes', () => {
    const labels = ['hat', 'sunglasses', 'cardigan', 'shirt', 'necktie', 'trousers', 'sneakers', 'watch', 'bag', 'belt', 'scarf'];
    const result = normalizeDetectedHotspots(labels.map((label) => ({ label, description: label, bbox, confidence: 0.9, kind: 'piece' as const })));
    expect(result.map((hotspot) => hotspot.label)).toEqual(['hat', 'sunglasses', 'cardigan', 'shirt', 'tie', 'trousers', 'sneakers', 'watch', 'bag', 'belt']);
  });


  it('uses detector version 7 and canonicalizes shop-only aliases', () => {
    expect(DETECTOR_VERSION).toBe(7);
    expect(normalizeDetectedHotspots([
      { label: 'loafers', description: 'loafers', bbox, confidence: 0.9, kind: 'piece' },
      { label: 'purse', description: 'purse', bbox, confidence: 0.9, kind: 'piece' },
    ])).toMatchObject([
      { label: 'shoes', detectionVersion: 7 },
      { label: 'bag', detectionVersion: 7 },
    ]);
  });

  it('reads Gemini-native box_2d and point (y before x, 0-1000 grid)', () => {
    const [coat] = normalizeDetectedHotspots([
      { label: 'coat', description: 'black longline coat', box_2d: [120, 300, 880, 760], point: [400, 680], confidence: 0.95 },
    ]);
    expect(coat.bbox.x).toBeCloseTo(0.3);
    expect(coat.bbox.y).toBeCloseTo(0.12);
    expect(coat.bbox.w).toBeCloseTo(0.46);
    expect(coat.bbox.h).toBeCloseTo(0.76);
    expect(coat.anchor).toEqual({ x: 0.68, y: 0.4 });
  });

  it('drops a full-frame box unless the model pointed at the item', () => {
    const result = normalizeDetectedHotspots([
      { label: 'coat', description: 'coat', box_2d: [0, 0, 1000, 1000], confidence: 0.95 },
      { label: 'jacket', description: 'jacket', box_2d: [0, 0, 1000, 1000], point: [300, 400], confidence: 0.95 },
    ]);
    expect(result.map((hotspot) => hotspot.label)).toEqual(['jacket']);
  });

  it('ignores a point that falls outside the item box', () => {
    const [shoe] = normalizeDetectedHotspots([
      { label: 'sneakers', description: 'white sneakers', box_2d: [800, 500, 950, 700], point: [100, 100], confidence: 0.9 },
    ]);
    expect(shoe.anchor).toBeUndefined();
  });

  it('merges the left and right of a pair into one hotspot', () => {
    const result = normalizeDetectedHotspots([
      { label: 'coat', description: 'black longline coat', box_2d: [150, 300, 820, 870], point: [400, 320], confidence: 0.95 },
      { label: 'sneakers', description: 'white chunky sneakers', box_2d: [780, 520, 930, 600], point: [850, 560], confidence: 0.9 },
      { label: 'sneakers', description: 'white sneaker', box_2d: [870, 300, 1000, 420], point: [940, 360], confidence: 0.92 },
      { label: 'accessory', description: 'white crew socks', box_2d: [740, 520, 800, 580], confidence: 0.88 },
      { label: 'accessory', description: 'white sock with logo', box_2d: [850, 330, 920, 400], confidence: 0.86 },
      { label: 'hat', description: 'brown cap', box_2d: [10, 400, 120, 560], confidence: 0.95 },
    ]);
    expect(result.map((hotspot) => hotspot.label)).toEqual(['coat', 'sneakers', 'accessory', 'hat']);
    const sneakers = result[1];
    expect(sneakers.bbox.x).toBeCloseTo(0.3);
    expect(sneakers.bbox.y).toBeCloseTo(0.78);
    expect(sneakers.bbox.w).toBeCloseTo(0.3);
    expect(sneakers.bbox.h).toBeCloseTo(0.22);
    expect(sneakers.anchor).toEqual({ x: 0.56, y: 0.85 });
    expect(sneakers.confidence).toBe(0.92);
  });

  it('does not merge different accessories', () => {
    const result = normalizeDetectedHotspots([
      { label: 'accessory', description: 'white socks', box_2d: [740, 520, 800, 580], confidence: 0.88 },
      { label: 'accessory', description: 'silver earrings', box_2d: [100, 450, 130, 470], confidence: 0.8 },
    ]);
    expect(result).toHaveLength(2);
  });

  it('replaces an unconfirmed candidate set with validated pieces', () => {
    const initial = normalizeDetectedHotspots([
      { label: 'set', description: 'coordinated set', bbox, confidence: 0.9, kind: 'set', members: ['top', 'skirt'] },
      { label: 'bag', description: 'bag', bbox, confidence: 0.8, kind: 'piece' },
    ]);
    const validation = normalizeDetectedHotspots([
      { label: 'top', description: 'top', bbox, confidence: 0.9, kind: 'piece' },
      { label: 'skirt', description: 'skirt', bbox, confidence: 0.9, kind: 'piece' },
    ]);

    expect(mergeSetValidationResults(initial, validation).map((hotspot) => hotspot.label))
      .toEqual(['top', 'skirt', 'bag']);
  });

  it('replaces only compact accessory geometry after a refinement pass', () => {
    const initial = normalizeDetectedHotspots([
      { label: 'sunglasses', description: 'black sunglasses', bbox, confidence: 0.76, kind: 'piece' },
      { label: 'jacket', description: 'green jacket', bbox, confidence: 0.94, kind: 'piece' },
    ]);
    const refinedBox = { x: 0.43, y: 0.08, w: 0.18, h: 0.05 };
    const refinement = normalizeDetectedHotspots([
      { label: 'sunglasses', description: 'black sunglasses', bbox: refinedBox, confidence: 0.96, kind: 'piece' },
    ]);

    expect(getAccessoryRefinementCandidates(initial).map((hotspot) => hotspot.label))
      .toEqual(['sunglasses']);
    expect(mergeAccessoryRefinementResults(initial, refinement)).toMatchObject([
      { label: 'sunglasses', bbox: refinedBox, confidence: 0.96 },
      { label: 'jacket', bbox },
    ]);
  });
});

describe('normalizePoseInstruction', () => {
  it('keeps a pose-only instruction', () => {
    const pose = 'Standing full body, weight on the left leg, head tilted down toward the right hand, left arm relaxed at the side.';
    expect(normalizePoseInstruction({ pose })).toBe(pose);
  });

  it('rejects missing, tiny, or clothing-describing output', () => {
    expect(normalizePoseInstruction({ pose: null })).toBeNull();
    expect(normalizePoseInstruction({ pose: 'Standing.' })).toBeNull();
    expect(normalizePoseInstruction({ pose: 'Standing with hands in the pockets of his jacket, looking down.' })).toBeNull();
    expect(normalizePoseInstruction('not json')).toBeNull();
  });

  it('caps the instruction at the try-on limit on a word boundary', () => {
    const long = `Standing full body ${'with arms open wide '.repeat(30)}`;
    const result = normalizePoseInstruction({ pose: long })!;
    expect(result.length).toBeLessThanOrEqual(300);
    expect(result.endsWith('.')).toBe(true);
  });
});
