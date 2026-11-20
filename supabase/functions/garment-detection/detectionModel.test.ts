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


  it('uses detector version 5 and canonicalizes shop-only aliases', () => {
    expect(DETECTOR_VERSION).toBe(5);
    expect(normalizeDetectedHotspots([
      { label: 'loafers', description: 'loafers', bbox, confidence: 0.9, kind: 'piece' },
      { label: 'purse', description: 'purse', bbox, confidence: 0.9, kind: 'piece' },
    ])).toMatchObject([
      { label: 'shoes', detectionVersion: 5 },
      { label: 'bag', detectionVersion: 5 },
    ]);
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
