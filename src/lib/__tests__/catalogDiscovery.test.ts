import { EMPTY_CATALOG_FILTERS, filterCatalog, catalogFacets, productColors, sortCatalog, similarCatalogItems, trendScore } from '../catalogDiscovery';
import type { SearchResult } from '../../services/search/GoogleSearchService';
const item=(id:string,brand:string,extra:Partial<SearchResult>={},catalog:Partial<NonNullable<SearchResult['catalog']>>={}):SearchResult=>({id,brand,title:'Relaxed fleece hoodie',price:'40.00',currency:'USD',image:`https://img/${id}`,url:`https://shop/${id}`,...extra,catalog:{adult:true,department:'women',country:'US',currency:'USD',retailer:brand,kind:'clothing',category:'tops',currentColor:'Black',collectedAt:'2026-11-15T00:00:00Z',descriptionSource:'retailer',...catalog}});
describe('complete sourced catalog discovery',()=>{
 it('filters beyond the first page and shows only brands available to the category and department',()=>{
  const items=[...Array.from({length:40},(_,i)=>item(String(i),'One')),item('42','Fashion Nova'),item('43','Shoe brand',{}, {kind:'footwear'}),item('44','Menswear',{}, {department:'men'})];
  const filters={...EMPTY_CATALOG_FILTERS,department:'women' as const,brands:['Fashion Nova']};
  expect(filterCatalog(items,'new arrivals',filters).map(p=>p.id)).toEqual(['42']);
  expect(catalogFacets(items,'new arrivals',filters).brands).toEqual(['Fashion Nova','One']);
 });
 it('shows CAD-only Fashion Nova by default, without converting or relabeling its price',()=>{
  const p=item('fn','Fashion Nova',{currency:'CAD',price:'35.00'},{country:'CA',currency:'CAD'});
  expect(filterCatalog([p],'new arrivals',EMPTY_CATALOG_FILTERS)).toEqual([p]);
  expect(filterCatalog([p],'new arrivals',{...EMPTY_CATALOG_FILTERS,priceBracket:'under50'})).toEqual([p]);
 });
 it('deduplicates regional offers after market/currency filters',()=>{
  const us=item('us','One'),ca=item('ca','One',{price:'80.00'}, {country:'CA',currency:'CAD'});
  expect(filterCatalog([ca,us],'new arrivals',EMPTY_CATALOG_FILTERS).map(p=>p.id)).toEqual(['us']);
  expect(filterCatalog([ca,us],'new arrivals',{...EMPTY_CATALOG_FILTERS,priceBracket:'50-100'}).map(p=>p.id)).toEqual(['ca']);
 });
 it('never treats new collection dates or plain new-arrival tags as evidence of trending',()=>{
  const fresh=item('fresh','One'),best=item('best','Two',{}, {trendSignals:['TTS Best Sellers']}),trending=item('trend','Three',{}, {trendSignals:['trending']}),newTag=item('new','Four',{}, {trendSignals:['new-arrivals']});
  expect(filterCatalog([fresh,best,trending,newTag],'trending',EMPTY_CATALOG_FILTERS).map(p=>p.id)).toEqual(['best','trend']);
  expect(trendScore(best)).toBeGreaterThan(trendScore(trending));
 });
 it('separates accessories and footwear from clothing',()=>{
  const bag=item('bag','One',{}, {kind:'accessories',category:'accessories'}),shoe=item('shoe','Two',{}, {kind:'footwear',category:'footwear'});
  expect(filterCatalog([bag,shoe],'new arrivals',EMPTY_CATALOG_FILTERS)).toEqual([]);
  expect(filterCatalog([bag,shoe],'accessories',EMPTY_CATALOG_FILTERS)).toEqual([bag]);
 });
 it('matches type and selected color across different brands while excluding gender conflicts',()=>{
  const hero=item('hero','Gap',{}, {currentColor:'Harmony orange'});
  const match=item('match','Other',{}, {currentColor:'Peach'}),wrongColor=item('blue','Third',{}, {currentColor:'Blue'}),wrongType=item('dress','Fourth',{title:'Relaxed fleece dress'}, {currentColor:'Orange'}),sameBrand=item('same','Gap',{}, {currentColor:'Orange'}),men=item('men','Fifth',{}, {department:'men',currentColor:'Orange'});
  expect(similarCatalogItems(hero,[match,wrongColor,wrongType,sameBrand,men]).map(p=>p.id)).toEqual(['match','blue']);
  expect(productColors(hero)).toEqual(['Orange']);
 });
 it('returns 30 relevant options, with repeated brands allowed and no filler',()=>{
  const hero=item('hero','Gap');
  const candidates=Array.from({length:45},(_,i)=>item('choice'+i,i%2?'One':'Two',{title:`Relaxed fleece hoodie style ${i}`}));
  const picks=similarCatalogItems(hero,candidates);
  expect(picks).toHaveLength(30);expect(new Set(picks.map(p=>p.brand)).size).toBe(2);
  expect(picks[0].brand).not.toBe(picks[1].brand);
  expect(similarCatalogItems(hero,candidates.slice(0,3))).toHaveLength(3);
  expect(similarCatalogItems(hero,[item('unrelated','Three',{title:'Tailored suit trousers'},{currentColor:'Blue'})])).toEqual([]);
 });
 it('keeps known dress lengths and footwear types distinct',()=>{
  const dress=item('dress','One',{title:'Fitted satin maxi dress'},{category:'dresses'});
  expect(similarCatalogItems(dress,[item('mini','Two',{title:'Fitted satin mini dress'},{category:'dresses'})])).toEqual([]);
  const pump=item('pump','One',{title:'GEMMHA BLACK'},{kind:'footwear',category:'footwear',footwearType:'pump'});
  const other=item('p2','Two',{title:'JAYNE BLACK'},{kind:'footwear',category:'footwear',footwearType:'pump'}),boot=item('boot','Three',{title:'Leather boot'},{kind:'footwear',category:'footwear',footwearType:'boot'});
  expect(similarCatalogItems(pump,[boot,other]).map(p=>p.id)).toEqual(['p2']);
 });
 it('filters women’s footwear and available shoe types without mixing in men’s boots',()=>{
  const sandal=item('s','Nine West',{title:'Sandal'},{kind:'footwear',category:'footwear',footwearType:'sandal'}),boot=item('b','Timberland',{title:'Boot'},{kind:'footwear',category:'footwear',footwearType:'boot',department:'men'});
  const f={...EMPTY_CATALOG_FILTERS,department:'women' as const,shoeTypes:['sandal']};
  expect(filterCatalog([boot,sandal],'shoes',f)).toEqual([sandal]);
  expect(catalogFacets([boot,sandal],'shoes',f).footwearTypes).toEqual(['sandal']);
 });
 it('uses clear price brackets with non-overlapping boundaries',()=>{
  const products=[item('a','One',{price:'49.99'}),item('b','Two',{price:'50'}),item('c','Three',{price:'100'}),item('d','Four',{price:'500'})];
  const matching=(priceBracket:typeof EMPTY_CATALOG_FILTERS.priceBracket)=>filterCatalog(products,'new arrivals',{...EMPTY_CATALOG_FILTERS,priceBracket}).map(p=>p.id);
  expect(matching('under50')).toEqual(['a']);expect(matching('50-100')).toEqual(['b']);expect(matching('100-250')).toEqual(['c']);expect(matching('500plus')).toEqual(['d']);
 });
 it('offers shared styles in other colors only when no source-color match exists',()=>{
  const hero=item('hero','Gap',{}, {currentColor:'Orange'}),fallback=item('fallback','Other',{}, {currentColor:'Black'});
  expect(similarCatalogItems(hero,[fallback]).map(p=>p.id)).toEqual(['fallback']);
 });
});
