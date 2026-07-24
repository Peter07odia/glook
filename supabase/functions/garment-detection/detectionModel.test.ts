import {
  DETECTOR_VERSION,
  getAccessoryRefinementCandidates,
  mergeAccessoryRefinementResults,
  mergeSetValidationResults,
  normalizeDetectedHotspots,
} from './detectionModel';

const bbox = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };

describe('garment detection model normalization', () => {
  it('uses detector version 4 and canonicalizes shop-only aliases', () => {
    expect(DETECTOR_VERSION).toBe(4);
    expect(normalizeDetectedHotspots([
      { label: 'loafers', description: 'loafers', bbox, confidence: 0.9, kind: 'piece' },
      { label: 'purse', description: 'purse', bbox, confidence: 0.9, kind: 'piece' },
    ])).toMatchObject([
      { label: 'shoes', detectionVersion: 4 },
      { label: 'bag', detectionVersion: 4 },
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
