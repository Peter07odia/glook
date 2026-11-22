export type FocusRect = { x: number; y: number; w: number; h: number };

/** In nested boxes (a shirt under a jacket), prefer the most precise target. */
export function hotspotAtPoint<T extends { bbox: FocusRect }>(hotspots: T[], x: number, y: number): T | null {
  return hotspots.filter(({ bbox: b }) => x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h)
    .sort((a, b) => a.bbox.w * a.bbox.h - b.bbox.w * b.bbox.h)[0] ?? null;
}

/** Spread nearby markers inside their own item boxes so nested layers stay tappable. */
export function layoutHotspotDots<T extends { bbox: FocusRect; anchor?: { x: number; y: number } }>(hotspots: T[], image: FocusRect): Array<{ x: number; y: number }> {
  const placed: Array<{ x: number; y: number }> = [];
  return hotspots.map(({ bbox: b, anchor }) => {
    // The detector's on-item point comes first; box positions are the fallback
    // (a box centre can land on a different garment, e.g. leggings under an open coat).
    const onItem = anchor ? [{ x: image.x + anchor.x * image.w, y: image.y + anchor.y * image.h }] : [];
    const candidates = [...onItem, ...[[.5, .5], [.2, .5], [.8, .5], [.5, .2], [.5, .8], [.2, .2], [.8, .8]]
      .map(([x, y]) => ({ x: image.x + (b.x + b.w * x) * image.w, y: image.y + (b.y + b.h * y) * image.h }))];
    const distance = (point: { x: number; y: number }) => Math.min(Infinity,
      ...placed.map(other => Math.hypot(other.x - point.x, other.y - point.y)));
    const point = candidates.find(candidate => distance(candidate) >= 44)
      ?? candidates.reduce((best, candidate) => distance(candidate) > distance(best) ? candidate : best);
    placed.push(point);
    return point;
  });
}

export function buildFocusMaskRects(image: FocusRect, selected: FocusRect): FocusRect[] {
  const left = Math.max(image.x, selected.x);
  const top = Math.max(image.y, selected.y);
  const right = Math.min(image.x + image.w, selected.x + selected.w);
  const bottom = Math.min(image.y + image.h, selected.y + selected.h);

  return [
    { x: image.x, y: image.y, w: image.w, h: Math.max(0, top - image.y) },
    { x: image.x, y: bottom, w: image.w, h: Math.max(0, image.y + image.h - bottom) },
    { x: image.x, y: top, w: Math.max(0, left - image.x), h: Math.max(0, bottom - top) },
    { x: right, y: top, w: Math.max(0, image.x + image.w - right), h: Math.max(0, bottom - top) },
  ];
}
