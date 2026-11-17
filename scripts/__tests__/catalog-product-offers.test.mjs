import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deduplicateCatalogOffers} from '../catalog-product-offers.mjs';

test('unisex sunglasses remain browsable in both departments', () => {
  const women={id:'women',url:'https://shop.example/glasses?variant=1',catalog:{country:'US',department:'women'}};
  const men={...women,id:'men',catalog:{...women.catalog,department:'men'}};
  assert.deepEqual(deduplicateCatalogOffers([women,men]),[women,men]);
});
test('duplicate offers within a department update once while regional prices stay distinct', () => {
  const us={id:'us',price:'50',url:'https://shop.example/glasses',catalog:{country:'US',department:'men'}};
  const update={...us,price:'55'};
  const ca={...us,id:'ca',price:'75',catalog:{...us.catalog,country:'CA'}};
  assert.deepEqual(deduplicateCatalogOffers([us,ca,update]),[update,ca]);
});
