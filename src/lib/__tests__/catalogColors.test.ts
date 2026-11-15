import {colorOptions,colorSwatch} from '../catalogColors';
import type {SearchResult} from '../../services/search/GoogleSearchService';
const offer=(id:string,color:string,changes:any={}):SearchResult=>({id,title:'Knit dress',image:`https://photos/${id}.jpg`,url:`https://shop/${id}`,price:'175',catalog:{colorFamilyId:'style-1',currentColor:color,country:'US',currency:'USD',department:'women',...changes}} as SearchResult);
describe('verified catalog color choices',()=>{
 it('keeps exact family, market, currency and department boundaries',()=>{
  const hero=offer('plum','Plum'),ivory=offer('ivory','Ivory');
  expect(colorOptions(hero,[hero,ivory,offer('ca','Black',{country:'CA'}),offer('cad','Green',{currency:'CAD'}),offer('men','Blue',{department:'men'}),offer('other','Olive',{colorFamilyId:'other'})]).map(p=>p.id)).toEqual(['plum','ivory']);
 });
 it('does not infer a color family from matching titles and hides single-color products',()=>{
  const hero=offer('plum','Plum',{colorFamilyId:undefined});
  expect(colorOptions(hero,[hero,offer('ivory','Ivory')])).toEqual([]);
  expect(colorOptions(offer('plum','Plum'),[offer('plum','Plum')])).toEqual([]);
 });
 it('uses current index metadata for saved items and deduplicates color labels',()=>{
  const current=offer('plum','Plum');
  expect(colorOptions({...current,catalog:{...current.catalog,colorFamilyId:'old'}} as SearchResult,[offer('copy','plum'),current,offer('ivory','Ivory')]).map(p=>p.id)).toEqual(['plum','ivory']);
 });
 it('uses source hex when available and actual photo swatches for unknown or patterned colors',()=>{
  expect(colorSwatch('Ivory','#f0eeee')).toBe('#f0eeee');
  expect(colorSwatch('Plum')).toBe('#693047');
  expect(colorSwatch('Black floral')).toBeUndefined();
  expect(colorSwatch('Blue velvet')).toBeUndefined();
 });
});
