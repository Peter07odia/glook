import {
  CURRENT_DETECTOR_VERSION,
  isReusableDetectionVersion,
  normalizeHotspot,
} from '../hotspotModel';

describe('hotspot detection versioning', () => {
  it('requires new detection for legacy cache rows', () => {
    expect(isReusableDetectionVersion(undefined)).toBe(false);
    expect(isReusableDetectionVersion(CURRENT_DETECTOR_VERSION - 1)).toBe(false);
    expect(isReusableDetectionVersion(CURRENT_DETECTOR_VERSION)).toBe(true);
  });

  it('treats legacy hotspots as pieces while preserving explicit sets', () => {
    expect(normalizeHotspot({
      label: 'shirt',
      description: 'white shirt',
      bbox: { x: 0.1, y: 0.2, w: 0.4, h: 0.4 },
      confidence: 0.9,
    }).kind).toBe('piece');

    expect(normalizeHotspot({
      label: 'set',
      description: 'matching knit set',
      bbox: { x: 0.1, y: 0.1, w: 0.7, h: 0.8 },
      confidence: 0.9,
      kind: 'set',
      members: ['top', 'skirt'],
      detectionVersion: CURRENT_DETECTOR_VERSION,
    }).members).toEqual(['top', 'skirt']);
  });
});
