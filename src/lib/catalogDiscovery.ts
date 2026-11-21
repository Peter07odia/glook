import type { SearchResult } from '../services/search/GoogleSearchService';
export type CatalogItem = SearchResult;
export interface CatalogFilters {
  department: 'all' | 'women' | 'men';
  brands: string[];
  colors: string[];
  styles: string[];
  shoeTypes?: string[];
  priceBracket: 'all' | 'under50' | '50-100' | '100-250' | '250-500' | '500plus';
  sort: 'recommended' | 'newest';
}
export const EMPTY_CATALOG_FILTERS: CatalogFilters = { department: 'all', brands: [], colors: [], styles: [], priceBracket: 'all', sort: 'recommended' };
export const PRICE_BRACKETS: Record<CatalogFilters['priceBracket'], { label: string; min: number; max: number }> = {
 all: { label:'Any price', min:0, max:Infinity },
 under50: { label:'Under $50', min:0, max:50 },
 '50-100': { label:'$50 – $100', min:50, max:100 },
 '100-250': { label:'$100 – $250', min:100, max:250 },
 '250-500': { label:'$250 – $500', min:250, max:500 },
 '500plus': { label:'$500+', min:500, max:Infinity },
};
export const FOOTWEAR_TYPES: Record<string,string> = { sandal:'Sandals', pump:'Pumps', wedge:'Wedges', slipper:'Slippers', flat:'Flats', heel:'Heels', loafer:'Loafers', sneaker:'Sneakers', boot:'Boots' };
export const COLOR_SWATCHES: Record<string, string> = { Black:'#202020', White:'#FFFFFF', Grey:'#92949A', Beige:'#D8C7AF', Brown:'#78553E', Blue:'#5879AD', Green:'#668268', Red:'#BE4246', Pink:'#E6A5BD', Yellow:'#E9C75B', Orange:'#D99559', Purple:'#9B80B8', Metallic:'#B9B4A5' };
const COLOR_TERMS: Record<string, RegExp> = {
 Black:/\bblack\b/, White:/\b(white|ivory|cream|ecru|offwhite)\b/, Grey:/\b(gr[ae]y|charcoal|slate)\b/,
 Beige:/\b(beige|nude|sand|tan|taupe|stone|oatmeal|camel)\b/, Brown:/\b(brown|chocolate|mocha|espresso|coffee)\b/,
 Blue:/\b(blue|navy|indigo|cobalt|denim)\b/, Green:/\b(green|olive|khaki|sage|emerald|lime)\b/,
 Red:/\b(red|burgundy|wine|cherry|oxblood)\b/, Pink:/\b(pink|blush|rose|fuchsia)\b/,
 Yellow:/\b(yellow|mustard|lemon)\b/, Orange:/\b(orange|peach|apricot|terracotta|coral)\b/,
 Purple:/\b(purple|lilac|lavender|plum|violet)\b/, Metallic:/\b(gold|silver|metallic|bronze)\b/,
};
// Use selected source color, then an explicit title suffix. Never all variant colors:
// those photos/prices belong to another offer and can mislead color matching.
export function productColors(p: Partial<SearchResult>): string[] {
 const selected = p.catalog?.currentColor;
 const suffix = p.title?.split(/\s+[-–|]\s+/).slice(1).pop();
 const value = (selected || suffix || '').toLowerCase().replace(/[_/-]/g,' ');
 return Object.entries(COLOR_TERMS).filter(([,regex]) => regex.test(value)).map(([color])=>color);
}
const STYLE_TERMS: Record<string, RegExp> = {
 'Cropped':/\bcrop(?:ped)?\b/i,
 'Relaxed':/\b(oversized|relaxed|slouchy|loose|baggy)\b/i,
 'Fitted':/\b(fitted|bodycon|slim|corset|sculpt|sculpted)\b/i,
 'Tailored':/\b(tailored|blazer|pleated|suit|structured)\b/i,
 'Denim':/\b(denim|jeans?)\b/i,
 'Knit':/\b(knit|knitted|ribbed|crochet|cardigan)\b/i,
 'Satin & silk':/\b(satin|silk)\b/i,
 'Leather':/\b(leather|suede)\b/i,
 'Graphic':/\b(graphic|printed|print|logo|embroidered)\b/i,
 'Occasion':/\b(sequin|satin|velvet|corset|embellished|gown)\b/i,
 'Sport':/\b(sport|athletic|training|running|track|gym|performance)\b/i,
};
export function productStyles(p: Partial<SearchResult>): string[] {
 const text = `${p.title || ''} ${(p.description || '').slice(0,1500)}`;
 return [...new Set([...(p.catalog?.styleTags || []),...Object.entries(STYLE_TERMS).filter(([,regex])=>regex.test(text)).map(([name])=>name)])];
}
export function productSubtype(p: Partial<SearchResult>): string {
 if(p.catalog?.kind==='footwear' && p.catalog.footwearType)return p.catalog.footwearType;
 const title = p.title || '';
 const types: Array<[string,RegExp]> = [
 ['hoodie',/\bhood(ie|ed)s?\b/i], ['sweatshirt',/\bsweatshirts?\b/i], ['t-shirt',/\b(t[- ]?shirts?|tees?)\b/i],
 ['shirt',/\b(shirts?|blouses?)\b/i], ['cardigan',/\bcardigans?\b/i], ['sweater',/\b(sweaters?|jumpers?)\b/i],
 ['dress',/\bdress(es)?\b/i], ['jeans',/\bjeans?\b/i], ['skirt',/\b(skirts?|skorts?)\b/i],
 ['shorts',/\bshorts\b/i], ['trousers',/\b(trousers?|pants|joggers?|leggings?)\b/i], ['blazer',/\bblazers?\b/i],
 ['coat',/\b(coats?|parkas?)\b/i], ['jacket',/\bjackets?\b/i], ['bodysuit',/\bbodysuits?\b/i],
 ['top',/\b(tops?|tanks?|camis?)\b/i], ['bag',/\b(bags?|handbags?|totes?|clutch)\b/i],
 ['belt',/\bbelts?\b/i], ['hat',/\b(hats?|caps?|beanies?)\b/i], ['scarf',/\b(scarf|scarves)\b/i],
 ['sunglasses',/\bsunglasses\b/i], ['earrings',/\bearrings?\b/i], ['necklace',/\bnecklaces?\b/i],
 ['sneaker',/\b(sneakers?|trainers?)\b/i], ['boot',/\bboots?\b/i], ['wedge',/\bwedges?\b/i], ['slipper',/\bslippers?\b/i], ['pump',/\bpumps?\b/i], ['flat',/\b(flats?|ballet|ballerinas?)\b/i], ['sandal',/\b(sandals?|heels?)\b/i],
 ];
 return types.find(([,regex])=>regex.test(title))?.[0] || (p.catalog?.kind === 'footwear' ? '' : p.catalog?.category) || '';
}
export function matchesCategory(p: CatalogItem, category: string): boolean {
 const kind = p.catalog?.kind || 'clothing';
 if (category === 'shoes' || category === 'footwear') return kind === 'footwear';
 if (category === 'accessories') return kind === 'accessories';
 if (kind !== 'clothing') return false;
 if (category === 'new arrivals' || category === 'for you') return true;
 if (category === 'trending') return trendScore(p) > 0;
 const subtypes: Record<string,string[]> = { shirts:['shirt','t-shirt'], hoodies:['hoodie','sweatshirt'], jackets:['jacket','blazer'], coats:['coat'] };
 return p.catalog?.category === category || Boolean(subtypes[category]?.includes(productSubtype(p)));
}
export function trendScore(p: Partial<SearchResult>): number {
 return Math.max(0,...(p.catalog?.trendSignals || []).map(signal => /best[\s_-]?seller/i.test(signal) ? 3 : /\b(trending|viral|popular)\b/i.test(signal) ? 2 : 0));
}
const brandKey = (brand?: string) => (brand || '').toLowerCase().replace(/[^a-z0-9]/g,'');
// Discover sorts and compares thousands of catalog items on the JS thread.
// Products are not mutated after loading, so remember each object's key.
const canonicalKeys = new WeakMap<object, string>();
export function canonicalProduct(p: Partial<SearchResult>): string {
 const saved = canonicalKeys.get(p);
 if (saved !== undefined) return saved;
 // Retailer and title are stable across market-specific IDs/URLs.
 const key = `${brandKey(p.brand)}|${(p.title || '').toLowerCase().replace(/[^a-z0-9]/g,'')}|${(p.catalog?.currentColor || '').toLowerCase()}`;
 canonicalKeys.set(p, key);
 return key;
}
/** One listing per product. US wins by default; `preferCountry` keeps a specific market's listing (e.g. CA for a CAD budget). */
export function dedupeMarkets(items: CatalogItem[], preferCountry?: string): CatalogItem[] {
 const map = new Map<string,CatalogItem>();
 const preferred = preferCountry || 'US';
 for (const p of items) { const key=canonicalProduct(p); const existing=map.get(key); if(!existing || (existing.catalog?.country!==preferred && p.catalog?.country===preferred))map.set(key,p); }
 return [...map.values()];
}
export function filterCatalog(items: CatalogItem[], category: string, f: CatalogFilters, preferCountry?: string): CatalogItem[] {
 const bracket=PRICE_BRACKETS[f.priceBracket] || PRICE_BRACKETS.all;
 return dedupeMarkets(items.filter(p => matchesCategory(p,category)
  && (f.department==='all' || p.catalog?.department===f.department)
  && (!f.brands.length || f.brands.includes(p.brand))
  && (!f.colors.length || productColors(p).some(c=>f.colors.includes(c)))
  && (!f.styles.length || productStyles(p).some(c=>f.styles.includes(c)))
  && (!f.shoeTypes?.length || f.shoeTypes.includes(productSubtype(p)))
  && Number(p.price)>=bracket.min && Number(p.price)<bracket.max), preferCountry);
}
export function catalogFacets(items: CatalogItem[], category: string, f: CatalogFilters) {
 const scope=items.filter(p=>matchesCategory(p,category) && (f.department==='all'||p.catalog?.department===f.department));
 return {
  brands:[...new Set(scope.map(p=>p.brand).filter(Boolean))].sort((a,b)=>a.localeCompare(b)),
  colors:Object.keys(COLOR_SWATCHES).filter(c=>scope.some(p=>productColors(p).includes(c))),
  styles:Object.keys(STYLE_TERMS).filter(c=>scope.some(p=>productStyles(p).includes(c))),
  footwearTypes:(category==='shoes'||category==='footwear') ? Object.keys(FOOTWEAR_TYPES).filter(c=>scope.some(p=>productSubtype(p)===c)) : [],
 };
}
const PRIORITY=['fashionnova','hm','gap','boohoo','prettylittlething','dynamite','riverisland','meshki','ohpolly','houseofcb'];
export function sortCatalog(items: CatalogItem[], category: string, f: CatalogFilters, preferredBrands: string[] = []): CatalogItem[] {
 const arr=[...items];
 if(f.sort==='newest'){
  const time=new Map(arr.map(p=>[p,Date.parse(p.catalog?.collectedAt||'')]));
  return arr.sort((a,b)=>time.get(b)!-time.get(a)!);
 }
 // Score each item once; comparators run ~n log n times on the JS thread.
 const preferred=new Set(preferredBrands.map(brandKey));
 const footwear=category==='shoes'||category==='footwear';
 const shoeTypes=Object.keys(FOOTWEAR_TYPES);
 const keys=new Map<CatalogItem,string>(), primary=new Map<CatalogItem,number>(), rank=new Map<CatalogItem,number>();
 for(const p of arr){
  const key=brandKey(p.brand); keys.set(p,key);
  rank.set(p, preferred.has(key) ? -1 : PRIORITY.includes(key) ? PRIORITY.indexOf(key) : 100);
  if(footwear){const shoe=shoeTypes.indexOf(productSubtype(p));primary.set(p,shoe<0?99:shoe);}
  else primary.set(p, category==='trending' ? -trendScore(p) : 0);
 }
 arr.sort((a,b)=>(primary.get(a)!-primary.get(b)!)||rank.get(a)!-rank.get(b)!);
 const groups = new Map<string,CatalogItem[]>();
 for(const p of arr){const key=keys.get(p)!;if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(p);}
 const result:CatalogItem[]=[];
 let offset=0;while(result.length<arr.length){for(const group of groups.values())if(group[offset])result.push(group[offset]);offset++;}
 return result;
}
export function similarCatalogItems(product: Partial<SearchResult>, items: CatalogItem[], limit=30): CatalogItem[] {
 const subtype=productSubtype(product), colors=productColors(product), styles=productStyles(product);
 if(!subtype)return [];
 const length=(p:Partial<SearchResult>)=>p.title?.toLowerCase().match(/\b(maxi|midi|mini)\b/)?.[1];
 const sourceLength=length(product);
 const scored=dedupeMarkets(items).filter(p=>p.id!==product.id && brandKey(p.brand)!==brandKey(product.brand)
  && canonicalProduct(p)!==canonicalProduct(product) && productSubtype(p)===subtype
  && (!product.catalog?.department || p.catalog?.department===product.catalog.department)
  && (!product.catalog?.kind || p.catalog?.kind===product.catalog.kind)
  && (!product.catalog?.category || p.catalog?.category===product.catalog.category)
  && (!sourceLength || !length(p) || sourceLength===length(p)))
  .map(p=>({p,color:productColors(p).filter(c=>colors.includes(c)).length,style:productStyles(p).filter(s=>styles.includes(s)).length}))
  // A real color or style relationship is required. More results never means
  // filling the rail with unrelated garments to reach an arbitrary count.
  .filter(x=>x.color>0 || x.style>0)
  .sort((a,b)=>(b.color*100+b.style*5)-(a.color*100+a.style*5));
 const result:CatalogItem[]=[];
 // Exact source colors lead. Within each tier, alternate brands before taking
 // another relevant option from a brand already represented in the rail.
 for(const tier of [scored.filter(x=>x.color>0),scored.filter(x=>!x.color)]){
  const groups=new Map<string,CatalogItem[]>();
  for(const {p} of tier){const brand=brandKey(p.brand);if(!groups.has(brand))groups.set(brand,[]);groups.get(brand)!.push(p);}
  let offset=0;while(result.length<limit && [...groups.values()].some(group=>group[offset])){
   for(const group of groups.values())if(group[offset]&&result.length<limit)result.push(group[offset]);
   offset++;
  }
  if(result.length>=limit)break;
 }
 return result;
}
export function activeFilterCount(f: CatalogFilters): number {
 return f.brands.length+f.colors.length+f.styles.length+(f.shoeTypes?.length||0)+Number(f.department!=='all')+Number(f.priceBracket!=='all')+Number(f.sort!=='recommended');
}
