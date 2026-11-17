import { finderSelectionKey, prepareFinderHotspots } from '../finderSelection';
import type { Hotspot } from '../../../services/hotspotModel';
const item = (extra: Partial<Hotspot> = {}): Hotspot => ({ label: 'top', description: 'red vest', confidence: .9,
  kind: 'piece', detectionVersion: 4, bbox: { x: .2, y: .2, w: .4, h: .3 }, ...extra });
it('rejects corrupt/empty/outside/low-confidence boxes, and clips a slightly overflowing detection', () => {
  expect(prepareFinderHotspots([item({ bbox: { x: NaN, y: 0, w: .3, h: .5 } }), item({ confidence: .2 }),
    item({ bbox: { x: 1.1, y: .2, w: .4, h: .4 } }), item({ bbox: { x: .9, y: .9, w: .11, h: .11 } })]))
    .toEqual([expect.objectContaining({ bbox: { x: .9, y: .9, w: expect.closeTo(.1), h: expect.closeTo(.1) } })]);
});
it('keeps the stronger duplicate, separate items and a combined set', () => {
  const strong = item(), weak = item({ confidence: .8 }), second = item({ bbox: { x: .7, y: .2, w: .2, h: .3 } });
  const set = item({ kind: 'set', label: 'set' });
  expect(prepareFinderHotspots([weak, strong, second, set]).map(h => [h.label, h.kind, h.confidence, h.bbox.x]))
    .toEqual([strong, second, set].map(h => [h.label, h.kind, h.confidence, h.bbox.x]));
  expect(finderSelectionKey(strong)).not.toBe(finderSelectionKey(second));
});
