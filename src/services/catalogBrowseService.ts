import { withProductPhotos } from '../lib/productImages';
import * as FileSystem from 'expo-file-system/legacy';
import { getCatalogJson, getCatalogManifest, isValidCatalogProduct } from './newArrivalsService';
import type { SearchResult } from './search/GoogleSearchService';
let memory: { file: string; items: SearchResult[] } | null = null;
let flight: Promise<SearchResult[]> | null = null;
let flightForced = false;
function sourceBrand(p: SearchResult): SearchResult {
 // A retailer can carry another brand. Preserve explicitly named Steve Madden
 // footwear sold by Fashion Nova as that brand, including older snapshots.
 return withProductPhotos(p.catalog?.retailer==='fashionnova' && /^Steve\s+Madden\b/i.test(p.title) ? {...p,brand:'Steve Madden'} : p);
}
const detailPages = new Map<string,Promise<SearchResult[]>>();
export const catalogBrowseService = {
 async loadIndex(force = false): Promise<SearchResult[]> {
  if(flight){
   // A pull-to-refresh must still check the manifest after an ordinary cached
   // load completes. Concurrent forced refreshes share that subsequent request.
   if(force && !flightForced)return flight.catch(()=>undefined).then(()=>catalogBrowseService.loadIndex(true));
   return flight;
  }
  flightForced=force;
  flight=(async()=>{
   const m=await getCatalogManifest(force), file=m.browseIndex?.file;
   if(!file || !file.startsWith(`new-arrivals/${m.snapshot}/`) || file.includes('..'))throw new Error('The latest collection is being prepared. Please try again shortly.');
   if(memory?.file===file)return memory.items;
   const cacheFile=FileSystem.cacheDirectory ? FileSystem.cacheDirectory+'discover-browse-v1.json' : null;
   let data:any;
   // Immutable snapshot files can be reused across launches after the tiny
   // manifest check. Avoid downloading the complete index on every cold start.
   if(cacheFile){try{const saved=JSON.parse(await FileSystem.readAsStringAsync(cacheFile));if(saved.file===file&&saved.data?.version===1&&Array.isArray(saved.data.items))data=saved.data;}catch{}}
   if(!data){
    data=await getCatalogJson(file);
    if(data?.version===1 && Array.isArray(data.parts)){
     const parts=data.parts;
     if(parts.length>60 || !Number.isInteger(data.count) || data.count<1 || data.count>30000 || parts.some((part:unknown)=>typeof part!=='string'||!part.startsWith(`new-arrivals/${m.snapshot}/browse-`)||!/^new-arrivals\/\d{14,20}\/browse-\d+\.json$/.test(part)))throw new Error('Invalid collection index.');
     const items:SearchResult[]=[];
     for(let offset=0;offset<parts.length;offset+=4){const batch=await Promise.all(parts.slice(offset,offset+4).map((part:string)=>getCatalogJson(part)));
      for(const part of batch){if(part?.version!==1||!Array.isArray(part.items)||part.items.length>500)throw new Error('Invalid collection page.');items.push(...part.items);}
     }
     if(items.length!==data.count)throw new Error('The collection download is incomplete. Please try again.');
     data={version:1,items};
    }
    if(data?.version!==1 || !Array.isArray(data.items)||data.items.length>30000)throw new Error('Unable to read this collection.');
    if(cacheFile)await FileSystem.writeAsStringAsync(cacheFile,JSON.stringify({file,data})).catch(()=>{});
   }
   if(data?.version!==1 || !Array.isArray(data.items)||data.items.length>30000)throw new Error('Unable to read this collection.');
   const items=data.items.filter((p:any)=>['US','CA'].includes(p.catalog?.country)&&isValidCatalogProduct(p,p.catalog?.country,'all')).map(sourceBrand);
   memory={file,items};return items;
  })().finally(()=>{flight=null;});
  return flight;
 },
 async getFullProduct(item: SearchResult): Promise<SearchResult> {
  const file=item.catalog?.detailPage;
  if(!file || !/^new-arrivals\/\d{14,20}\/[A-Za-z-]+\/\d+\.json$/.test(file))return sourceBrand(item);
  let pending=detailPages.get(file);
  if(!pending){if(detailPages.size>=32)detailPages.delete(detailPages.keys().next().value!);pending=getCatalogJson(file).then(data=>{if(data?.version!==1||!Array.isArray(data.items)||data.items.length>20)throw new Error('Unable to load product photos.');return data.items;}).catch(error=>{detailPages.delete(file);throw error;});detailPages.set(file,pending);}
  const full=(await pending).find(p=>p.id===item.id);
  if(!full || !isValidCatalogProduct(full,item.catalog!.country,'all'))throw new Error('Unable to load product photos.');
  return sourceBrand(full);
 },
};
