import {
  DETECTOR_VERSION,
  mergeSetValidationResults,
  normalizeDetectedHotspots,
} from './detectionModel';

const bbox = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };

describe('garment detection model normalization', () => {
  it('uses detector version 3 and canonicalizes shop-only aliases', () => {
    expect(DETECTOR_VERSION).toBe(3);
    expect(normalizeDetectedHotspots([
      { label: 'loafers', description: 'loafers', bbox, confidence: 0.9, kind: 'piece' },
      { label: 'purse', description: 'purse', bbox, confidence: 0.9, kind: 'piece' },
    ])).toMatchObject([
      { label: 'shoes', detectionVersion: 3 },
      { label: 'bag', detectionVersion: 3 },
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
});
