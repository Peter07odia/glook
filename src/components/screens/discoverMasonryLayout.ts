export const DEFAULT_MASONRY_ASPECT_RATIO = 0.75;

export function splitMasonryColumns<T>(items: T[]): [T[], T[]] {
  const columns: [T[], T[]] = [[], []];
  items.forEach((item, index) => {
    columns[index % 2].push(item);
  });
  return columns;
}

export function resolveMasonryAspectRatio(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return DEFAULT_MASONRY_ASPECT_RATIO;
  }
  return width / height;
}
