export function buildProfileSkeletonRows(count: number, columns: number): number[][] {
  if (columns <= 0 || count <= 0) return [];

  const indexes = Array.from({ length: count }, (_, index) => index);
  const rows: number[][] = [];

  for (let index = 0; index < indexes.length; index += columns) {
    rows.push(indexes.slice(index, index + columns));
  }

  return rows;
}
