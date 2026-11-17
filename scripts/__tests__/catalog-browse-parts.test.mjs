import {test} from 'node:test';
import assert from 'node:assert/strict';
import {splitBrowseIndex} from '../catalog-browse-parts.mjs';

test('bounds actual UTF-8 bytes and preserves every item in order', () => {
  const items = Array.from({length:1500}, (_, id) => ({id, title:'É'.repeat(600)}));
  const parts = splitBrowseIndex(items);
  assert.deepEqual(parts.flat(), items);
  assert.ok(parts.every(items => items.length <= 500 && Buffer.byteLength(JSON.stringify({version:1, items})) <= 480000));
});
test('also bounds small-item parts and rejects a single oversized product', () => {
  assert.deepEqual(splitBrowseIndex(Array.from({length:1200}, (_, id) => id)).map(p=>p.length), [500,500,200]);
  assert.throws(()=>splitBrowseIndex([{title:'x'.repeat(480000)}]), /too large/);
});
