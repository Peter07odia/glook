// Stay below the catalog bucket's per-object limit and the client's item limit.
export function splitBrowseIndex(items, maxBytes = 480000, maxItems = 500) {
  const parts = [];
  const overhead = Buffer.byteLength(JSON.stringify({version:1, items:[]}));
  let part = [], bytes = overhead;
  for (const item of items) {
    const size = Buffer.byteLength(JSON.stringify(item));
    if (size + overhead > maxBytes) throw Error('Product is too large for a browse index part');
    if (part.length && (part.length >= maxItems || bytes + size + 1 > maxBytes)) {
      parts.push(part);
      part = []; bytes = overhead;
    }
    bytes += size + Number(part.length > 0);
    part.push(item);
  }
  if (part.length) parts.push(part);
  if (parts.length > 60) throw Error('Browse index exceeds the client part limit');
  return parts;
}
