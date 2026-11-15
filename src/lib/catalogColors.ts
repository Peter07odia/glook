import type { SearchResult } from '../services/search/GoogleSearchService';
type ColorProduct = { id:string; url?:string; catalog?:Partial<NonNullable<SearchResult['catalog']>> };
export function colorOptions(product:ColorProduct,items:SearchResult[]):SearchResult[] {
 const source=items.find(item=>item.id===product.id || Boolean(product.url&&item.url===product.url));
 const catalog=source?.catalog || product.catalog, family=catalog?.colorFamilyId;
 if(!family)return [];
 const colors=new Map<string,SearchResult>();
 for(const item of items){
  const c=item.catalog,label=c?.currentColor?.trim();
  if(c?.colorFamilyId!==family || c.country!==catalog.country || c.currency!==catalog.currency || c.department!==catalog.department || !label || !item.image || !item.url || !(Number(item.price)>0))continue;
  const key=label.toLowerCase();if(!colors.has(key)||item.id===product.id)colors.set(key,item);
 }
 return colors.size>1 ? [...colors.values()] : [];
}
const SIMPLE_COLORS:Record<string,string>={black:'#171717',white:'#FFFFFF',ivory:'#F0EDE3',cream:'#EEE5D1',plum:'#693047',olive:'#6B7049',navy:'#24314D',blue:'#56779C',red:'#B9343D',pink:'#D59AAE',brown:'#795B47',beige:'#D4C3AA',grey:'#969696',gray:'#969696',green:'#597461',purple:'#805D89',burgundy:'#713345',yellow:'#E8CC66',orange:'#D79558',taupe:'#A89380',gold:'#C5AC70',silver:'#B5B7B9'};
export function colorSwatch(label:string,sourceHex?:string):string|undefined {
 if(/multi|print|pattern|floral|stripe|\/|&/i.test(label))return undefined;
 if(sourceHex&&/^#[0-9a-f]{6}$/i.test(sourceHex))return sourceHex;
 return SIMPLE_COLORS[label.trim().toLowerCase()];
}
