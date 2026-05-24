export type FocusRect = { x: number; y: number; w: number; h: number };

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
