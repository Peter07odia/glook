const { normalizeNewArrival, buildCatalogStreams } = require('../lib/new-arrivals-normalizer.cjs');
const fnContext = { retailer:'fashionnova', country:'US', department:'women', adultCollection:true, collectedAt:'2026-11-14T00:00:00.000Z' };
const base = { id:'123', title:'Baby Tee - Black', handle:'baby-tee-black', vendor:'Fashion Nova', price:'24.99', currency:'USD', tags:['WOMENS'], image_urls:['https://cdn.shopify.com/front.jpg','https://cdn.shopify.com/back.jpg'], variants:[{title:'XS',available_for_sale:false},{title:'S',available_for_sale:true}], details:['Cotton 100%'], attributes:[{label:'color',value:'Black'}], available_for_sale:true };
describe('New Arrivals publication gate', () => {
  it('keeps source galleries, real sizes and descriptions without inventing dates', () => {
    const item=normalizeNewArrival({...base,published_at:'1970'},fnContext);
    expect(item.enrichedData.images).toHaveLength(2);
    expect(item.enrichedData.sizes).toEqual(['S']);
    expect(item.description).toBe('Cotton 100%');
    expect(item.catalog.adult).toBe(true);
    expect(item.published_at).toBeUndefined();
    expect(item.id).toBe(normalizeNewArrival(base,fnContext).id);
  });
  it('rejects children even in an adult-source job and retains adult baby tees', () => {
    expect(normalizeNewArrival({...base,tags:['kids_girls_clothing']},fnContext)).toBeNull();
    expect(normalizeNewArrival(base,fnContext)).not.toBeNull();
    expect(normalizeNewArrival({...base,variants:[{title:'3-4Y',available_for_sale:true}]},fnContext)).toBeNull();
  });
  it('does not infer an adult department or Canadian currency from a broad search', () => {
    expect(normalizeNewArrival({...base,tags:[]},{...fnContext,adultCollection:false})).toBeNull();
    expect(normalizeNewArrival({...base,currency:undefined},{...fnContext,country:'CA'})).toBeNull();
  });
  it('rejects sold-out records and unsafe image or product URLs', () => {
    expect(normalizeNewArrival({...base,available_for_sale:false},fnContext)).toBeNull();
    expect(normalizeNewArrival({...base,image_urls:['https://evil.example/photo.jpg']},fnContext)).toBeNull();
  });
  it('accepts source new-arrival categories and preserves Canadian prices', () => {
    const hm={productId:'42',productName:'Coat',brandName:'H&M',price:89.99,currency:'CAD',productUrl:'https://www2.hm.com/en_ca/productpage.42.html',imageUrl:'https://image.hm.com/coat.jpg',supercategories:['Women','New Arrivals'],sizes:['XS','S'],description:'Wool blend.'};
    const item=normalizeNewArrival(hm,{retailer:'hm',country:'CA',department:'women',adultCollection:false});
    expect(item.price).toBe('CAD $89.99');
    expect(item.description).toBe('Wool blend.');
  });
  it('creates nonoverlapping pages and groups colors of the same style', () => {
    const products=Array.from({length:45},(_,i)=>normalizeNewArrival({...base,id:String(i),title:`Style ${i} - Black`},fnContext));
    products.push(normalizeNewArrival({...base,id:'red',title:'Style 0 - Red'},fnContext));
    const stream=buildCatalogStreams(products)['US:women'];
    expect(stream.pages.map(p=>p.length)).toEqual([20,20,5]);
    expect(new Set(stream.products.map(p=>p.id)).size).toBe(45);
    expect(buildCatalogStreams(products)['CA:women'].products).toHaveLength(0);
  });
});
