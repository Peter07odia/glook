export const FLOATING_TAB_HEIGHT = 64;
export const FLOATING_TAB_PADDING = 6;
export const FLOATING_TAB_SIDE_MARGIN = 16;

export const floatingTabBottom = (bottomInset: number, platform = 'ios') =>
  platform === 'android' ? Math.max(8, bottomInset) : Math.max(8, bottomInset - 16);
export const floatingTabClearance = (bottomInset: number, platform = 'ios') => FLOATING_TAB_HEIGHT + floatingTabBottom(bottomInset, platform);

export function tabCellWidth(width: number, count: number) {
  return count > 0 ? Math.max(0, width - FLOATING_TAB_PADDING * 2) / count : 0;
}

export function tabIndexAt(x: number, width: number, count: number, rtl = false): number | null {
  const cell = tabCellWidth(width, count);
  if (!cell || !Number.isFinite(x)) return null;
  const physical = Math.max(0, Math.min(count - 1, Math.floor((x - FLOATING_TAB_PADDING) / cell)));
  return rtl ? count - 1 - physical : physical;
}

export function tabHighlightPosition(index: number, width: number, count: number, rtl = false) {
  const physical = rtl ? count - 1 - index : index;
  return Math.max(0, physical) * tabCellWidth(width, count) + 2;
}

export function draggedTabHighlight(x: number, width: number, count: number) {
  const cell = tabCellWidth(width, count);
  return Math.max(0, Math.min(Math.max(0, count - 1) * cell, x - FLOATING_TAB_PADDING - cell / 2)) + 2;
}
