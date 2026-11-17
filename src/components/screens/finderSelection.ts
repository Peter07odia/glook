import type { Hotspot } from '../../services/hotspotModel';

export function finderSelectionKey(hotspot: Hotspot): string {
  return [hotspot.kind, hotspot.label, ...Object.values(hotspot.bbox).map(value => value.toFixed(4))].join(':');
}

/** Reject unusable boxes and repeated detections without merging separate garments. */
export function prepareFinderHotspots(hotspots: Hotspot[]): Hotspot[] {
  const clean = hotspots.flatMap(h => {
    const b = h?.bbox;
    if (!b || ![b.x, b.y, b.w, b.h, h.confidence].every(Number.isFinite) || h.confidence < .4 || b.w <= 0 || b.h <= 0) return [];
    const x = Math.max(0, b.x), y = Math.max(0, b.y);
    const w = Math.min(1, b.x + b.w) - x, height = Math.min(1, b.y + b.h) - y;
    return w > .005 && height > .005 ? [{ ...h, bbox: { x, y, w, h: height } }] : [];
  }).sort((a, b) => b.confidence - a.confidence);
  return clean.filter((h, index) => !clean.slice(0, index).some(previous => {
    if (previous.label !== h.label || previous.kind !== h.kind) return false;
    const a = previous.bbox, b = h.bbox;
    const overlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
      * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return overlap / (a.w * a.h + b.w * b.h - overlap) > .8;
  }));
}

export function finderSelectionLabel(hotspot: Hotspot | null): string {
  if (!hotspot) return 'Matches for your photo';
  const plurals: Record<string, string> = { set: 'sets', top: 'tops', shirt: 'shirts', 't-shirt': 'T-shirts',
    jacket: 'jackets', coat: 'coats', dress: 'dresses', skirt: 'skirts', bag: 'bags', hat: 'hats',
    blouse: 'blouses', sweater: 'sweaters', blazer: 'blazers', belt: 'belts', accessory: 'accessories' };
  return hotspot.label === 'item' ? 'Matches for your selection' : `Similar ${plurals[hotspot.label] || hotspot.label}`;
}
